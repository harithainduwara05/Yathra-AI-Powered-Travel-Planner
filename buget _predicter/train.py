"""Train the LightGBM trip transport cost model (output in LKR).

    python train.py                 # full run (about 3-4 minutes on 4 cores)
    python train.py --trials 8      # quicker tuning

Steps
1. Load and check the dataset.
2. 80% / 20% split (stratified on cost bands, fixed seed). The 20% test set is not touched until the end.
3. Random search over LightGBM settings with 5-fold cross-validation on the 80% only
   (fast learning rate 0.1 + early stopping, so each trial takes seconds).
4. Final model on the 80% with a smaller learning rate. Its out-of-fold errors set the
   likely price range (P10-P90), so the range is calibrated on data the model did not see.
5. Report on the 20% test set and save everything to artifacts/.

Model choice (tested): LightGBM with linear trees (a small linear model in each leaf) beat
plain trees by about 5% in CV error and needs fewer rounds, because cost grows smoothly
with distance, fuel and days. Extra log-scaled inputs and Huber loss did not help.

The model learns log(1 + cost): costs range from LKR 150 to 680,000, and errors on a trip
are roughly proportional to its size, so the log scale gives much better relative accuracy.
"""

import argparse
import json
import pickle
import time
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, train_test_split

from features import CATEGORICAL, FEATURES, ID_COL, TARGET, build_features, category_levels

HERE = Path(__file__).resolve().parent
DATA = HERE / "sri_lanka_transport_cost_dataset_15000.csv"
OUT = HERE / "artifacts"
SEED = 42

BASE_PARAMS = {
    "objective": "regression",
    "metric": "l2",
    "verbosity": -1,
    "seed": SEED,
    "num_threads": 0,  # all cores
    "feature_pre_filter": False,
    "linear_tree": True,
    "bagging_freq": 1,
}

# Trial 0 = the best setting found while building this model; the rest explore around it
DEFAULT_TRIAL = {
    "num_leaves": 7, "min_child_samples": 5, "max_depth": 8, "feature_fraction": 1.0, "bagging_fraction": 0.7,
    "lambda_l1": 0.1, "lambda_l2": 3.0, "linear_lambda": 0.1, "cat_smooth": 20,
}

SEARCH_SPACE = {
    "num_leaves": [5, 7, 11, 15, 23],
    "min_child_samples": [5, 10, 20, 40],
    "max_depth": [-1, 6, 8, 10],
    "feature_fraction": [0.85, 0.9, 1.0],
    "bagging_fraction": [0.6, 0.7, 0.8, 0.9],
    "lambda_l1": [0.0, 0.1, 0.5],
    "lambda_l2": [0.0, 1.0, 3.0, 10.0],
    "linear_lambda": [0.01, 0.1, 0.3, 1.0],
    "cat_smooth": [10, 20, 50],
}


def load_data() -> pd.DataFrame:
    df = pd.read_csv(DATA)
    if df[TARGET].isna().any() or (df[TARGET] <= 0).any():
        raise ValueError("The target column has missing or non-positive values")
    before = len(df)
    df = df.dropna().drop_duplicates(subset=[c for c in df.columns if c != ID_COL])
    if len(df) != before:
        print(f"Dropped {before - len(df)} rows with missing values or duplicates")
    return df.reset_index(drop=True)


def split(df: pd.DataFrame):
    # Stratify on cost deciles so both parts cover cheap tuk-tuk rides and long jeep tours alike
    bands = pd.qcut(df[TARGET], q=10, labels=False, duplicates="drop")
    return train_test_split(df, test_size=0.20, random_state=SEED, stratify=bands)


def cv_score(params: dict, dtrain: lgb.Dataset, folds, patience: int = 50, return_boosters: bool = False):
    res = lgb.cv(
        params,
        dtrain,
        num_boost_round=20_000,
        folds=folds,
        stratified=False,
        return_cvbooster=return_boosters,
        callbacks=[lgb.early_stopping(patience, verbose=False)],
    )
    key = next(k for k in res if k.endswith("l2-mean"))
    out = (float(np.sqrt(res[key][-1])), len(res[key]))
    return (*out, res["cvbooster"]) if return_boosters else out


def tune(X: pd.DataFrame, y_log: np.ndarray, trials: int) -> tuple[dict, list]:
    rng = np.random.default_rng(SEED)
    folds = list(KFold(n_splits=5, shuffle=True, random_state=SEED).split(X))
    dtrain = lgb.Dataset(X, y_log, categorical_feature=CATEGORICAL, free_raw_data=False)

    history = []
    best = None
    for t in range(trials):
        # Trial 0 is a sensible default; the rest are random draws from the search space
        sampled = DEFAULT_TRIAL if t == 0 else {k: v[rng.integers(len(v))] for k, v in SEARCH_SPACE.items()}
        params = {**BASE_PARAMS, "learning_rate": 0.1, **sampled}
        start = time.time()
        rmse, rounds = cv_score(params, dtrain, folds)
        history.append({"trial": t, "cv_rmse_log": rmse, "rounds": rounds, **sampled})
        mark = ""
        if best is None or rmse < best[0]:
            best, mark = (rmse, params), "  <- best"
        print(f"  trial {t + 1:>2}/{trials}  cv rmse(log) {rmse:.5f}  rounds {rounds:>5}  {time.time() - start:5.1f}s{mark}")
    return best[1], history


def metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    ape = np.abs(y_pred - y_true) / y_true
    return {
        "mae_lkr": float(mean_absolute_error(y_true, y_pred)),
        "rmse_lkr": float(np.sqrt(mean_squared_error(y_true, y_pred))),
        "r2": float(r2_score(y_true, y_pred)),
        "mape_pct": float(ape.mean() * 100),
        "median_ape_pct": float(np.median(ape) * 100),
        "within_5pct": float((ape <= 0.05).mean() * 100),
        "within_10pct": float((ape <= 0.10).mean() * 100),
        "within_20pct": float((ape <= 0.20).mean() * 100),
    }


def save_plots(y_true, y_pred, low, high, model: lgb.Booster):
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib not installed: skipping plots")
        return

    fig, ax = plt.subplots(figsize=(7, 7))
    ax.scatter(y_true, y_pred, s=6, alpha=0.35, color="#059669")
    lim = [max(100, min(y_true.min(), y_pred.min())), max(y_true.max(), y_pred.max()) * 1.1]
    ax.plot(lim, lim, color="#0c2a2f", lw=1)
    ax.set(xscale="log", yscale="log", xlim=lim, ylim=lim, xlabel="Actual cost (LKR)", ylabel="Predicted cost (LKR)",
           title="Test set (20%): predicted vs actual")
    fig.tight_layout()
    fig.savefig(OUT / "actual_vs_predicted.png", dpi=130)
    plt.close(fig)

    imp = pd.Series(model.feature_importance("gain"), index=model.feature_name()).sort_values()
    imp = imp / imp.sum() * 100
    fig, ax = plt.subplots(figsize=(8, 9))
    ax.barh(imp.index, imp.values, color="#10b981")
    ax.set(xlabel="Share of total gain (%)", title="Feature importance")
    fig.tight_layout()
    fig.savefig(OUT / "feature_importance.png", dpi=130)
    plt.close(fig)

    ape = np.abs(y_pred - y_true) / y_true * 100
    fig, ax = plt.subplots(figsize=(8, 4.5))
    ax.hist(np.clip(ape, 0, 50), bins=50, color="#14b8a6")
    ax.set(xlabel="Absolute % error (capped at 50%)", ylabel="Trips", title="Test set error distribution")
    fig.tight_layout()
    fig.savefig(OUT / "error_distribution.png", dpi=130)
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--trials", type=int, default=16, help="random search trials (default 16)")
    ap.add_argument("--final-lr", type=float, default=0.05, help="learning rate of the final model")
    args = ap.parse_args()
    t0 = time.time()
    OUT.mkdir(exist_ok=True)

    df = load_data()
    train_df, test_df = split(df)
    print(f"Rows: {len(df):,}  ->  train {len(train_df):,} (80%)  /  test {len(test_df):,} (20%)")

    X_train = build_features(train_df)
    levels = category_levels(X_train)
    X_test = build_features(test_df, levels)
    y_train, y_test = train_df[TARGET].to_numpy(float), test_df[TARGET].to_numpy(float)
    y_train_log = np.log1p(y_train)

    print(f"\n[1/3] Tuning: {args.trials} trials x 5-fold CV on the training set")
    best_params, history = tune(X_train, y_train_log, args.trials)

    print(f"\n[2/3] Final model (learning rate {args.final_lr})")
    final_params = {**best_params, "learning_rate": args.final_lr}
    folds = list(KFold(n_splits=5, shuffle=True, random_state=SEED).split(X_train))
    dtrain = lgb.Dataset(X_train, y_train_log, categorical_feature=CATEGORICAL, free_raw_data=False)
    cv_rmse, rounds, cvb = cv_score(final_params, dtrain, folds, patience=100, return_boosters=True)

    # Out-of-fold predictions: each training trip predicted by the fold model that never saw it.
    # Their errors give an honest P10-P90 range (split-conformal style).
    oof = np.empty(len(X_train))
    for booster, (_, val_idx) in zip(cvb.boosters, folds):
        oof[val_idx] = booster.predict(X_train.iloc[val_idx], num_iteration=cvb.best_iteration)
    resid = y_train_log - oof
    q_low, q_high = (float(q) for q in np.quantile(resid, [0.10, 0.90]))

    # Train on all of the 80% (CV used 4/5 of it), so allow a few more rounds
    rounds = int(rounds * 1.1)
    print(f"  cv rmse(log) {cv_rmse:.5f}, {rounds} rounds; range factors x{np.exp(q_low):.3f} .. x{np.exp(q_high):.3f}")
    point = lgb.train(final_params, dtrain, num_boost_round=rounds)

    print("\n[3/3] Evaluating on the untouched 20% test set")
    pred_log = point.predict(X_test)
    pred = np.expm1(pred_log)
    low = np.minimum(np.expm1(pred_log + q_low), pred)
    high = np.maximum(np.expm1(pred_log + q_high), pred)

    test_metrics = metrics(y_test, pred)
    test_metrics["range_coverage_pct"] = float(((y_test >= low) & (y_test <= high)).mean() * 100)
    train_metrics = metrics(y_train, np.expm1(point.predict(X_train)))
    baseline = metrics(y_test, np.full_like(y_test, np.median(y_train)))

    by_vehicle = {}
    for vt, idx in test_df.reset_index(drop=True).groupby("vehicle_type").groups.items():
        m = metrics(y_test[idx], pred[idx])
        by_vehicle[vt] = {"n": len(idx), "mape_pct": round(m["mape_pct"], 2), "mae_lkr": round(m["mae_lkr"])}

    for old in ("model_p10.txt", "model_p90.txt"):  # from the earlier quantile-model version
        (OUT / old).unlink(missing_ok=True)
    point.save_model(str(OUT / "model_point.txt"))
    meta = {
        "features": FEATURES,
        "categorical": CATEGORICAL,
        "category_levels": levels,
        "target": TARGET,
        "target_transform": "log1p",
        "split": {"train": len(train_df), "test": len(test_df), "test_size": 0.2, "seed": SEED},
        "params": {k: (v.item() if hasattr(v, "item") else v) for k, v in final_params.items()},
        "rounds": rounds,
        "range_log_residual_quantiles": {"p10": q_low, "p90": q_high},
        "cv_rmse_log": cv_rmse,
        "test_metrics": test_metrics,
        "train_metrics": train_metrics,
        "baseline_median_metrics": baseline,
        "test_by_vehicle_type": by_vehicle,
        "tuning_history": history,
    }
    (OUT / "model_meta.json").write_text(json.dumps(meta, indent=2, default=float), encoding="utf-8")

    # Single-file bundle for loading directly in applications (no separate meta file needed)
    bundle = {
        "model": point,
        "category_levels": levels,
        "range_log_residual_quantiles": meta["range_log_residual_quantiles"],
        "features": FEATURES,
    }
    with open(OUT / "budget_model.pkl", "wb") as f:
        pickle.dump(bundle, f)

    # A few test trips side by side, for a quick sanity check
    sample = test_df.reset_index(drop=True).assign(predicted_lkr=pred.round(-1), low_lkr=low.round(-1), high_lkr=high.round(-1))
    sample[[ID_COL, "vehicle_type", "ownership_type", "distance_km", "trip_days", TARGET, "predicted_lkr", "low_lkr", "high_lkr"]] \
        .to_csv(OUT / "test_predictions.csv", index=False)
    save_plots(y_test, pred, low, high, point)

    m = test_metrics
    print(f"""
================ Test set results (20%, {len(test_df):,} trips) ================
  R²                      {m['r2']:.4f}
  Mean absolute error     LKR {m['mae_lkr']:,.0f}
  RMSE                    LKR {m['rmse_lkr']:,.0f}
  Mean % error (MAPE)     {m['mape_pct']:.2f}%
  Median % error          {m['median_ape_pct']:.2f}%
  Within ±5% / ±10% / ±20% {m['within_5pct']:.1f}% / {m['within_10pct']:.1f}% / {m['within_20pct']:.1f}% of trips
  P10–P90 range covers    {m['range_coverage_pct']:.1f}% of actual costs (target ≈ 80%)
  Train MAPE              {train_metrics['mape_pct']:.2f}%   (gap to test shows over-fitting)
  Baseline (median) MAPE  {baseline['mape_pct']:.1f}%
==========================================================================
By vehicle type: {json.dumps(by_vehicle)}
Saved to {OUT} (incl. budget_model.pkl)  ({time.time() - t0:.0f}s)""")


if __name__ == "__main__":
    main()
