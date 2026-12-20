"""Predict the transport cost of a trip in LKR with the trained model.

    python predict.py                       # runs the built-in example trip
    python predict.py --json trip.json      # one trip (object) or many (list) from a JSON file
    python predict.py --csv trips.csv       # many trips; writes trips_predicted.csv next to it

From Python:
    from predict import BudgetPredictor
    BudgetPredictor().predict({...})   # -> {"estimate_lkr": 18540, "low_lkr": 16210, "high_lkr": 21300, ...}
"""

import argparse
import json
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from features import RAW_INPUTS, build_features

ARTIFACTS = Path(__file__).resolve().parent / "artifacts"

EXAMPLE_TRIP = {
    "vehicle_type": "Van",
    "vehicle_subtype": "High_Roof_Van",
    "ownership_type": "Rental_With_Driver",
    "fuel_type": "Auto_Diesel",
    "fuel_price_lkr_per_l": 405.0,
    "fuel_efficiency_km_per_l": 10.5,
    "vehicle_age_years": 5,
    "passenger_count": 6,
    "distance_km": 320.0,
    "trip_days": 3,
    "trip_type": "Multi_Day_Tour",
    "origin_province": "Western",
    "destination_province": "Central",
    "route_terrain": "Hill_Country",
    "uses_expressway": "Yes",
    "expressway_km": 40.0,
    "traffic_level": "Moderate",
    "ac_enabled": "Yes",
    "waiting_hours": 2.0,
    "month": 12,
    "is_peak_season": "Yes",
    "is_night_trip": "No",
    "driver_allowance_required": "Yes",
}


def lkr(n: float) -> str:
    return f"LKR {n:,.0f}"


class BudgetPredictor:
    """Loads the model once; predicting many trips at a time is fast (vectorised)."""

    def __init__(self, artifacts: Path = ARTIFACTS):
        meta_path = artifacts / "model_meta.json"
        if not meta_path.exists():
            raise FileNotFoundError(f"No trained model in {artifacts}. Run: python train.py")
        self.meta = json.loads(meta_path.read_text(encoding="utf-8"))
        self.levels = self.meta["category_levels"]
        self.point = lgb.Booster(model_file=str(artifacts / "model_point.txt"))
        # Calibrated on out-of-fold errors during training: ~80% of real costs fall in [low, high]
        q = self.meta["range_log_residual_quantiles"]
        self.q_low, self.q_high = q["p10"], q["p90"]

    def _check(self, df: pd.DataFrame):
        missing = [c for c in RAW_INPUTS if c not in df.columns]
        if missing:
            raise ValueError(f"Missing fields: {missing}")
        for col, levels in self.levels.items():
            bad = sorted(set(df[col].astype(str)) - set(levels))
            if bad:
                raise ValueError(f"Unknown {col} value(s) {bad}. Allowed: {levels}")
        for col in ("distance_km", "fuel_efficiency_km_per_l", "fuel_price_lkr_per_l", "trip_days", "passenger_count"):
            if (pd.to_numeric(df[col]) <= 0).any():
                raise ValueError(f"{col} must be greater than 0")

    def predict_frame(self, trips: pd.DataFrame) -> pd.DataFrame:
        self._check(trips)
        X = build_features(trips, self.levels)
        pred_log = self.point.predict(X)
        est = np.expm1(pred_log)
        low = np.minimum(np.expm1(pred_log + self.q_low), est)
        high = np.maximum(np.expm1(pred_log + self.q_high), est)
        # The dataset's prices are rounded to LKR 10, so the output is too
        return pd.DataFrame({
            "estimate_lkr": np.round(est, -1).astype(int),
            "low_lkr": np.round(low, -1).astype(int),
            "high_lkr": np.round(high, -1).astype(int),
        }, index=trips.index)

    def predict(self, trip: dict) -> dict:
        row = self.predict_frame(pd.DataFrame([trip])).iloc[0]
        return {
            "estimate_lkr": int(row.estimate_lkr),
            "low_lkr": int(row.low_lkr),
            "high_lkr": int(row.high_lkr),
            "currency": "LKR",
            "summary": f"About {lkr(row.estimate_lkr)} (likely {lkr(row.low_lkr)} – {lkr(row.high_lkr)})",
        }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--json", type=Path, help="JSON file with one trip object or a list of them")
    src.add_argument("--csv", type=Path, help="CSV file with one trip per row")
    args = ap.parse_args()

    model = BudgetPredictor()

    if args.csv:
        df = pd.read_csv(args.csv)
        out = pd.concat([df, model.predict_frame(df)], axis=1)
        dest = args.csv.with_name(f"{args.csv.stem}_predicted.csv")
        out.to_csv(dest, index=False)
        print(f"Predicted {len(out):,} trips -> {dest}")
        return

    trips = json.loads(args.json.read_text(encoding="utf-8")) if args.json else EXAMPLE_TRIP
    trips = trips if isinstance(trips, list) else [trips]
    if not args.json:
        print("Example trip: 3-day hill-country tour, rented van with driver, 6 people, 320 km\n")
    for i, trip in enumerate(trips, 1):
        r = model.predict(trip)
        label = f"Trip {i}: " if len(trips) > 1 else ""
        print(f"{label}Estimated transport cost: {lkr(r['estimate_lkr'])}")
        print(f"{' ' * len(label)}Likely range (P10–P90):   {lkr(r['low_lkr'])} – {lkr(r['high_lkr'])}")

    m = model.meta["test_metrics"]
    print(f"\nModel accuracy on unseen test trips: R² {m['r2']:.3f}, average error {m['mape_pct']:.1f}%, "
          f"{m['within_10pct']:.0f}% of trips within ±10%")


if __name__ == "__main__":
    main()
