"""Places from Google Maps (Places API, New), used where YATHRA has too few partners near a stop.

These are never YATHRA partners: they carry Google's rating, no YATHRA price and no booking.

Photos need the API key in their URL, so the browser never gets one. It gets
/api/places/photo?ref=…&sig=…, signed with the server secret so nobody can use the endpoint to
spend the key on photos the server did not hand out, and the server answers with a redirect to
Google's key-free photo address.

Results are kept in memory for CACHE_SECONDS only (never in the database) to avoid paying twice
for the same search while a traveller clicks around.
"""

import hashlib
import hmac
import json
import logging
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from ..config import get_settings

log = logging.getLogger(__name__)

SEARCH_URL = "https://places.googleapis.com/v1/places:searchNearby"
DETAILS_URL = "https://places.googleapis.com/v1/places/"
PHOTO_URL = "https://places.googleapis.com/v1/{}/media"
TIMEOUT = 12
CACHE_SECONDS = 30 * 60
MAX_CACHE = 2000
RADIUS_M = 12_000
MAX_DETAIL_PHOTOS = 5

# YATHRA's place groups (catalog.PARTNER_CATEGORIES) and the Google types that match them
TYPES = {
    "stay": ["lodging"],
    "food": ["restaurant", "cafe"],
    "experience": ["tourist_attraction"],
}
SEARCH_FIELDS = ",".join(f"places.{f}" for f in (
    "id", "displayName", "shortFormattedAddress", "formattedAddress", "location", "rating", "userRatingCount",
    "priceLevel", "photos", "googleMapsUri", "primaryTypeDisplayName", "businessStatus",
))
DETAIL_FIELDS = ",".join((
    "id", "displayName", "formattedAddress", "location", "rating", "userRatingCount", "priceLevel",
    "photos", "googleMapsUri", "primaryTypeDisplayName", "businessStatus", "nationalPhoneNumber",
    "internationalPhoneNumber", "websiteUri", "regularOpeningHours", "editorialSummary",
))
PRICE_LEVELS = {"PRICE_LEVEL_INEXPENSIVE": 1, "PRICE_LEVEL_MODERATE": 2, "PRICE_LEVEL_EXPENSIVE": 3,
                "PRICE_LEVEL_VERY_EXPENSIVE": 4}

PLACE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,300}$")
PHOTO_RE = re.compile(r"^places/[A-Za-z0-9_-]{10,300}/photos/[A-Za-z0-9_-]{10,1000}$")


class PlacesError(Exception):
    """Google could not be reached or refused the request."""


_cache: dict[tuple, tuple[float, object]] = {}
_lock = threading.Lock()


def _cached(key: tuple, make):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    value = make()
    with _lock:
        if len(_cache) >= MAX_CACHE:  # drop the oldest half rather than grow without limit
            for k, _ in sorted(_cache.items(), key=lambda kv: kv[1][0])[: MAX_CACHE // 2]:
                _cache.pop(k, None)
        _cache[key] = (now, value)
    return value


def _request(url: str, api_key: str, fields: str | None = None, body: dict | None = None) -> dict:
    headers = {"X-Goog-Api-Key": api_key}
    if fields:
        headers["X-Goog-FieldMask"] = fields
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            return json.load(res)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:300]
        log.warning("Google Places %s answered %s: %s", url.split("?")[0], exc.code, detail)
        raise PlacesError(f"Google Places answered {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        log.warning("Google Places could not be reached: %s", exc)
        raise PlacesError("Google Places could not be reached") from exc


# ---------- Photos ----------

def _signature(ref: str) -> str:
    secret = get_settings().jwt_secret_key.encode()
    return hmac.new(secret, f"place-photo:{ref}".encode(), hashlib.sha256).hexdigest()[:32]


def photo_path(ref: str | None) -> str | None:
    """Address of a Google photo through this server, or None."""
    if not ref or not PHOTO_RE.match(ref):
        return None
    return "/api/places/photo?" + urllib.parse.urlencode({"ref": ref, "sig": _signature(ref)})


def check_photo(ref: str, sig: str) -> bool:
    return bool(PHOTO_RE.match(ref)) and hmac.compare_digest(_signature(ref), sig)


def photo_uri(api_key: str, ref: str) -> str:
    """Google's key-free address of a photo (it moves now and then, so it is only cached briefly)."""
    def make():
        query = urllib.parse.urlencode({"maxWidthPx": 900, "skipHttpRedirect": "true"})
        return _request(f"{PHOTO_URL.format(ref)}?{query}", api_key)["photoUri"]
    return _cached(("photo", ref), make)


# ---------- Search and details ----------

def _rating(p: dict) -> dict | None:
    if not p.get("rating"):
        return None
    return {"average": round(float(p["rating"]), 1), "count": int(p.get("userRatingCount") or 0)}


def _common(p: dict, group: str | None) -> dict:
    loc = p.get("location") or {}
    return {
        "source": "google",
        "verified": False,
        "id": f"g-{p['id']}",
        "place_id": p["id"],
        "group": group,
        "name": (p.get("displayName") or {}).get("text", "Unnamed place"),
        "category": (p.get("primaryTypeDisplayName") or {}).get("text"),
        "lat": loc.get("latitude"),
        "lon": loc.get("longitude"),
        "rating": _rating(p),
        "price_level": PRICE_LEVELS.get(p.get("priceLevel")),
        "maps_url": p.get("googleMapsUri"),
    }


def nearby(api_key: str, cache_key: str, lat: float, lon: float, group: str, limit: int = 12) -> list[dict]:
    """Open places of one group around a point, as Google ranks them by popularity."""
    def make():
        body = {
            "includedTypes": TYPES[group],
            "maxResultCount": min(limit, 20),
            "rankPreference": "POPULARITY",
            "languageCode": "en",
            "locationRestriction": {"circle": {"center": {"latitude": lat, "longitude": lon}, "radius": RADIUS_M}},
        }
        found = _request(SEARCH_URL, api_key, SEARCH_FIELDS, body).get("places", [])
        out = []
        for p in found:
            if p.get("businessStatus", "OPERATIONAL") != "OPERATIONAL" or not p.get("location"):
                continue
            item = _common(p, group)
            item["address"] = p.get("shortFormattedAddress") or p.get("formattedAddress") or ""
            item["image"] = photo_path(((p.get("photos") or [{}])[0]).get("name"))
            out.append(item)
        return out
    return _cached(("nearby", cache_key, group), make)


def details(api_key: str, place_id: str) -> dict:
    if not PLACE_ID_RE.match(place_id):
        raise ValueError("Not a Google place id")

    def make():
        p = _request(DETAILS_URL + place_id, api_key, DETAIL_FIELDS)
        photos = (p.get("photos") or [])[:MAX_DETAIL_PHOTOS]
        item = _common(p, None)
        item.update({
            "address": p.get("formattedAddress", ""),
            "phone": p.get("internationalPhoneNumber") or p.get("nationalPhoneNumber") or "",
            "website": p.get("websiteUri") or "",
            "summary": (p.get("editorialSummary") or {}).get("text", ""),
            "hours": (p.get("regularOpeningHours") or {}).get("weekdayDescriptions", []),
            "closed": p.get("businessStatus") not in (None, "OPERATIONAL"),
            "images": [x for x in (photo_path(ph.get("name")) for ph in photos) if x],
            # Google asks apps to show who took each photo
            "photo_credits": sorted({a["displayName"] for ph in photos for a in ph.get("authorAttributions", [])
                                     if a.get("displayName")}),
        })
        return item
    return _cached(("details", place_id), make)
