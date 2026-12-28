#!/usr/bin/env bash
# Puts a database backup and the photo folder into the new server. Refuses to touch a database that already has members.
#   ./move-in.sh backup.sql.gz /path/to/uploads
set -euo pipefail
cd "$(dirname "$0")"; dump=${1:?Give the database backup (.sql or .sql.gz)}; photos=${2:?Give the photo folder}
[ -f "$dump" ] && [ -d "$photos" ] || { echo "The backup or the photo folder was not found."; exit 1; }
docker compose up -d --wait db
sql() { docker compose exec -T db sh -c 'exec mariadb -N -uhk -p"$MARIADB_PASSWORD" hk'; }
if [ "$(echo "select count(*) from information_schema.tables where table_schema='hk' and table_name='User'" | sql)" = 1 ] && [ "$(echo 'select count(*) from User' | sql)" != 0 ]; then echo "This database already has members, so nothing was changed."; exit 1; fi
case "$dump" in *.gz) gunzip -c "$dump";; *) cat "$dump";; esac | sql
docker compose build; docker compose run --rm -T --no-deps -u root -v "$(realpath "$photos"):/from:ro" --entrypoint sh migrate -c 'cp -rn /from/. /data/uploads/ && chown -R node:node /data/uploads'
docker compose up -d; echo "Moved in. Members: $(echo 'select count(*) from User' | sql). Listings: $(echo 'select count(*) from Listing' | sql). Compare these with the old server."
