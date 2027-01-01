"""The trip planning pipeline.

    trip (few user inputs)
      → routes      Google Routes API / mock: distance, expressway, traffic, drive time
      → weather     Open-Meteo / monsoon climate, per stop and day
      → cost        budget_model.pkl for transport + rule-based stay, food, activities
      → AI          Gemini / mock: choose the route and write the day-by-day plan
      → partners    registered businesses near the stops that are free and fit the budget
    news (app/news.py) gives the AI current travel alerts for the stops; serious ones become warnings
"""

from datetime import datetime, time, timedelta, timezone

from .. import news
from ..config import get_settings
from ..database import release
from . import ai, budget, feasibility, geo, partners, routing, weather

COLOMBO_TZ = timezone(timedelta(hours=5, minutes=30))
RISK_POINTS = {"low": 0, "medium": 1, "high": 2}
# How the route score trades off cost against time and rain (LKR-equivalent)
SCORE_PER_DRIVE_HOUR = 2000
SCORE_PER_RISK_POINT = 4000


def day_plan(route: dict, start_slug: str, weather_by_slug: dict, start_date, trip_days: int) -> list[dict]:
    """Spread the route's stops over the trip days and attach drives and weather to each day."""
    legs = {(l["from"], l["to"]): l for l in route["legs"]}
    here, days = start_slug, []
    hours = {k: l["drive_hours"] for k, l in legs.items()}
    for i, stops in enumerate(feasibility.stops_per_day(start_slug, route["order"], hours, trip_days)):
        date = (start_date + timedelta(days=i)).isoformat()
        drives = []
        for s in stops:
            if s != here:
                drives.append(legs[(here, s)])
                here = s
        last = i == trip_days - 1
        if last:
            drives.append(legs[(here, start_slug)])
        risks = [next((d["risk"] for d in weather_by_slug[s]["days"] if d["date"] == date), "low") for s in stops]
        risk = max(risks, key=RISK_POINTS.get)
        days.append({
            "day": i + 1, "date": date, "stops": stops, "risk": risk, "return_home": last,
            "drive": {
                "km": round(sum(l["distance_km"] for l in drives), 1),
                "hours": round(sum(l["drive_hours"] for l in drives), 1),
                "legs": [f"{geo.place(l['from'])['name']} → {geo.place(l['to'])['name']}" for l in drives],
            } if drives else None,
        })
    return days


def plan_trip(trip, style: str, vehicle: str | None, departure: str, use_ai: bool = True, db=None) -> dict:
    """use_ai=False skips the LLM and writes the day plan with the built-in planner (used by YATHRA AI chat).

    With a db session the plan also gets partner services (`partners`). The main `budget` stays the
    average-based estimate; `partners.budget` is the same total with the partners' real prices.
    """
    s = get_settings()
    trip_days = (trip.end_date - trip.start_date).days + 1
    hh, mm = (int(x) for x in departure.split(":"))
    depart_at = datetime.combine(trip.start_date, time(hh, mm), tzinfo=COLOMBO_TZ)
    peak = trip.start_date.month in budget.PEAK_MONTHS
    stops = [d for d in trip.destinations if d != trip.start_city] or list(trip.destinations)
    warnings: list[str] = []

    if db is not None:
        release(db)

    # 1. Routes
    routes, w = routing.candidate_routes(trip.start_city, stops, depart_at, peak, s.google_maps_api_key)
    if w:
        warnings.append(w)

    # 2. Weather for every stop over the trip dates
    weather_by_slug, weather_source = weather.trip_weather(stops, trip.start_date, trip.end_date)

    # Travel alerts from today's news for the start and the stops (stored ones if the feeds are slow)
    alerts = []
    if db is not None:
        news.refresh(db)
        alerts = news.alerts(db, [trip.start_city, *stops], limit=8)
        for a in alerts:
            if a["severity"] == "high":
                warnings.append(f"Travel alert ({a['source']}): {a['title']}")

    # 3. Cost of each route
    ownership = budget.ownership_for(trip.transport)
    public = trip.transport in ("public_transport", "train")
    first_km = routes[0]["distance_km"]
    subtype, n_vehicles = budget.choose_vehicle(trip.travelers, style, first_km, vehicle)
    extras = budget.other_costs(style, trip.travelers, trip_days)
    notes: set[str] = set()
    for r in routes:
        inputs, n = budget.model_inputs(
            start=trip.start_city, route=r, start_date=trip.start_date, trip_days=trip_days,
            travelers=trip.travelers, subtype=subtype, n_vehicles=n_vehicles, ownership=ownership,
            departure_hour=hh,
        )
        notes.update(n)
        r["model_inputs"] = inputs
        r["vehicle_cost"] = budget.transport_cost(inputs, n_vehicles, trip_days)
        r["transport_cost"] = (budget.public_transport_cost(trip.transport, r["distance_km"], trip.travelers, trip_days)
                               if public else r["vehicle_cost"])
        r["days"] = day_plan(r, trip.start_city, weather_by_slug, trip.start_date, trip_days)
        # Rain only matters on sightseeing days at outdoor-heavy stops; count it per day
        r["weather_risk"] = sum(RISK_POINTS[d["risk"]] for d in r["days"])
        r["feasibility"] = feasibility.assess(trip.start_city, r["order"], r["legs"], trip_days)
        r["score"] = round(r["transport_cost"]["estimate"] + r["drive_hours"] * SCORE_PER_DRIVE_HOUR
                           + r["weather_risk"] * SCORE_PER_RISK_POINT)
    warnings.extend(sorted(notes))

    def totals(r):
        t = r["transport_cost"]
        fixed = sum(extras.values())
        return {k: budget.round10(t[k] + fixed) for k in ("estimate", "low", "high")}

    # 4. AI: choose the route and write the plan
    facts = {
        "travelers": trip.travelers, "travel_style": style, "interests": trip.interests or [],
        "start": geo.place(trip.start_city)["name"], "peak_season": peak,
        "routes": [{
            "id": r["id"], "label": r["label"], "stops": [geo.place(x)["name"] for x in r["order"]],
            "distance_km": r["distance_km"], "expressway_km": r["expressway_km"], "drive_hours": r["drive_hours"],
            "traffic_level": r["traffic_level"], "transport_cost": r["transport_cost"],
            "weather_risk": r["weather_risk"], "score": r["score"], "total_cost": totals(r),
            "feasibility": {k: r["feasibility"][k] for k in ("level", "message", "fixes")},
        } for r in routes],
        "day_plan": {r["id"]: r["days"] for r in routes},
        "budget": {"user_budget": trip.budget_lkr or None, "other_costs": extras},
        "alerts": [{k: a[k] for k in ("title", "category", "severity", "destinations", "nationwide", "advice")}
                   for a in alerts],
    }
    if db is not None:
        release(db)
    result, ai_source, w = ai.plan(facts, s.gemini_api_key if use_ai else "", s.gemini_model)
    if w:
        warnings.append(w)
    chosen = next(r for r in routes if r["id"] == result["recommended_route_id"])

    by_day = {d["day"]: d for d in chosen["days"]}
    itinerary = [{
        **d,
        "stops": [{"slug": x, "name": geo.place(x)["name"]} for x in by_day[d["day"]]["stops"]],
        "drive": by_day[d["day"]]["drive"],
        "risk": by_day[d["day"]]["risk"],
    } for d in result["days"]]

    # 5. Partners on the chosen route
    matched = partners.match(
        db, trip, chosen["days"], chosen["distance_km"], extras, chosen["transport_cost"],
        hire=trip.transport == "mixed" and not vehicle,
    ) if db is not None else {"picks": [], "budget": None}
    lines = partners.day_lines(matched["picks"])
    for d in itinerary:
        d["activities"] = [*d["activities"], *lines.get(d["day"], [])]

    total = totals(chosen)
    user_budget = trip.budget_lkr or None
    v = budget.VEHICLES[subtype]
    return {
        "trip_id": trip.id,
        "generated_at": datetime.now(COLOMBO_TZ).isoformat(timespec="seconds"),
        "sources": {
            "routing": "google" if any(r["source"] == "google" for r in routes) else "mock",
            "weather": weather_source,
            "ai": ai_source,
            "cost_model": "budget_model.pkl",
        },
        "warnings": warnings,
        "settings": {
            "trip_days": trip_days, "departure_time": departure, "travel_style": style,
            "transport": trip.transport, "peak_season": peak,
            "vehicle": {"subtype": subtype, "label": v["label"], "count": n_vehicles, "ownership": ownership,
                        "fuel_type": v["fuel_type"]},
        },
        "routes": [{
            "id": r["id"], "label": r["label"], "order": r["order"],
            "stops": [geo.place(x)["name"] for x in r["order"]],
            "distance_km": r["distance_km"], "expressway_km": r["expressway_km"], "drive_hours": r["drive_hours"],
            "traffic_level": r["traffic_level"], "weather_risk": r["weather_risk"], "score": r["score"],
            "transport_cost": r["transport_cost"], "vehicle_cost": r["vehicle_cost"],
            "legs": r["legs"], "model_inputs": r["model_inputs"],
            "path": routing.route_path(trip.start_city, r["order"], r["polyline"]),
            "path_source": "road" if r["polyline"] else "straight",
            "points": [{"slug": x, "name": geo.place(x)["name"], "lat": geo.place(x)["lat"], "lon": geo.place(x)["lon"]}
                       for x in [trip.start_city, *r["order"]]],
        } for r in routes],
        "recommended_route_id": chosen["id"],
        "recommendation_reason": result["reason"],
        "feasibility": chosen["feasibility"],
        "budget": {
            "transport": chosen["transport_cost"],
            "transport_kind": "public" if public else "vehicle",
            **extras,
            "total": total,
            "user_budget": user_budget,
            "difference": (user_budget - total["estimate"]) if user_budget else None,
            "verdict": None if not user_budget else (
                "over" if total["low"] > user_budget else "tight" if total["estimate"] > user_budget else "within"),
        },
        "partners": matched,
        "weather": list(weather_by_slug.values()),
        "itinerary": itinerary,
        "tips": result["tips"],
    }
