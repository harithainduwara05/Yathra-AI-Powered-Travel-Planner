"""Live travel alerts from Sri Lankan news feeds.

    read      RSS feeds of Sri Lankan news sites, the last FETCH_HOURS hours (no API key needed)
    classify  Gemini sorts each new story: does it change a visitor's travel (floods, landslides, road
              and rail disruption, strikes, curfews, outbreaks, park closures, fuel or power cuts)?
              Which destinations, how serious, and one line of advice. Without a key, or if Gemini
              fails, keyword rules do the same job more roughly.
    keep      every story read is stored (news_items) so it is classified once; older than KEEP_DAYS
              is deleted. Only the headline, link, a short excerpt and our advice are stored.

Feeds are read again at most every REFRESH_SECONDS, when someone asks for alerts. There is no
background job, so a quiet server does not read news at all.
"""

import html
import json
import logging
import re
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .catalog import DESTINATIONS
from .config import get_settings
from .database import release
from .models import NewsItem

log = logging.getLogger(__name__)

# Feeds that answered when this was written (2026-12). NewsFirst refuses bots; GDELT rate-limits hard.
FEEDS = [
    ("Ada Derana", "https://www.adaderana.lk/rss.php"),
    ("Newswire", "https://www.newswire.lk/feed/"),
    ("EconomyNext", "https://economynext.com/feed/"),
]
USER_AGENT = "YATHRA-travel-alerts/1.0 (+RSS reader)"
REFRESH_SECONDS = 15 * 60
RETRY_SECONDS = 2 * 60  # when every feed failed (network blip), try again sooner
FETCH_HOURS = 72  # stories older than this are not read
ALERT_HOURS = 72  # alerts shown by default
KEEP_DAYS = 7
BATCH = 25
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

CATEGORIES = {
    "weather": "Weather & floods",
    "landslide": "Landslides",
    "roads": "Road closures",
    "transport": "Trains, buses & flights",
    "strike": "Strikes & protests",
    "security": "Safety & security",
    "health": "Health",
    "parks": "Parks & sites",
    "utilities": "Fuel & power",
}
SEVERITY_RANK = {"high": 0, "medium": 1, "low": 2}
SLUGS = [d["slug"] for d in DESTINATIONS]

# Places in the news that mean one of our destinations (towns nearby, the district)
ALIASES = {
    "colombo": ["colombo"], "negombo": ["negombo", "katunayake"], "kandy": ["kandy", "peradeniya"],
    "sigiriya": ["sigiriya", "habarana"], "dambulla": ["dambulla"], "anuradhapura": ["anuradhapura"],
    "polonnaruwa": ["polonnaruwa"], "trincomalee": ["trincomalee", "trinco"], "arugam-bay": ["arugam", "pottuvil", "ampara"],
    "jaffna": ["jaffna"], "nuwara-eliya": ["nuwara eliya", "nuwaraeliya", "hatton", "nanu oya"],
    "ella": ["ella", "badulla", "bandarawela", "haputale"], "yala": ["yala", "kataragama", "tissamaharama", "hambantota"],
    "mirissa": ["mirissa", "weligama", "matara"], "galle": ["galle", "unawatuna", "hikkaduwa"],
    "bentota": ["bentota", "aluthgama", "beruwala"],
}
PROVINCES = {}
for _d in DESTINATIONS:
    PROVINCES.setdefault(_d["province"].lower(), []).append(_d["slug"])

KEYWORDS = {  # checked in this order, so the more specific categories come first
    "landslide": ["landslide", "earth slip", "rock fall", "nbro"],
    "weather": ["flood", "heavy rain", "cyclone", "storm", "inundat", "spill gate", "tsunami", "strong wind",
                "lightning", "low-pressure", "low pressure", "depression"],
    "roads": ["road closed", "road closure", "roads closed", "road blocked", "traffic diverted", "bridge collapse",
              "expressway closed", "traffic restricted"],
    "transport": ["train service", "railway", "derail", "train delay", "trains delayed", "bus strike", "bus service",
                  "flight cancel", "flights cancel", "airport closed"],
    "strike": ["strike", "hartal", "protest", "trade union action", "demonstration"],
    "security": ["curfew", "state of emergency", "explosion", "bomb", "riot", "travel advisory"],
    "health": ["dengue", "outbreak", "epidemic", "chikungunya"],
    "parks": ["park closed", "national park", "temporarily closed", "closed to visitors", "wild elephant"],
    "utilities": ["fuel shortage", "fuel queue", "power cut", "power outage", "water cut"],
}
HIGH = ["curfew", "tsunami", "cyclone", "red alert", "evacuat", "state of emergency", "island-wide strike", "hartal",
        "level 3"]
LOW_CATEGORIES = {"health", "utilities"}
NATIONWIDE = ["island-wide", "islandwide", "across the country", "all districts", "nationwide", "across the island"]
LOCAL_SIGNS = ["sri lanka", "lanka", "colombo", "province", "district", "dmc", "met department", "ceb", "slr "]
# Stories about the past, not the coming days (26 December is the tsunami remembrance day)
NOT_NOW = ["anniversary", "remembrance", "commemorat", "memorial", "years since", "years ago", "tribute"]
ADVICE = {
    "weather": "Heavy weather reported. Check the forecast and road conditions before you set off.",
    "landslide": "Landslide risk reported. Avoid hill roads after heavy rain and follow local warnings.",
    "roads": "A road disruption is reported. Allow extra time or ask your driver about another way.",
    "transport": "Public transport may be disrupted. Check train or bus times before you travel.",
    "strike": "A strike or protest is reported. Expect delays and avoid crowds.",
    "security": "A safety notice is reported. Follow official instructions and check before travelling.",
    "health": "A health warning is reported. Use insect repellent and take the usual precautions.",
    "parks": "A park or site may be closed or restricted. Check before you go.",
    "utilities": "Fuel or power supply may be disrupted. Plan fuel stops and keep a torch handy.",
}

_lock = threading.Lock()
_next_refresh = 0.0
_gemini_down_until = 0.0  # after a failure, wait a refresh before asking Gemini again
_status: dict = {"updated_at": None, "sources": []}


# ---------- Reading feeds ----------

def _clean(text: str, limit: int) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= limit else text[: limit - 1].rsplit(" ", 1)[0] + "…"


def _published(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        d = parsedate_to_datetime(raw)
    except (TypeError, ValueError):
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def read_feed(name: str, url: str, since: datetime) -> list[dict]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=12) as res:
        root = ET.fromstring(res.read())
    out = []
    for item in root.iter("item"):
        link = (item.findtext("link") or "").strip()
        title = _clean(item.findtext("title") or "", 300)
        when = _published(item.findtext("pubDate"))
        if not (link.startswith(("http://", "https://")) and title and when) or when < since or len(link) > 500:
            continue
        out.append({"url": link, "title": title, "source": name, "published_at": when,
                    "excerpt": _clean(item.findtext("description") or "", 300)})
    return out


# ---------- Classifying ----------

def _has(text: str, word: str) -> bool:
    return re.search(rf"(?<![a-z]){re.escape(word)}", text) is not None


def places_in(text: str) -> list[str]:
    text = text.lower()
    found = [slug for slug, names in ALIASES.items() if any(re.search(rf"\b{re.escape(n)}\b", text) for n in names)]
    for province, slugs in PROVINCES.items():
        if re.search(rf"\b{re.escape(province)} province\b", text):
            found.extend(slugs)
    return list(dict.fromkeys(found))


def classify_rules(item: dict) -> dict:
    text = f"{item['title']} {item['excerpt']}".lower()
    category = next((c for c, words in KEYWORDS.items() if any(_has(text, w) for w in words)), "")
    places = places_in(text)
    nationwide = any(w in text for w in NATIONWIDE)
    local = bool(places) or nationwide or any(w in text for w in LOCAL_SIGNS)
    relevant = bool(category) and local and not any(w in text for w in NOT_NOW)
    severity = "high" if any(w in text for w in HIGH) else "low" if category in LOW_CATEGORIES else "medium"
    return {"relevant": relevant, "category": category if relevant else "", "severity": severity if relevant else "low",
            "destinations": places if relevant else [], "nationwide": nationwide and relevant,
            "advice": ADVICE.get(category, "") if relevant else "", "classified_by": "rules"}


PROMPT = """You sort Sri Lankan news for YATHRA, a travel planner for visitors to Sri Lanka.
For each story decide if it could change a visitor's travel in Sri Lanka in the next few days:
floods, heavy rain, cyclones, landslides, road or bridge closures, train, bus or flight disruption,
strikes, protests, hartals, curfews or security incidents, disease outbreaks, national park or
heritage site closures, fuel or power shortages. Politics, business, sport, crime without travel
impact, anniversaries and news from other countries are NOT relevant. A politician's statement or
accusation is not relevant unless the story reports a disruption happening now.

For relevant stories give:
- category: one of %(categories)s
- severity: "high" (avoid the area or delay travel), "medium" (expect disruption), "low" (be aware)
- destinations: the affected places from this list only, by slug: %(places)s.
  Include a destination if the story names it, a nearby town, its district or its province.
- nationwide: true only if the story says it affects the whole island (island-wide strike, curfew
  everywhere, a national fuel shortage). If the areas are not named, leave destinations empty and
  set nationwide false. Never guess areas the story does not mention.
- advice: one short practical sentence for a traveller (max 25 words). Only what the story supports.

Reply with JSON only: {"items": [{"i": int, "relevant": bool, "category": str, "severity": str,
"destinations": [str], "nationwide": bool, "advice": str}]}

Stories:
"""


def classify_gemini(items: list[dict], api_key: str, model: str) -> dict[int, dict]:
    places = ", ".join(f"{d['slug']} ({d['name']}, {d['province']} Province)" for d in DESTINATIONS)
    prompt = PROMPT % {"categories": ", ".join(CATEGORIES), "places": places}
    stories = [{"i": i, "title": x["title"], "excerpt": x["excerpt"], "source": x["source"]} for i, x in enumerate(items)]
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt + json.dumps(stories, ensure_ascii=False)}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }
    req = urllib.request.Request(
        GEMINI_URL.format(model=model), data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
    )
    with urllib.request.urlopen(req, timeout=40) as res:
        raw = json.load(res)
    text = raw["candidates"][0]["content"]["parts"][0]["text"]
    out = {}
    for r in json.loads(text).get("items", []):
        i = r.get("i")
        if not isinstance(i, int) or not 0 <= i < len(items):
            continue
        relevant = bool(r.get("relevant")) and r.get("category") in CATEGORIES
        out[i] = {
            "relevant": relevant,
            "category": r["category"] if relevant else "",
            "severity": r.get("severity") if relevant and r.get("severity") in SEVERITY_RANK else ("medium" if relevant else "low"),
            "destinations": [s for s in r.get("destinations") or [] if s in SLUGS][:8] if relevant else [],
            "nationwide": bool(r.get("nationwide")) and relevant,
            "advice": str(r.get("advice") or "")[:300] if relevant else "",
            "classified_by": "gemini",
        }
    return out


def classify(items: list[dict]) -> list[dict]:
    """Gemini where possible, the keyword rules for anything it did not answer."""
    global _gemini_down_until
    s = get_settings()
    results: dict[int, dict] = {}
    if s.gemini_api_key and time.time() >= _gemini_down_until:
        for start in range(0, len(items), BATCH):
            chunk = items[start:start + BATCH]
            try:
                for i, r in classify_gemini(chunk, s.gemini_api_key, s.gemini_model).items():
                    results[start + i] = r
            except Exception as exc:  # noqa: BLE001 - any failure falls back to the rules
                log.warning("Gemini news sorting failed, using keyword rules: %s", exc)
                _gemini_down_until = time.time() + REFRESH_SECONDS
                break
    return [results.get(i) or classify_rules(x) for i, x in enumerate(items)]


# ---------- Refresh and query ----------

def refresh(db: Session, force: bool = False) -> None:
    """Read the feeds and store new stories, at most every REFRESH_SECONDS. Never raises.
    _next_refresh is when the feeds may be read again."""
    global _next_refresh
    if not force and time.time() < _next_refresh:
        return
    release(db)
    # Another request is reading the feeds: use the stored stories, or wait for it when nothing was read yet
    if not _lock.acquire(timeout=0 if _status["updated_at"] else 20):
        return
    try:
        if not force and time.time() < _next_refresh:  # it finished while we waited
            return
        _next_refresh = time.time() + REFRESH_SECONDS
        since = datetime.now(timezone.utc) - timedelta(hours=FETCH_HOURS)
        sources, stories = [], {}
        with ThreadPoolExecutor(max_workers=len(FEEDS)) as pool:
            jobs = {pool.submit(read_feed, name, url, since): name for name, url in FEEDS}
            for job, name in jobs.items():
                try:
                    for x in job.result():
                        stories.setdefault(x["url"], x)
                    sources.append({"name": name, "ok": True})
                except Exception as exc:  # noqa: BLE001 - one broken feed must not stop the others
                    log.warning("News feed %s failed: %s", name, exc)
                    sources.append({"name": name, "ok": False})
        known = set(db.scalars(select(NewsItem.url).where(NewsItem.url.in_(list(stories))))) if stories else set()
        new = [x for url, x in stories.items() if url not in known]
        release(db)
        for x, c in zip(new, classify(new)):
            db.add(NewsItem(**x, **c))
        _store(db)
        _upgrade(db, since)
        db.execute(delete(NewsItem).where(NewsItem.published_at < datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)))
        _store(db)
        _status.update(updated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"), sources=sources)
        if not any(x["ok"] for x in sources):
            _next_refresh = time.time() + RETRY_SECONDS
    except Exception:  # noqa: BLE001
        log.exception("Reading the news failed")
        db.rollback()
    finally:
        _lock.release()


def _store(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:  # another server process stored the same story first
        db.rollback()


def _upgrade(db: Session, since: datetime) -> None:
    """Stories sorted by the keyword rules (Gemini was down) get another go with Gemini."""
    s = get_settings()
    if not s.gemini_api_key or time.time() < _gemini_down_until:
        return
    rows = db.scalars(select(NewsItem).where(NewsItem.classified_by == "rules", NewsItem.published_at >= since)
                      .order_by(NewsItem.published_at.desc()).limit(BATCH)).all()
    release(db)
    if not rows:
        return
    try:
        found = classify_gemini([{"title": r.title, "excerpt": r.excerpt, "source": r.source} for r in rows],
                                s.gemini_api_key, s.gemini_model)
    except Exception as exc:  # noqa: BLE001 - keep the rule results for now
        log.info("Gemini still unavailable for news: %s", exc)
        return
    for i, c in found.items():
        for k, v in c.items():
            setattr(rows[i], k, v)


def status() -> dict:
    return dict(_status)


def alerts(db: Session, slugs: list[str] | None = None, hours: int = ALERT_HOURS, limit: int = 20,
           others: bool = False) -> list[dict]:
    """Travel alerts for these destinations (and the whole island), most serious and newest first.
    others=True gives the remaining alerts in Sri Lanka instead (other places, or places not named)."""
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    rows = db.scalars(select(NewsItem).where(NewsItem.relevant, NewsItem.published_at >= since)).all()
    wanted = set(slugs or [])
    match = [not wanted or r.nationwide or bool(wanted & set(r.destinations)) for r in rows]
    picked = [r for r, m in zip(rows, match) if m != others]
    picked.sort(key=lambda r: (SEVERITY_RANK.get(r.severity, 2), -_ts(r.published_at)))
    return [{
        "id": r.id, "title": r.title, "url": r.url, "source": r.source,
        "published_at": _aware(r.published_at).isoformat(timespec="seconds"),
        "category": r.category, "category_label": CATEGORIES.get(r.category, r.category),
        "severity": r.severity, "destinations": r.destinations, "nationwide": r.nationwide,
        "advice": r.advice, "excerpt": r.excerpt, "classified_by": r.classified_by,
    } for r in picked[:limit]]


def _aware(d: datetime) -> datetime:
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)  # SQLite drops the time zone


def _ts(d: datetime) -> float:
    return _aware(d).timestamp()
