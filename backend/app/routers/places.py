import json
import time
import urllib.parse
import urllib.request

from fastapi import APIRouter, HTTPException, status

from ..catalog import DESTINATION_BY_SLUG, DESTINATIONS

router = APIRouter(prefix="/api", tags=["places"])

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
CACHE_SECONDS = 30 * 60
_weather_cache: dict[str, tuple[float, dict]] = {}


def _fetch_json(url: str, attempts: int = 2, timeout: float = 15):
    """GET JSON, retrying once: Open-Meteo sometimes stalls on the first request."""
    for i in range(attempts):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as res:
                return json.load(res)
        except Exception:
            if i == attempts - 1:
                raise


@router.get("/destinations")
def list_destinations():
    return DESTINATIONS


@router.get("/weather/{slug}")
def get_weather(slug: str):
    """Current weather and a 7-day forecast from Open-Meteo (free, no API key), cached for 30 minutes."""
    place = DESTINATION_BY_SLUG.get(slug)
    if place is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown destination")

    cached = _weather_cache.get(slug)
    if cached and time.time() - cached[0] < CACHE_SECONDS:
        return cached[1]

    query = urllib.parse.urlencode({
        "latitude": place["lat"],
        "longitude": place["lon"],
        "current": "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        "timezone": "Asia/Colombo",
        "forecast_days": 7,
    })
    try:
        raw = _fetch_json(f"{OPEN_METEO_URL}?{query}")
    except Exception:
        # Serve stale data rather than nothing when the weather service is down
        if cached:
            return cached[1]
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Weather service is unavailable right now")

    cur, daily = raw["current"], raw["daily"]
    data = {
        "slug": slug,
        "name": place["name"],
        "current": {
            "time": cur["time"],
            "temperature": cur["temperature_2m"],
            "humidity": cur["relative_humidity_2m"],
            "wind_speed": cur["wind_speed_10m"],
            "weather_code": cur["weather_code"],
        },
        "daily": [
            {
                "date": daily["time"][i],
                "weather_code": daily["weather_code"][i],
                "temp_max": daily["temperature_2m_max"][i],
                "temp_min": daily["temperature_2m_min"][i],
                "rain_chance": daily["precipitation_probability_max"][i],
            }
            for i in range(len(daily["time"]))
        ],
    }
    _weather_cache[slug] = (time.time(), data)
    return data
