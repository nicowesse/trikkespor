#!/bin/bash
# Dumps the database to backups/ and checks that the dump can be read. Dumps are kept for 14 days,
# and old ones are only deleted after a new one has succeeded. BACKUP_DIR overrides the folder.
#
#   tools/backup.sh           used by the nightly timer on the Pi
#   tools/backup.sh <label>   at most one dump per label; used by tools/deploy.sh
#
# To restore (REPLACES the whole database), from the repo folder:
#
#   docker compose stop web api
#   docker compose exec -T db sh -ec '
#     export PGPASSWORD=$(cat /run/secrets/db_admin_password) PGUSER=postgres
#     psql -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE IF EXISTS app WITH (FORCE)" -c "CREATE DATABASE app"
#     psql -v ON_ERROR_STOP=1 -d app -c "CREATE EXTENSION IF NOT EXISTS timescaledb" -c "SELECT timescaledb_pre_restore()"
#     pg_restore --exit-on-error -d app
#     psql -v ON_ERROR_STOP=1 -d app -c "SELECT timescaledb_post_restore()"' < backups/<file>.dump
#   docker compose up -d
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077 # the dumps hold location data

dir=${BACKUP_DIR:-backups}
label=${1:-}
mkdir -p "$dir"

if [ -n "$label" ] && compgen -G "$dir/trikkespor-*-$label.dump" >/dev/null; then
  echo "Already have a backup labelled $label"
  exit 0
fi

file="$dir/trikkespor-$(date -u +%Y%m%dT%H%M%SZ)${label:+-$label}.dump"
trap 'rm -f "$file.part"' EXIT

# TimescaleDB's own tables give a warning about circular foreign keys, which is harmless
docker compose exec -T db sh -c \
  'PGPASSWORD=$(cat /run/secrets/db_admin_password) exec pg_dump -U postgres -d app -Fc' >"$file.part"
docker compose exec -T db pg_restore -f /dev/null <"$file.part" # reads all of it

mv "$file.part" "$file"
echo "Saved $file ($(du -h "$file" | cut -f1))"

find "$dir" -name 'trikkespor-*.dump' -mtime +14 -delete
