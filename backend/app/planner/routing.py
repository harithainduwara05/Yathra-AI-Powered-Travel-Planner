"""Road routes for a trip loop: start → stops → back to start.

With GOOGLE_MAPS_API_KEY set, distances, drive times, traffic and expressway use come from the
Google Routes API. Without it, a mock router estimates them from straight-line distance and
known expressway corridors, so the rest of the pipeline works the same either way.
"""

import itertools
import json
import logging
import re
import urllib.request
from datetime import datetime

from . import geo

log = logging.getLogger(__name__)

ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
FIELD_MASK = ",".join([
    "routes.distanceMeters", "routes.duration", "routes.staticDuration", "routes.polyline.encodedPolyline",
    "routes.legs.distanceMeters", "routes.legs.duration", "routes.legs.staticDuration",
    "routes.legs.steps.distanceMeters", "routes.legs.steps.navigationInstruction.instructions",
])
MAX_PATH_POINTS = 1500  # points sent to the map per route
EXPRESSWAY_RE = re.compile(r"expressway|\bE0\d\b", re.IGNORECASE)


def loop_km(order: list[str], start: str) -> float:
    path = [start, *order, start]
    return sum(geo.haversine_km(a, b) for a, b in zip(path, path[1:]))


def shortest_order(stops: list[str], start: str) -> list[str]:
    """Stop order with the shortest round trip (exact up to 7 stops, nearest-neighbour beyond)."""
    if len(stops) <= 7:
        return list(min(itertools.permutations(stops), key=lambda o: loop_km(list(o), start)))
    left, order, here = set(stops), [], start
    while left:
        here = min(left, key=lambda s: geo.haversine_km(here, s))
        order.append(here)
        left.remove(here)
    return order


def decode_polyline(encoded: str) -> list[list[float]]:
    """Google's encoded polyline → [[lat, lon], ...]."""
    points, index, lat, lon = [], 0, 0, 0
    while index < len(encoded):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += delta
            else:
                lon += delta
        points.append([lat / 1e5, lon / 1e5])
    return points


def route_path(start: str, order: list[str], polyline: str | None) -> list[list[float]]:
    """The road line for the map: Google's when there is one, otherwise straight lines between stops."""
    if polyline:
        try:
            pts = decode_polyline(polyline)
            if len(pts) < 2 or not all(5.5 <= lat <= 10.2 and 79.3 <= lon <= 82.2 for lat, lon in pts):
                raise ValueError("path is not inside Sri Lanka")
            step = -(-len(pts) // MAX_PATH_POINTS)  # keep the response small; the line still looks the same
            return pts[::step] + ([pts[-1]] if (len(pts) - 1) % step else [])
        except (IndexError, ValueError) as exc:
            log.warning("Bad route polyline (%s); drawing straight lines", exc)
    return [[geo.place(s)["lat"], geo.place(s)["lon"]] for s in [start, *order, start]]


def traffic_level(ratio: float) -> str:
    """Traffic from how much longer the live drive time is than the free-flow time."""
    return "Heavy" if ratio >= 1.3 else "Moderate" if ratio >= 1.1 else "Low"


# ---------- Mock router ----------

def leg_terrain(a: str, b: str) -> str:
    """The road between two places, the same in both directions: hills if either end is in the hills, and
    city streets only when both ends are cities (the way out of Colombo is mostly open road)."""
    ends = sorted((geo.TERRAIN[a], geo.TERRAIN[b]))
    if "Hill_Country" in ends:
        return "Hill_Country"
    open_road = [t for t in ends if t != "Flat_Urban"]
    return max(open_road, key=lambda t: (geo.SPEED_KMH[t], t)) if open_road else "Flat_Urban"


def mock_leg(a: str, b: str, avoid_expressways: bool) -> dict:
    terrain = leg_terrain(a, b)
    km = geo.haversine_km(a, b) * geo.ROAD_FACTOR[terrain]
    exp = 0.0 if avoid_expressways else geo.expressway_km(a, b, km)
    if avoid_expressways and geo.expressway_km(a, b, km):
        km *= 1.05  # the old main roads are a little longer
    hours = exp / geo.EXPRESSWAY_KMH + (km - exp) / geo.SPEED_KMH[terrain]
    return {"from": a, "to": b, "distance_km": round(km, 1), "expressway_km": exp, "drive_hours": round(hours, 2)}


def _mock_traffic(path: list[str], total_km: float, departure: datetime, peak_season: bool) -> str:
    rush = 7 <= departure.hour < 10 or 16 <= departure.hour < 19
    via_colombo = "colombo" in path
    # City rush hour dominates a short trip; on a long one it is only the first hour or so
    if via_colombo and rush and total_km < 150:
        return "Heavy"
    return "Moderate" if via_colombo or peak_season or rush else "Low"


def mock_route(start: str, order: list[str], avoid_expressways: bool, departure: datetime, peak_season: bool) -> dict:
    path = [start, *order, start]
    legs = [mock_leg(a, b, avoid_expressways) for a, b in zip(path, path[1:])]
    traffic = _mock_traffic(path, sum(l["distance_km"] for l in legs), departure, peak_season)
    slow = {"Heavy": 1.3, "Moderate": 1.1, "Low": 1.0}[traffic]
    for leg in legs:
        leg["drive_hours"] = round(leg["drive_hours"] * slow, 2)
    return {"legs": legs, "traffic_level": traffic, "polyline": None, "source": "mock"}


# ---------- Google Routes API ----------

def _latlng(slug: str) -> dict:
    p = geo.place(slug)
    return {"location": {"latLng": {"latitude": p["lat"], "longitude": p["lon"]}}}


def _seconds(duration: str | None) -> float:
    return float(duration.rstrip("s")) if duration else 0.0


def google_route(api_key: str, start: str, order: list[str], avoid_expressways: bool, departure: datetime) -> dict:
    body = {
        "origin": _latlng(start),
        "destination": _latlng(start),
        "intermediates": [_latlng(s) for s in order],
        "travelMode": "DRIVE",
        "routingPreference": "TRAFFIC_AWARE",
        "routeModifiers": {"avoidHighways": avoid_expressways, "avoidTolls": avoid_expressways},
        "languageCode": "en",
        "units": "METRIC",
    }
    if departure > datetime.now(departure.tzinfo):  # Google rejects departure times in the past
        body["departureTime"] = departure.isoformat()
    req = urllib.request.Request(
        ROUTES_URL, data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json", "X-Goog-Api-Key": api_key, "X-Goog-FieldMask": FIELD_MASK},
    )
    with urllib.request.urlopen(req, timeout=15) as res:
        route = json.load(res)["routes"][0]

    path = [start, *order, start]
    legs = []
    for (a, b), leg in zip(zip(path, path[1:]), route["legs"]):
        exp_m = sum(s.get("distanceMeters", 0) for s in leg.get("steps", [])
                    if EXPRESSWAY_RE.search(s.get("navigationInstruction", {}).get("instructions", "")))
        legs.append({
            "from": a, "to": b,
            "distance_km": round(leg["distanceMeters"] / 1000, 1),
            "expressway_km": round(exp_m / 1000, 1),
            "drive_hours": round(_seconds(leg.get("duration")) / 3600, 2),
        })
    live, free = _seconds(route.get("duration")), _seconds(route.get("staticDuration"))
    return {
        "legs": legs,
        "traffic_level": traffic_level(live / free if free else 1.0),
        "polyline": route.get("polyline", {}).get("encodedPolyline"),
        "source": "google",
    }


def candidate_routes(start: str, stops: list[str], departure: datetime, peak_season: bool, api_key: str) -> tuple[list[dict], str | None]:
    """Up to three route options: the user's stop order, the shortest loop, and a no-expressway loop.

    Returns (routes, warning). Falls back to the mock router per route if Google fails.
    """
    best = shortest_order(stops, start)
    plans = [("your-order", "Your stop order", stops, False)]
    if best != stops:
        plans.append(("shortest", "Shortest loop", best, False))
    plans.append(("scenic", "Scenic, no expressways", best, True))

    routes, warning = [], None
    for rid, label, order, avoid in plans:
        r = None
        if api_key and warning is None:  # after one failure, do not wait on Google again
            try:
                r = google_route(api_key, start, order, avoid, departure)
            except Exception as exc:  # noqa: BLE001 - any failure means "use the estimate"
                log.warning("Google Routes failed, using mock route: %s", exc)
                warning = "Google Maps could not be reached, so distances are estimates."
        if r is None:
            r = mock_route(start, order, avoid, departure, peak_season)
        legs = r["legs"]
        r.update({
            "id": rid, "label": label, "order": order, "avoid_expressways": avoid,
            "distance_km": round(sum(l["distance_km"] for l in legs), 1),
            "expressway_km": round(sum(l["expressway_km"] for l in legs), 1),
            "drive_hours": round(sum(l["drive_hours"] for l in legs), 1),
        })
        routes.append(r)

    # A "scenic" option identical to another (no expressway on the way anyway) adds nothing
    if len(routes) > 1 and routes[-1]["id"] == "scenic" and not any(r["expressway_km"] for r in routes[:-1]):
        routes.pop()
    return routes, warning
