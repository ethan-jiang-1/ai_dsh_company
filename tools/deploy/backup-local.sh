#!/usr/bin/env bash
# S4-local offline backup: stop the seven containers, archive all 13 named volumes, restart.
# Usage: bash tools/deploy/backup-local.sh
# Env: S4_ENV_FILE (default runtime/deploy/s4-local.env), S4_BACKUP_DIR (default runtime/deploy/backups)
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="${S4_ENV_FILE:-$ROOT/runtime/deploy/s4-local.env}"
OUT_DIR="${S4_BACKUP_DIR:-$ROOT/runtime/deploy/backups}"
COMPOSE="$ROOT/tools/deploy/compose.yaml"
COMPOSE_ARGS=(-f "$COMPOSE")
if [[ "${S4_CLOUD:-0}" == "1" || "${S4_COMPOSE_TLS:-0}" == "1" ]]; then
  COMPOSE_ARGS+=(-f "$ROOT/tools/deploy/cloud/compose.tls.yaml")
fi
if [[ -n "${S4_COMPOSE_FILES:-}" ]]; then
  IFS=":" read -r -a EXTRA_COMPOSE <<< "$S4_COMPOSE_FILES"
  for f in "${EXTRA_COMPOSE[@]}"; do
    [[ -n "$f" ]] && COMPOSE_ARGS+=(-f "$f")
  done
fi
IMAGE="dsh-company-s4:local"
VOLUMES=(
  company-s4-hub-data
  company-s4-ceo-home company-s4-ceo-workspace
  company-s4-cfo-home company-s4-cfo-workspace
  company-s4-cmo-home company-s4-cmo-workspace
  company-s4-vp-eng-home company-s4-vp-eng-workspace
  company-s4-vp-sales-home company-s4-vp-sales-workspace
  company-s4-coo-home company-s4-coo-workspace
)

if [[ ! -f "$ENV_FILE" ]]; then
  echo "s4-backup: missing env file: $ENV_FILE (run tools/deploy/prepare-env.ts first)" >&2
  exit 1
fi
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="$OUT_DIR/s4-local-$STAMP.tgz"
ARGS=()
for volume in "${VOLUMES[@]}"; do
  ARGS+=(-v "$volume:/data/$volume:ro")
done

TMP_ARCHIVE=""
STOPPED=0
cleanup() {
  if [[ -n "$TMP_ARCHIVE" && -f "$TMP_ARCHIVE" ]]; then
    rm -f "$TMP_ARCHIVE" || true
  fi
  if [[ "$STOPPED" == "1" ]]; then
    if ! docker compose --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" start >/dev/null; then
      echo "s4-backup: failed to restart stopped stack" >&2
      exit 1
    fi
  fi
}
trap cleanup EXIT

TMP_ARCHIVE="$(mktemp "$OUT_DIR/.s4-local-$STAMP.tgz.tmp.XXXXXX")"
echo "s4-backup: stopping stack..."
STOPPED=1
docker compose --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" stop >/dev/null
echo "s4-backup: archiving 13 volumes via host stdout stream..."
# BUG-1123: exclude node-entry.ts's recreatable package symlink so restore-local.sh's symlink guard accepts real backups.
docker run --rm "${ARGS[@]}" "$IMAGE" tar czf - \
  --exclude='profiles/company/node_modules/dsh-company-pack' \
  --exclude='*/profiles/company/node_modules/dsh-company-pack' \
  -C /data . > "$TMP_ARCHIVE"
if [[ ! -s "$TMP_ARCHIVE" ]] || ! tar -tzf "$TMP_ARCHIVE" >/dev/null; then
  echo "s4-backup: generated archive is empty or invalid" >&2
  exit 1
fi
chmod 600 "$TMP_ARCHIVE"
mv -f "$TMP_ARCHIVE" "$ARCHIVE"
TMP_ARCHIVE=""
echo "s4-backup: written $ARCHIVE (0600; contains node tokens/API key inside volume .env files)"
