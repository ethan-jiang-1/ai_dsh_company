#!/usr/bin/env bash
# S4-local seat launcher: runs one-shot Node 24 bootstrap, strips stray COMPANY_*_TOKEN vars,
# removes the non-secret launch file, and exec-replaces this shell with the compiled DSH server.
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
NODE_BIN="${DSH_NODE_BIN:-node}"
LAUNCH_FILE="$(mktemp "${TMPDIR:-/tmp}/dsh-node-launch.XXXXXX")"
cleanup() {
  rm -f "$LAUNCH_FILE"
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 143' TERM

"$NODE_BIN" "$ROOT/tools/deploy/node-entry.ts" --bootstrap-only --launch-file "$LAUNCH_FILE"

LAUNCH_DSH_HOME=""
LAUNCH_WORKSPACE=""
LAUNCH_ARGS=()
while IFS= read -r line; do
  case "$line" in
    DSH_HOME=*)
      LAUNCH_DSH_HOME="${line#DSH_HOME=}"
      ;;
    DSH_COMPANY_HOME=*)
      LAUNCH_WORKSPACE="${line#DSH_COMPANY_HOME=}"
      ;;
    ARG=*)
      LAUNCH_ARGS+=("${line#ARG=}")
      ;;
    *)
      echo "s4-launch: unexpected line in launch file" >&2
      exit 1
      ;;
  esac
done < "$LAUNCH_FILE"

rm -f "$LAUNCH_FILE"
trap - EXIT INT TERM

if [[ -z "$LAUNCH_DSH_HOME" || -z "$LAUNCH_WORKSPACE" || "${#LAUNCH_ARGS[@]}" -eq 0 ]]; then
  echo "s4-launch: incomplete launch file produced by node-entry.ts" >&2
  exit 1
fi

for var_name in $(compgen -v COMPANY_ || true); do
  case "$var_name" in
    COMPANY_*_TOKEN) unset "$var_name" ;;
  esac
done

export COMPANY_NODE_TOKEN="${DSH_NODE_TOKEN:?s4-launch: missing DSH_NODE_TOKEN}"
export COMPANY_HUB_TOKEN="${DSH_NODE_HUB_TOKEN:?s4-launch: missing DSH_NODE_HUB_TOKEN}"
export DSH_HOME="$LAUNCH_DSH_HOME"
export DSH_COMPANY_HOME="$LAUNCH_WORKSPACE"
export DSH_COMPANY_BROWSER="off"
export HOME="$LAUNCH_DSH_HOME"

cd "$ROOT"
exec "$NODE_BIN" "${LAUNCH_ARGS[@]}"
