#!/usr/bin/env bash
# Runs on the server, sent there by GitHub Actions:  deploy.sh <release folder>
# Swaps in the new code, restarts the backend and puts the old code back if it does not start.
# Never touches the database, backend/.env or backend/uploads.
set -Eeuo pipefail

RELEASE=$(realpath "$1")
APP=${APP_DIR:-/home/ubuntu/Yathra-AI-Powered-Travel-Planner}
SERVICE=${SERVICE:-fastapi}
HEALTH=${HEALTH_URL:-http://127.0.0.1:8000/api/health}
TRIES=${HEALTH_TRIES:-45}
PREVIOUS="$HOME/yathra-deploy/previous"
PY="$APP/backend/.venv/bin/python"

trap '' HUP PIPE  # a lost SSH connection must not stop the swap halfway

# The cost model lives where BUDGET_MODEL_DIR in .env says (empty = the default folder)
MODEL=$(sed -n 's/^BUDGET_MODEL_DIR=//p' "$APP/backend/.env" | tail -n 1 | tr -d "\"'\r")
MODEL=${MODEL:-$APP/buget _predicter}
MODEL=$(cd "$APP/backend" && realpath -m "$MODEL")

NEW=("$RELEASE/backend/app" "$RELEASE/backend/requirements.txt" "$RELEASE/frontend/dist"
     "$RELEASE/model/features.py" "$RELEASE/model/artifacts")
LIVE=("$APP/backend/app" "$APP/backend/requirements.txt" "$APP/frontend/dist"
      "$MODEL/features.py" "$MODEL/artifacts")

for path in "${NEW[@]}"; do
  [ -e "$path" ] || { echo "Release is incomplete, missing: $path"; exit 1; }
done

healthy() {
  for _ in $(seq "$TRIES"); do
    curl -fsS -m 5 "$HEALTH" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

# ---- 1. Checks, while the old version keeps running
"$PY" --version
if ! cmp -s "$RELEASE/backend/requirements.txt" "$APP/backend/requirements.txt"; then
  # environments made with uv come without pip
  "$PY" -m pip --version >/dev/null 2>&1 || "$PY" -m ensurepip
  "$PY" -m pip install --disable-pip-version-check -r "$RELEASE/backend/requirements.txt"
fi
echo "Checking that the new code starts with this server's Python"
(cd "$RELEASE/backend" && DATABASE_URL=sqlite:// JWT_SECRET_KEY=check-only-not-a-real-secret-key-000 \
  UPLOAD_DIR="$RELEASE/check-uploads" BUDGET_MODEL_DIR="$RELEASE/model" \
  "$PY" -c "import app.main; from app.planner.budget import BudgetModel; BudgetModel.get()")
chmod -R a+rX "$RELEASE/frontend/dist"  # nginx reads it as another user

# ---- 2. Swap
rm -rf "$PREVIOUS"
mkdir -p "$PREVIOUS" "$MODEL" "$APP/frontend"

rollback() {
  trap - ERR
  set +e
  echo "DEPLOY FAILED: putting the previous version back"
  sudo journalctl -u "$SERVICE" -n 40 --no-pager
  for i in "${!LIVE[@]}"; do
    # only what was really moved away or put in
    if [ -e "$PREVIOUS/$i" ]; then
      rm -rf "${LIVE[$i]}"
      mv "$PREVIOUS/$i" "${LIVE[$i]}"
    fi
  done
  sudo systemctl restart "$SERVICE"
  if healthy; then echo "The previous version is running again"; else echo "The previous version does not answer either"; fi
  exit 1
}
trap rollback ERR

for i in "${!LIVE[@]}"; do
  if [ -e "${LIVE[$i]}" ]; then mv "${LIVE[$i]}" "$PREVIOUS/$i"; fi
  mv "${NEW[$i]}" "${LIVE[$i]}"
done

# ---- 3. Restart and check
sudo systemctl restart "$SERVICE"
healthy
trap - ERR
rm -rf "$RELEASE"
echo "Deployed. The version before this one is kept in $PREVIOUS"
