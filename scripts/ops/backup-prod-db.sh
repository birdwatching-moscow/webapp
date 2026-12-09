#!/bin/sh
# Daily production DB backup for cron. Pings the BetterStack heartbeat ($1) only after a
# successful dump; keeps RETAIN_DAYS of gzipped dumps in ~/backups.
# Usage: backup-prod-db.sh <heartbeat-url>
set -eu
HEARTBEAT_URL=${1:?usage: backup-prod-db.sh <heartbeat-url>}
ENV_FILE=/home/deploy/prod/birdwatching_moscow/.env.production
BACKUP_DIR=/home/deploy/backups
RETAIN_DAYS=14

# Strip quotes and query params (e.g. ?schema=public) — pg_dump rejects Prisma-only URL params.
URL=$(grep '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' | sed 's/?.*//')
[ -n "$URL" ] || { echo "DATABASE_URL not found in $ENV_FILE" >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/prod-$(date +%F).sql.gz"
TMP="$FILE.partial"
# Write to a temp file first so a failed dump never replaces a good one.
pg_dump "$URL" | gzip > "$TMP"
# set -e does not see pg_dump failing inside a pipe in plain sh, so check the gzip is non-trivial.
[ "$(gzip -dc "$TMP" | head -c 100 | wc -c)" -gt 0 ] || { echo "empty dump" >&2; rm -f "$TMP"; exit 1; }
mv "$TMP" "$FILE"
find "$BACKUP_DIR" -name 'prod-*.sql.gz' -mtime +"$RETAIN_DAYS" -delete
curl -fsS -m 10 "$HEARTBEAT_URL" > /dev/null
echo "$(date -Is) backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
