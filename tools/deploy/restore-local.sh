#!/usr/bin/env bash
# S4-local offline restore: destructive; requires an explicit --yes.
# Usage: bash tools/deploy/restore-local.sh runtime/deploy/backups/s4-local-<stamp>.tgz --yes
# Env: S4_ENV_FILE (default runtime/deploy/s4-local.env), S4_VOLUME_PREFIX (default company-s4),
#      S4_COMPOSE_PROJECT (optional compose -p name), S4_COMPOSE_FILES (optional :-joined overrides).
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
VOLUME_PREFIX="${S4_VOLUME_PREFIX:-company-s4}"
if [[ ! "$VOLUME_PREFIX" =~ ^[a-z0-9][a-z0-9-]{0,62}$ ]]; then
  echo "s4-restore: invalid S4_VOLUME_PREFIX: $VOLUME_PREFIX" >&2
  exit 2
fi
COMPOSE_ARGS=()
EFFECTIVE_PROJECT="${S4_COMPOSE_PROJECT:-company-s4-local}"
if [[ -n "${S4_COMPOSE_PROJECT:-}" ]]; then
  if [[ ! "$S4_COMPOSE_PROJECT" =~ ^[a-z0-9][a-z0-9_-]{0,62}$ ]]; then
    echo "s4-restore: invalid S4_COMPOSE_PROJECT: $S4_COMPOSE_PROJECT" >&2
    exit 2
  fi
  COMPOSE_ARGS+=(-p "$S4_COMPOSE_PROJECT")
fi
if [[ "$EFFECTIVE_PROJECT" == "company-s4-local" && "$VOLUME_PREFIX" != "company-s4" ]]; then
  echo "s4-restore: S4_VOLUME_PREFIX=$VOLUME_PREFIX requires matching S4_COMPOSE_PROJECT (got $EFFECTIVE_PROJECT)" >&2
  exit 2
fi
if [[ "$EFFECTIVE_PROJECT" != "company-s4-local" && "$VOLUME_PREFIX" != "$EFFECTIVE_PROJECT" ]]; then
  echo "s4-restore: S4_COMPOSE_PROJECT=$EFFECTIVE_PROJECT requires matching S4_VOLUME_PREFIX=$EFFECTIVE_PROJECT (got $VOLUME_PREFIX)" >&2
  exit 2
fi
COMPOSE_ARGS+=(-f "$COMPOSE")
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
  "${VOLUME_PREFIX}-hub-data"
  "${VOLUME_PREFIX}-ceo-home" "${VOLUME_PREFIX}-ceo-workspace"
  "${VOLUME_PREFIX}-cfo-home" "${VOLUME_PREFIX}-cfo-workspace"
  "${VOLUME_PREFIX}-cmo-home" "${VOLUME_PREFIX}-cmo-workspace"
  "${VOLUME_PREFIX}-vp-eng-home" "${VOLUME_PREFIX}-vp-eng-workspace"
  "${VOLUME_PREFIX}-vp-sales-home" "${VOLUME_PREFIX}-vp-sales-workspace"
  "${VOLUME_PREFIX}-coo-home" "${VOLUME_PREFIX}-coo-workspace"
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
# BUG-847: verbose listing carries entry type; reject links/devices/FIFOs before extraction.
if ! DETAILS="$(tar -tvzf "$ARCHIVE")"; then
  echo "s4-restore: corrupt or unreadable archive details: $ARCHIVE (stack untouched)" >&2
  exit 1
fi
while IFS= read -r detail; do
  [[ -z "$detail" ]] && continue
  case "${detail:0:1}" in
    -|d) ;;
    l) echo "s4-restore: refusing archive entry with symlink: $detail (stack untouched)" >&2; exit 1 ;;
    h) echo "s4-restore: refusing archive entry with hardlink: $detail (stack untouched)" >&2; exit 1 ;;
    *) echo "s4-restore: refusing archive entry with unsupported special type (${detail:0:1}): $detail (stack untouched)" >&2; exit 1 ;;
  esac
done <<< "$DETAILS"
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
docker compose --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" stop >/dev/null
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
      if [ -n "$(find "$STAGE/$vol" -mindepth 1 ! -type f ! -type d -print -quit)" ]; then
        echo "s4-restore: staged volume contains unsupported special entry: $vol" >&2
        exit 1
      fi
    done
    BACKUP_SUFFIX=".s4-restore-backup-$$"
    RESTORING=0
    rollback() {
      trap - ERR
      set +e
      local failed_vols=""
      for vol in "$@"; do
        backup="/data/$vol/$BACKUP_SUFFIX"
        [ -d "$backup" ] || continue
        if [ "$RESTORING" -eq 1 ]; then
          find "/data/$vol" -mindepth 1 -maxdepth 1 ! -name "$BACKUP_SUFFIX" -exec sh -c '\''rc=0; for p do rm -rf "$p" || rc=1; done; exit "$rc"'\'' _ {} + || failed_vols="$failed_vols $vol"
        fi
        find "$backup" -mindepth 1 -maxdepth 1 -exec sh -c '\''rc=0; for p do mv "$p" "$0/" || rc=1; done; exit "$rc"'\'' "/data/$vol" {} + || failed_vols="$failed_vols $vol"
        rmdir "$backup" 2>/dev/null || true
      done
      if [ -n "$failed_vols" ]; then
        echo "s4-restore: rollback encountered errors on:$failed_vols" >&2
      fi
    }
    # BUG-1125: register ERR trap BEFORE moving any live volume; keep RESTORING=0 until tar xf so un-moved live files are never wiped.
    trap '\''rollback "$@"; exit 1'\'' ERR
    for vol in "$@"; do
      backup="/data/$vol/$BACKUP_SUFFIX"
      rm -rf "$backup"
      mkdir "$backup"
      find "/data/$vol" -mindepth 1 -maxdepth 1 ! -name "$BACKUP_SUFFIX" -exec sh -c '\''rc=0; for p do mv "$p" "$0/" || rc=1; done; exit "$rc"'\'' "$backup" {} +
    done
    RESTORING=1
    for vol in "$@"; do
      (cd "$STAGE/$vol" && tar cf - .) | (cd "/data/$vol" && tar xf -)
    done
    trap - ERR
    for vol in "$@"; do
      rm -rf "/data/$vol/$BACKUP_SUFFIX"
    done
  ' _ "${VOLUMES[@]}"; then
  echo "s4-restore: restore failed; stack remains stopped intentionally to avoid booting an empty hub.sqlite" >&2
  exit 1
fi
docker compose --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" up -d >/dev/null
echo "s4-restore: restored $ARCHIVE; stack restarted"
