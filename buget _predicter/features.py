"""Feature engineering shared by training and prediction, so both always build the same columns."""

import numpy as np
import pandas as pd

TARGET = "total_cost_lkr"
ID_COL = "trip_id"

CATEGORICAL = [
    "vehicle_type", "vehicle_subtype", "ownership_type", "fuel_type", "trip_type",
    "origin_province", "destination_province", "route_terrain", "traffic_level",
]
BINARY = ["uses_expressway", "ac_enabled", "is_peak_season", "is_night_trip", "driver_allowance_required"]
NUMERIC = [
    "fuel_price_lkr_per_l", "fuel_efficiency_km_per_l", "vehicle_age_years", "passenger_count",
    "distance_km", "trip_days", "expressway_km", "waiting_hours", "month",
]
RAW_INPUTS = CATEGORICAL + BINARY + NUMERIC

ENGINEERED = [
    "fuel_litres", "fuel_cost_lkr", "km_per_day", "normal_road_km", "expressway_share",
    "same_province", "log_distance", "cost_per_passenger_km_proxy", "month_sin", "month_cos",
]
FEATURES = RAW_INPUTS + ENGINEERED


def build_features(df: pd.DataFrame, categories: dict[str, list[str]] | None = None) -> pd.DataFrame:
    """Return the model matrix. `categories` fixes the category levels (taken from training data)."""
    missing = [c for c in RAW_INPUTS if c not in df.columns]
    if missing:
        raise ValueError(f"Missing input columns: {missing}")

    X = df[RAW_INPUTS].copy()

    for col in BINARY:
        X[col] = X[col].map({"Yes": 1, "No": 0, True: 1, False: 0, 1: 1, 0: 0}).astype("int8")
    for col in NUMERIC:
        X[col] = pd.to_numeric(X[col], errors="raise").astype("float64")

    # Physics of a road trip: fuel burnt and what it costs is the core of most bills
    X["fuel_litres"] = X["distance_km"] / X["fuel_efficiency_km_per_l"]
    X["fuel_cost_lkr"] = X["fuel_litres"] * X["fuel_price_lkr_per_l"]
    X["km_per_day"] = X["distance_km"] / X["trip_days"]
    X["normal_road_km"] = (X["distance_km"] - X["expressway_km"]).clip(lower=0)
    X["expressway_share"] = np.where(X["distance_km"] > 0, X["expressway_km"] / X["distance_km"], 0.0)
    X["same_province"] = (df["origin_province"].values == df["destination_province"].values).astype("int8")
    X["log_distance"] = np.log1p(X["distance_km"])
    X["cost_per_passenger_km_proxy"] = X["fuel_cost_lkr"] / X["passenger_count"].clip(lower=1)
    X["month_sin"] = np.sin(2 * np.pi * X["month"] / 12)
    X["month_cos"] = np.cos(2 * np.pi * X["month"] / 12)

    for col in CATEGORICAL:
        levels = categories[col] if categories else sorted(X[col].astype(str).unique())
        X[col] = pd.Categorical(X[col].astype(str), categories=levels)

    return X[FEATURES]


def category_levels(X: pd.DataFrame) -> dict[str, list[str]]:
    return {c: list(X[c].cat.categories) for c in CATEGORICAL}
