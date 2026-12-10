#!/bin/sh
# Daily backup of citymorphics-api: a consistent SQLite copy (VACUUM INTO) plus the project files.
# Writes to a temp file, checks it, renames it into place, and only then prunes old backups.
set -eu
app=/opt/citymorphics
out=/var/backups/citymorphics
keep_days=7 # the privacy note promises deleted data leaves backups within 7 days
mkdir -p "$out"
ts=$(date +%Y%m%d-%H%M%S)
cd "$app"
rm -f deploy/data/backup.db
docker compose -f deploy/docker-compose.yml exec -T app /citymorphics-api -backup /data/backup.db
head -c 15 deploy/data/backup.db | grep -q "SQLite format 3" || { echo "backup.db is not a SQLite file" >&2; exit 1; }
tmp="$out/.city-$ts.tmp"
tar -czf "$tmp" -C deploy/data backup.db projects
rm -f deploy/data/backup.db
[ -s "$tmp" ] || { echo "empty archive" >&2; rm -f "$tmp"; exit 1; }
mv "$tmp" "$out/city-$ts.tar.gz"
find "$out" -name 'city-*.tar.gz' -mtime +"$keep_days" -delete
