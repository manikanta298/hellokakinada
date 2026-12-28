#!/usr/bin/env bash
# A copy of the database and the photos, dated. Keeps the last 14. For cron: 30 2 * * * /srv/hk/deploy/backup.sh /srv/backups
set -euo pipefail
cd "$(dirname "$0")"; to=${1:?Give a folder for the backups}; to=$(realpath -m "$to"); mkdir -p "$to"; chmod 700 "$to"; day=$(date +%F-%H%M)
docker compose exec -T db sh -c 'exec mariadb-dump --single-transaction --routines -uhk -p"$MARIADB_PASSWORD" hk' | gzip > "$to/hk-$day.sql.gz.part"; gzip -t "$to/hk-$day.sql.gz.part"; mv "$to/hk-$day.sql.gz.part" "$to/hk-$day.sql.gz"
docker compose run --rm -T --no-deps --entrypoint tar worker -C /data/uploads -cf - . > "$to/photos-$day.tar.part"; mv "$to/photos-$day.tar.part" "$to/photos-$day.tar"
for k in hk photos; do ls -1t "$to/$k"-* | grep -v '\.part$' | tail -n +15 | xargs -r rm --; done
