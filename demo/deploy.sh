#!/usr/bin/env bash
# Runs on the VM: switches the demo to an image GitHub built. Nothing is built here, because a build
# starves the other sites on the machine.
#
#   incoming/deploy.sh <commit-sha> sha256:<digest>
#
# CI's deploy job copies this script, the compose files and the checks into ~/rabbit-ears-demo/incoming.
# The folder above holds the ones that last worked, and its .env the settings and the image that last
# worked. Both change only after the new container passes its checks, so going back, even after a
# deploy that was cut off half way, means starting what that folder describes.
set -euo pipefail
[[ "${1:-}" =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected a full commit SHA' >&2; exit 1; }
[[ "${2:-}" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo 'Expected the digest as sha256:<64 hex>' >&2; exit 1; }
# Docker goes by the digest, which is the image CI tested. The tag only says which commit it is.
NEW="ghcr.io/natezimm/rabbit-ears:$1@$2"
FILES=(compose.yaml compose.media.yaml deploy.sh storage.py verify-demo-release.py)
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec 9>.deploy.lock
flock -w 600 9

# Output goes through a file, so a dropped SSH connection cannot stop the script before it rolls back.
exec 3>&1 >deploy.log 2>&1
trap 'cat deploy.log >&3 || true' EXIT

# Reads a setting as Compose does: no quotes, no trailing comment.
setting() { sed -n "s/^$1=//p" .env | tail -1 | sed -E "s/(^|[[:space:]]+)#.*$//; s/[[:space:]]+$//" | tr -d "\"'"; }

# Without this line the demo would quietly swap the real videos for the generated clips.
if ! grep -qs '^RABBIT_EARS_DEMO_MEDIA=' .env; then
  echo "Set RABBIT_EARS_DEMO_MEDIA in $PWD/.env first (empty for the generated clips); see demo/README.md."
  exit 1
fi
if [ "$(setting RABBIT_EARS_DEPLOYS)" = off ]; then
  echo "::warning::Deploys are paused by RABBIT_EARS_DEPLOYS=off in .env; nothing changed."
  exit 0
fi
MEDIA="$(setting RABBIT_EARS_DEMO_MEDIA)"
PORT="$(setting RABBIT_EARS_DEMO_PORT)"
URL="http://127.0.0.1:${PORT:-8620}"
# Before the first deploy there is no image from GitHub; `rabbit-ears` is the one last built on the VM.
PREVIOUS="$(setting RABBIT_EARS_IMAGE)"
PREVIOUS="${PREVIOUS:-rabbit-ears}"

# compose <folder> <image> <arguments>
compose() {
  local files=(-f "$1/compose.yaml")
  [ -z "$MEDIA" ] || files+=(-f "$1/compose.media.yaml")
  RABBIT_EARS_IMAGE="$2" docker compose --project-directory . "${files[@]}" "${@:3}"
}
healthy() {
  for _ in $(seq 30); do
    curl -fs --max-time 5 "$URL/health" >/dev/null && return 0
    sleep 2
  done
  return 1
}
verified() {
  local checks=(--base-url "$URL")
  [ -z "$MEDIA" ] || checks+=(--media-root "$MEDIA")
  python3 incoming/verify-demo-release.py "${checks[@]}"
}

docker pull -q "$NEW"
if compose incoming "$NEW" up -d --no-build && healthy && verified; then
  for file in "${FILES[@]}"; do cp "incoming/$file" "$file"; done
  # The empty `a` makes sure the file ends in a newline before the append.
  sed -i -e '/^RABBIT_EARS_IMAGE=/d' -e "\$a\\" .env
  echo "RABBIT_EARS_IMAGE=$NEW" >> .env
  echo "The demo runs $NEW."
  python3 storage.py cleanup || echo '::warning::Storage cleanup failed; the deploy itself is fine.'
  exit 0
fi

echo "::error::$NEW did not pass its checks."
compose incoming "$NEW" logs --tail 80 rabbit-ears || true
LAST=.
[ -f compose.yaml ] || LAST=incoming   # the first deploy
if compose "$LAST" "$PREVIOUS" up -d --no-build && healthy; then
  echo "::error::Rolled back to $PREVIOUS, which is healthy."
else
  echo "::error::Going back to $PREVIOUS did not work either. The demo is down."
fi
exit 1
