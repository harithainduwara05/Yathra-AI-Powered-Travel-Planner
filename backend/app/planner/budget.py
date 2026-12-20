"""Trip cost: the trained transport model (budget_model.pkl) plus rule-based stay, food and activities.

The model needs 23 inputs. The user gives only a few of them (stops, dates, travellers, travel
style); the rest come from the route (distance, expressway, traffic, terrain), the dates
(month, peak season, night driving) and a vehicle profile chosen for the group.
"""

import importlib.util
import math
import pickle
import threading
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from ..config import get_settings
from . import geo

DEFAULT_MODEL_DIR = Path(__file__).resolve().parents[3] / "buget _predicter"

# What the dataset covers; inputs are kept inside these so the model never extrapolates
MAX_MODEL_DAYS = 10
MAX_WAITING_HOURS = 4.0
FUEL_PRICE_RANGE = {
    "Petrol_92": (394, 424), "Hybrid_Petrol": (394, 424), "Petrol_95": (475, 505),
    "Auto_Diesel": (382, 412), "Super_Diesel": (495, 565),
}
PEAK_MONTHS = {12, 1, 4, 7, 8}  # Christmas/New Year, Sinhala & Tamil New Year, Esala/August holidays

# Vehicle profiles: medians from the training dataset (fuel use and age by subtype)
VEHICLES = {
    "Three_Wheeler":   {"vehicle_type": "Three_Wheeler", "fuel_type": "Petrol_92", "km_per_l": 23.1, "seats": 3, "label": "Three-wheeler"},
    "Mini_Car":        {"vehicle_type": "Car", "fuel_type": "Petrol_92", "km_per_l": 16.2, "seats": 3, "label": "Small car"},
    "Sedan_Car":       {"vehicle_type": "Car", "fuel_type": "Hybrid_Petrol", "km_per_l": 13.9, "seats": 4, "label": "Sedan (hybrid)"},
    "Compact_SUV":     {"vehicle_type": "Jeep_SUV", "fuel_type": "Hybrid_Petrol", "km_per_l": 14.1, "seats": 4, "label": "Compact SUV"},
    "Luxury_4x4_Jeep": {"vehicle_type": "Jeep_SUV", "fuel_type": "Super_Diesel", "km_per_l": 7.6, "seats": 6, "label": "Luxury 4x4"},
    "Flat_Roof_Van":   {"vehicle_type": "Van", "fuel_type": "Auto_Diesel", "km_per_l": 11.0, "seats": 9, "label": "Van"},
    "High_Roof_Van":   {"vehicle_type": "Van", "fuel_type": "Auto_Diesel", "km_per_l": 9.7, "seats": 14, "label": "High-roof van"},
}
VEHICLE_AGE_YEARS = 6

# Per night per room (2 people a room), and per person per day, in LKR
STAY_PER_ROOM = {"budget": 5000, "comfort": 14000, "luxury": 40000}
FOOD_PER_PERSON = {"budget": 2500, "comfort": 5500, "luxury": 12000}
ACTIVITIES_PER_PERSON = {"budget": 1500, "comfort": 4000, "luxury": 9000}
# Public transport fares per person per km, plus short tuk-tuk hops at each stop per day
FARE_PER_KM = {"public_transport": 2.6, "train": 2.2}
LOCAL_HOPS_PER_DAY = 1500


def choose_vehicle(travelers: int, style: str, total_km: float, requested: str | None) -> tuple[str, int]:
    """(subtype, number of vehicles) for the group."""
    if requested:
        return requested, math.ceil(travelers / VEHICLES[requested]["seats"])
    if travelers <= 2 and style == "budget" and total_km <= 120:
        return "Three_Wheeler", 1
    if travelers <= 3 and style == "budget":
        return "Mini_Car", 1
    if travelers <= 4:
        return ("Compact_SUV" if style == "luxury" else "Sedan_Car"), 1
    if travelers <= 6 and style == "luxury":
        return "Luxury_4x4_Jeep", 1
    if travelers <= 9:
        return "Flat_Roof_Van", 1
    return "High_Roof_Van", math.ceil(travelers / VEHICLES["High_Roof_Van"]["seats"])


def ownership_for(transport: str) -> str:
    # "private_vehicle" = the traveller's own car; everything else hires a car with a driver
    return "Private" if transport == "private_vehicle" else "Rental_With_Driver"


def fuel_price(fuel_type: str) -> tuple[float, bool]:
    s = get_settings()
    price = {
        "Petrol_92": s.fuel_price_petrol_92, "Hybrid_Petrol": s.fuel_price_petrol_92,
        "Petrol_95": s.fuel_price_petrol_95, "Auto_Diesel": s.fuel_price_auto_diesel,
        "Super_Diesel": s.fuel_price_super_diesel,
    }[fuel_type]
    lo, hi = FUEL_PRICE_RANGE[fuel_type]
    clamped = min(max(price, lo), hi)
    return clamped, clamped != price


def dominant_terrain(path: list[str]) -> str:
    """Hill roads dominate fuel use, so any hill stop makes it a hill-country trip."""
    terrains = [geo.TERRAIN[s] for s in path]
    if "Hill_Country" in terrains:
        return "Hill_Country"
    return max(set(terrains), key=terrains.count)


def model_inputs(*, start: str, route: dict, start_date: date, trip_days: int, travelers: int,
                 subtype: str, n_vehicles: int, ownership: str, departure_hour: int) -> tuple[dict, list[str]]:
    """The 23 raw inputs of budget_model.pkl for one vehicle, plus notes on any adjustments."""
    v = VEHICLES[subtype]
    notes = []
    price, clamped = fuel_price(v["fuel_type"])
    if clamped:
        notes.append(f"Fuel price kept at LKR {price:.0f}/l, the range the cost model knows.")
    days = min(trip_days, MAX_MODEL_DAYS)
    if trip_days > MAX_MODEL_DAYS:
        notes.append(f"The cost model covers trips up to {MAX_MODEL_DAYS} days, so longer trips are scaled up from that.")
    order = route["order"]
    farthest = max(order, key=lambda s: geo.haversine_km(start, s))
    multi_day = trip_days > 1
    driver = ownership == "Rental_With_Driver"
    return {
        "vehicle_type": v["vehicle_type"],
        "vehicle_subtype": subtype,
        "ownership_type": ownership,
        "fuel_type": v["fuel_type"],
        "fuel_price_lkr_per_l": price,
        "fuel_efficiency_km_per_l": v["km_per_l"],
        "vehicle_age_years": VEHICLE_AGE_YEARS,
        "passenger_count": max(1, math.ceil(travelers / n_vehicles)),
        "distance_km": route["distance_km"] * days / trip_days,
        "trip_days": days,
        "trip_type": "Multi_Day_Tour" if multi_day else "Round_Trip",
        "origin_province": geo.model_province(start),
        "destination_province": geo.model_province(farthest),
        "route_terrain": dominant_terrain([start, *order]),
        "uses_expressway": "Yes" if route["expressway_km"] > 0 else "No",
        "expressway_km": route["expressway_km"] * days / trip_days,
        "traffic_level": route["traffic_level"],
        "ac_enabled": "No" if subtype == "Three_Wheeler" else "Yes",
        "waiting_hours": min(MAX_WAITING_HOURS, 0.75 * len(order)),
        "month": start_date.month,
        "is_peak_season": "Yes" if start_date.month in PEAK_MONTHS else "No",
        "is_night_trip": "Yes" if departure_hour >= 19 or departure_hour < 5 else "No",
        "driver_allowance_required": "Yes" if driver and multi_day else "No",
    }, notes


class BudgetModel:
    """Loads budget_model.pkl once (thread-safe) and predicts transport cost in LKR."""

    _lock = threading.Lock()
    _instance = None

    def __init__(self, folder: Path):
        spec = importlib.util.spec_from_file_location("budget_features", folder / "features.py")
        self.features = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.features)
        with open(folder / "artifacts" / "budget_model.pkl", "rb") as f:
            bundle = pickle.load(f)
        self.booster = bundle["model"]
        self.levels = bundle["category_levels"]
        q = bundle["range_log_residual_quantiles"]
        self.q_low, self.q_high = q["p10"], q["p90"]

    @classmethod
    def get(cls) -> "BudgetModel":
        with cls._lock:
            if cls._instance is None:
                folder = Path(get_settings().budget_model_dir or DEFAULT_MODEL_DIR)
                cls._instance = cls(folder)
            return cls._instance

    def predict(self, inputs: dict) -> dict:
        X = self.features.build_features(pd.DataFrame([inputs]), self.levels)
        log_cost = float(self.booster.predict(X)[0])
        est = float(np.expm1(log_cost))
        return {
            "estimate": est,
            "low": min(float(np.expm1(log_cost + self.q_low)), est),
            "high": max(float(np.expm1(log_cost + self.q_high)), est),
        }


def round10(x: float) -> int:
    return int(round(x, -1))


def transport_cost(inputs: dict, n_vehicles: int, trip_days: int) -> dict:
    """Model cost for the whole group (all vehicles, full trip length)."""
    p = BudgetModel.get().predict(inputs)
    scale = n_vehicles * trip_days / inputs["trip_days"]
    return {k: round10(v * scale) for k, v in p.items()}


def public_transport_cost(transport: str, distance_km: float, travelers: int, trip_days: int) -> dict:
    rate = FARE_PER_KM.get(transport, FARE_PER_KM["public_transport"])
    est = distance_km * rate * travelers + LOCAL_HOPS_PER_DAY * math.ceil(travelers / 3) * trip_days
    return {"estimate": round10(est), "low": round10(est * 0.8), "high": round10(est * 1.3)}


def other_costs(style: str, travelers: int, trip_days: int) -> dict:
    nights = max(trip_days - 1, 0)
    rooms = math.ceil(travelers / 2)
    return {
        "stay": round10(STAY_PER_ROOM[style] * rooms * nights),
        "food": round10(FOOD_PER_PERSON[style] * travelers * trip_days),
        "activities": round10(ACTIVITIES_PER_PERSON[style] * travelers * trip_days),
    }
