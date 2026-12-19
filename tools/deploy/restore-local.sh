#!/usr/bin/env bash
# S4-local offline restore: destructive; requires an explicit --yes.
# Usage: bash tools/deploy/restore-local.sh runtime/deploy/backups/s4-local-<stamp>.tgz --yes
# The env file must be the same one active when the backup was taken (tokens live in the archive too).
set -euo pipefail
umask 077

if [[ $# -lt 2 || "$2" != "--yes" || ! -f "$1" ]]; then
  echo "usage: bash tools/deploy/restore-local.sh <s4-local-backup.tgz> --yes" >&2
  exit 2
fi
ARCHIVE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="${S4_ENV_FILE:-$ROOT/runtime/deploy/s4-local.env}"
COMPOSE="$ROOT/tools/deploy/compose.yaml"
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
ARGS=()
for volume in "${VOLUMES[@]}"; do
  ARGS+=(-v "$volume:/data/$volume")
done

if [[ ! -f "$ENV_FILE" ]]; then
  echo "s4-restore: missing env file: $ENV_FILE" >&2
  exit 1
fi

echo "s4-restore: stopping stack..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE" stop >/dev/null
trap 'docker compose --env-file "$ENV_FILE" -f "$COMPOSE" up -d >/dev/null || true' EXIT
echo "s4-restore: clearing 13 volumes and extracting backup (destructive)..."
docker run --rm "${ARGS[@]}" -v "$ARCHIVE:/backup/restore.tgz:ro" "$IMAGE" \
  sh -c 'for dir in /data/*/; do find "$dir" -mindepth 1 -delete; done; tar xzf /backup/restore.tgz -C /data'
docker compose --env-file "$ENV_FILE" -f "$COMPOSE" up -d >/dev/null
trap - EXIT
echo "s4-restore: restored $ARCHIVE; stack restarted"
