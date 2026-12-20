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
if [[ "$ARCHIVE" == *:* ]]; then
  echo "s4-restore: archive path must not contain ':': $ARCHIVE" >&2
  exit 2
fi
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

is_known_volume() {
  local name="$1"
  local vol
  for vol in "${VOLUMES[@]}"; do
    if [[ "$vol" == "$name" ]]; then
      return 0
    fi
  done
  return 1
}

echo "s4-restore: validating archive before stopping stack..."
if ! ENTRIES="$(tar -tzf "$ARCHIVE")"; then
  echo "s4-restore: corrupt or unreadable archive: $ARCHIVE (stack untouched)" >&2
  exit 1
fi
if [[ -z "$ENTRIES" ]]; then
  echo "s4-restore: empty archive: $ARCHIVE (stack untouched)" >&2
  exit 1
fi
SEEN_VOLUMES=" "
while IFS= read -r entry; do
  [[ -z "$entry" ]] && continue
  if [[ "$entry" == /* ]]; then
    echo "s4-restore: refusing archive entry with absolute path: $entry (stack untouched)" >&2
    exit 1
  fi
  if [[ "$entry" =~ (^|/)\.\.(/|$) ]]; then
    echo "s4-restore: refusing archive entry with path traversal: $entry (stack untouched)" >&2
    exit 1
  fi
  rel="${entry#./}"
  if [[ -z "$rel" || "$rel" == "." ]]; then
    continue
  fi
  top="${rel%%/*}"
  if ! is_known_volume "$top"; then
    echo "s4-restore: refusing archive with unexpected top-level entry: $top (stack untouched)" >&2
    exit 1
  fi
  if [[ "$SEEN_VOLUMES" != *" $top "* ]]; then
    SEEN_VOLUMES="$SEEN_VOLUMES$top "
  fi
done <<< "$ENTRIES"
MISSING_VOLUMES=()
for vol in "${VOLUMES[@]}"; do
  if [[ "$SEEN_VOLUMES" != *" $vol "* ]]; then
    MISSING_VOLUMES+=("$vol")
  fi
done
if [[ "${#MISSING_VOLUMES[@]}" -gt 0 ]]; then
  echo "s4-restore: archive missing required volume(s): ${MISSING_VOLUMES[*]} (stack untouched)" >&2
  exit 1
fi

echo "s4-restore: stopping stack..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE" stop >/dev/null
echo "s4-restore: staging archive, verifying all 13 volumes, and replacing volumes..."
if ! docker run --rm "${ARGS[@]}" -v "$ARCHIVE:/backup/restore.tgz:ro" "$IMAGE" \
  bash -euo pipefail -c '
    STAGE="$(mktemp -d)"
    trap '\''rm -rf "$STAGE"'\'' EXIT
    tar xzf /backup/restore.tgz -C "$STAGE"
    for vol in "$@"; do
      if [ ! -d "$STAGE/$vol" ] || [ -L "$STAGE/$vol" ]; then
        echo "s4-restore: staged volume missing or is a symlink: $vol" >&2
        exit 1
      fi
    done
    for vol in "$@"; do
      find "/data/$vol" -mindepth 1 -delete
      (cd "$STAGE/$vol" && tar cf - .) | (cd "/data/$vol" && tar xf -)
    done
  ' _ "${VOLUMES[@]}"; then
  echo "s4-restore: restore failed; stack remains stopped intentionally to avoid booting an empty hub.sqlite" >&2
  exit 1
fi
docker compose --env-file "$ENV_FILE" -f "$COMPOSE" up -d >/dev/null
echo "s4-restore: restored $ARCHIVE; stack restarted"
