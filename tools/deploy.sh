#!/bin/bash
# Deploys the newest commit on main, using the images CI built for it. Meant for a timer on the
# Raspberry Pi; safe to repeat. Does nothing until both images exist, so a failed check stops a deploy.
set -euo pipefail
cd "$(dirname "$0")/.."

images=ghcr.io/nicowesse/trikkespor

if [ "$(git branch --show-current)" != main ]; then
  echo "Not on main, stopping" >&2
  exit 1
fi

git fetch --quiet origin main
new=$(git rev-parse origin/main)
old=$(sed -n 's/^IMAGE_TAG=//p' .env)
if [ "$new" = "$old" ]; then exit 0; fi

for project in backend frontend; do
  if ! docker pull --quiet "$images-$project:$new"; then
    echo "No $project image for $new yet: CI is still running or has failed"
    exit 0
  fi
done

echo "Deploying $new"
# Migrations run on start. If the backup fails, nothing is deployed
docker compose up -d --wait db
tools/backup.sh "before-${new:0:12}"

git merge --quiet --ff-only "$new" # never overwrites local changes
IMAGE_TAG=$new docker compose up -d --no-build

# Stored only after a successful start, so that a failed one is tried again.
# Plain "docker compose" commands read it from here too
tmp=$(mktemp .env.XXXXXX)
{ grep -v '^IMAGE_TAG=' .env || true; echo "IMAGE_TAG=$new"; } >"$tmp"
mv "$tmp" .env

# Keep this version and the previous one
docker image ls --format '{{.Repository}}:{{.Tag}}' |
  { grep "^$images-" || true; } |
  { grep -v -e ":$new\$" -e ":${old:-local}\$" -e ':local$' || true; } |
  xargs -r docker image rm
