"""Weather for each stop over the trip dates.

Open-Meteo (free, no key) forecasts up to 16 days ahead. Further out, or if it cannot be
reached, the planner uses Sri Lanka's monsoon pattern for that month and region instead.
"""

import json
import logging
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta

from ..dates import today as sri_lanka_today
from . import geo

log = logging.getLogger(__name__)

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
FORECAST_DAYS = 16
CACHE_SECONDS = 30 * 60
_cache: dict[tuple, tuple[float, list]] = {}

# Which side of the island each monsoon soaks
SOUTH_WEST_WET = {"Western", "Southern", "Sabaragamuwa"}
NORTH_EAST_WET = {"Northern", "Eastern", "North Central", "Uva"}
HILL_SW_WET = {"kandy", "nuwara-eliya"}  # western slopes of the hills get the south-west rains


def climate_rain_chance(slug: str, month: int) -> int:
    province = geo.place(slug)["province"]
    if 5 <= month <= 9 and (province in SOUTH_WEST_WET or slug in HILL_SW_WET):
        return 70
    if month in (11, 12, 1) and (province in NORTH_EAST_WET or slug == "ella"):
        return 65
    if month in (3, 4, 10, 11):  # inter-monsoon afternoon thunderstorms, island-wide
        return 50
    return 25


def climate_temps(slug: str) -> tuple[int, int]:
    if slug == "nuwara-eliya":
        return 20, 11
    if geo.TERRAIN[slug] == "Hill_Country":
        return 27, 18
    return 31, 24


def risk_of(rain_chance: int | None, code: int | None) -> str:
    rain, code = rain_chance or 0, code or 0
    if code >= 95 or rain >= 70:
        return "high"
    return "medium" if rain >= 50 else "low"


def _climate(slug: str, start: date, end: date) -> list[dict]:
    hi, lo = climate_temps(slug)
    out, d = [], start
    while d <= end:
        rain = climate_rain_chance(slug, d.month)
        out.append({"date": d.isoformat(), "weather_code": None, "temp_max": hi, "temp_min": lo,
                    "rain_chance": rain, "risk": risk_of(rain, None)})
        d += timedelta(days=1)
    return out


def _forecast(slug: str, start: date, end: date) -> list[dict]:
    key = (slug, start, end)
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    p = geo.place(slug)
    query = urllib.parse.urlencode({
        "latitude": p["lat"], "longitude": p["lon"], "timezone": "Asia/Colombo",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        "start_date": start.isoformat(), "end_date": end.isoformat(),
    })
    with urllib.request.urlopen(f"{OPEN_METEO_URL}?{query}", timeout=15) as res:
        daily = json.load(res)["daily"]
    out = [{
        "date": daily["time"][i],
        "weather_code": daily["weather_code"][i],
        "temp_max": daily["temperature_2m_max"][i],
        "temp_min": daily["temperature_2m_min"][i],
        "rain_chance": daily["precipitation_probability_max"][i],
        "risk": risk_of(daily["precipitation_probability_max"][i], daily["weather_code"][i]),
    } for i in range(len(daily["time"]))]
    _cache[key] = (time.time(), out)
    return out


def trip_weather(slugs: list[str], start: date, end: date) -> tuple[dict[str, dict], str]:
    """{slug: {"source", "days": [...]}} for each stop, plus the overall source label."""
    today = sri_lanka_today()
    in_range = start <= today + timedelta(days=FORECAST_DAYS - 1) and end >= today
    result, sources = {}, set()
    for slug in slugs:
        days, source = None, "climate"
        if in_range:
            try:
                f_start, f_end = max(start, today), min(end, today + timedelta(days=FORECAST_DAYS - 1))
                forecast = {d["date"]: d for d in _forecast(slug, f_start, f_end)}
                # Forecast where it exists, monsoon pattern for any days past the forecast window
                days = [forecast.get(d["date"], d) for d in _climate(slug, start, end)]
                source = "open-meteo"
            except Exception as exc:  # noqa: BLE001
                log.warning("Open-Meteo failed for %s, using climate: %s", slug, exc)
        if days is None:
            days = _climate(slug, start, end)
        sources.add(source)
        result[slug] = {"slug": slug, "name": geo.place(slug)["name"], "source": source, "days": days}
    return result, "open-meteo" if sources == {"open-meteo"} else "climate" if sources == {"climate"} else "mixed"
