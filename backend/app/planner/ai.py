"""The planner's "brain": picks the route and writes the day-by-day plan.

With GEMINI_API_KEY set, Gemini does this from the facts the pipeline gathered. It may only
choose among the given routes and must not invent costs or distances; its answer is checked and
anything malformed falls back to the built-in mock planner, which follows the same rules.
"""

import json
import logging
import urllib.request

from . import geo

log = logging.getLogger(__name__)

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


# ---------- Mock planner (deterministic, no API) ----------

def _pick_activities(slug: str, interests: list[str], wet: bool, count: int, used: set) -> list[str]:
    options = [h for h in geo.HIGHLIGHTS.get(slug, []) if h[0] not in used]
    # Indoor first on wet days, then the traveller's interests, then the rest in listed order
    options.sort(key=lambda h: (wet and not h[2], h[1] not in interests))
    picked = [h[0] for h in options[:count]]
    used.update(picked)
    return picked


def mock_plan(facts: dict) -> dict:
    routes = facts["routes"]
    best = min(routes, key=lambda r: r["score"])
    others = [r for r in routes if r["id"] != best["id"]]
    reason = f"{best['label']}: {best['distance_km']:.0f} km, about {best['drive_hours']:.1f} h of driving"
    if others:
        cheapest = min(routes, key=lambda r: r["transport_cost"]["estimate"])
        driest = min(routes, key=lambda r: r["weather_risk"])
        bits = []
        if cheapest["id"] == best["id"]:
            bits.append("the lowest transport cost")
        if driest["id"] == best["id"] and best["weather_risk"] < max(r["weather_risk"] for r in routes):
            bits.append("the least rain on your sightseeing days")
        reason += (", with " + " and ".join(bits) if bits else ", the best balance of cost, time and weather") + "."
    else:
        reason += "."

    used: set = set()
    days = []
    for day in facts["day_plan"][best["id"]]:
        wet = day["risk"] == "high"
        stops = day["stops"]
        per_stop = 1 if len(stops) > 1 else (2 if day["drive"] else 3)
        acts = [a for s in stops for a in _pick_activities(s, facts["interests"], wet, per_stop, used)]
        names = " & ".join(geo.place(s)["name"] for s in stops)
        if not acts:
            acts = [f"Free time in {names}"]
        note = None
        if wet:
            note = "High chance of rain: indoor sights are first; carry rain gear."
        elif day["risk"] == "medium":
            note = "Showers possible, usually in the afternoon. Do outdoor plans in the morning."
        if day["drive"] and any(geo.TERRAIN[s] == "Hill_Country" for s in stops) and wet:
            note = (note or "") + " Hill roads are slow and slippery in rain: start early and drive in daylight."
        title = f"Travel to {names}" if day["drive"] and day["day"] == 1 else names
        if day["return_home"]:
            title = f"{names}, then home"
        days.append({"day": day["day"], "date": day["date"], "title": title, "activities": acts,
                     "weather_note": note})

    tips = []
    for alert in (facts.get("alerts") or [])[:2]:  # from today's news, most serious first
        tips.append(f"Travel alert: {alert['title']}. {alert['advice']}".strip())
    if any(d["risk"] == "high" for d in facts["day_plan"][best["id"]]):
        tips.append("Some days look wet. The plan puts indoor sights on those days; check the forecast again the day before.")
    if facts["peak_season"]:
        tips.append("This is peak season: book stays and the driver early, prices rise closer to the date.")
    b = facts["budget"]
    possible = best["feasibility"]["level"] != "impossible"
    if not possible:
        tips.append(f"{best['feasibility']['message']} Add days or leave out some places.")
    if b["user_budget"] and possible:  # what an impossible trip would cost says nothing
        if best["total_cost"]["estimate"] > b["user_budget"]:
            tips.append("The estimate is over your budget. A smaller vehicle, fewer stops or a cheaper stay style brings it down.")
        else:
            tips.append("The estimate fits your budget with room to spare.")
    if best["expressway_km"]:
        tips.append("Expressway tolls are included in the transport estimate.")
    return {"recommended_route_id": best["id"], "reason": reason, "days": days, "tips": tips}


# ---------- Gemini ----------

PROMPT = """You are the planning engine of YATHRA, a Sri Lanka travel assistant.
Use ONLY the facts in the JSON below. Never invent prices, distances or drive times.

Tasks:
1. Choose the best route from "routes" (by id). Lower "score" is better overall, but weigh rain
   risk on hill roads and the traveller's interests. Explain the choice in one or two sentences.
   Each route's "total_cost" is the whole trip (transport + stay + food + activities).
2. Write one entry per day of "day_plan" for the chosen route (same day numbers, dates and stops).
   2-4 activities per day at those stops, matching the interests. On days with risk "high", prefer
   indoor activities and add a short weather_note. Mention the drive on travel days.
3. Give 2-4 short practical tips (weather, budget vs "budget.user_budget", peak season, safety).
   "alerts" holds real travel alerts from today's Sri Lankan news. If one affects a stop or the whole
   island, mention it in a tip (and in that day's weather_note if it is about weather or landslides).
   Never invent an alert that is not in "alerts".
   If the chosen route's "feasibility.level" is "impossible", the first tip must say the trip cannot be
   driven in these days, and neither the reason nor any tip may call the plan easy, or say it fits the budget.

Reply with JSON only, in this shape:
{"recommended_route_id": str, "reason": str,
 "days": [{"day": int, "date": "YYYY-MM-DD", "title": str, "activities": [str], "weather_note": str|null}],
 "tips": [str]}

Facts:
"""


def _valid(plan: dict, facts: dict) -> bool:
    ids = {r["id"] for r in facts["routes"]}
    if plan.get("recommended_route_id") not in ids or not isinstance(plan.get("reason"), str):
        return False
    days = plan.get("days")
    expected = facts["day_plan"][plan["recommended_route_id"]]
    if not isinstance(days, list) or len(days) != len(expected):
        return False
    for d, e in zip(days, expected):
        if d.get("day") != e["day"] or not isinstance(d.get("activities"), list) or not isinstance(d.get("title"), str):
            return False
    return isinstance(plan.get("tips"), list)


def gemini_plan(api_key: str, model: str, facts: dict) -> dict:
    body = {
        "contents": [{"role": "user", "parts": [{"text": PROMPT + json.dumps(facts, default=str)}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.4},
    }
    req = urllib.request.Request(
        GEMINI_URL.format(model=model), data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
    )
    with urllib.request.urlopen(req, timeout=40) as res:
        raw = json.load(res)
    text = raw["candidates"][0]["content"]["parts"][0]["text"]
    plan = json.loads(text)
    if not _valid(plan, facts):
        raise ValueError("Gemini's plan did not match the trip facts")
    for d, e in zip(plan["days"], facts["day_plan"][plan["recommended_route_id"]]):
        d["date"] = e["date"]  # dates always come from the trip, never from the model
        d["activities"] = [str(a) for a in d["activities"]][:5]
        d.setdefault("weather_note", None)
    plan["tips"] = [str(t) for t in plan["tips"]][:5]
    return plan


def plan(facts: dict, api_key: str, model: str) -> tuple[dict, str, str | None]:
    """(plan, source, warning)"""
    if api_key:
        try:
            return gemini_plan(api_key, model, facts), "gemini", None
        except Exception as exc:  # noqa: BLE001
            log.warning("Gemini failed, using mock planner: %s", exc)
            return mock_plan(facts), "mock", "YATHRA AI could not be reached, so a basic plan was made instead."
    return mock_plan(facts), "mock", None
