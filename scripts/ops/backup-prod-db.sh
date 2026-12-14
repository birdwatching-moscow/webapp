#!/bin/sh
# Production DB backup for cron, every 3 hours (spec: dev/specs/prod-db-backups/spec.md).
# pg_dump | gzip | age → ~/backups, upload to Selectel S3 (every run) and Yandex Object
# Storage (once per UTC month), then ping the BetterStack heartbeat ($1). Any failure:
# message on stderr, exit 1, no ping, the local file is kept for a manual upload.
# Usage: backup-prod-db.sh <heartbeat-url>
set -eu

if [ $# -lt 1 ] || [ -z "$1" ]; then
  echo "usage: backup-prod-db.sh <heartbeat-url>" >&2
  exit 2
fi
HEARTBEAT_URL=$1

# Overridable for tests.
ENV_FILE=${ENV_FILE:-/home/deploy/prod/birdwatching_moscow/.env.production}
BACKUP_DIR=${BACKUP_DIR:-/home/deploy/backups}
AGE_BIN=${AGE_BIN:-/home/deploy/bin/age}
RCLONE_BIN=${RCLONE_BIN:-/home/deploy/bin/rclone}

LOCAL_KEEP_MINUTES=2880      # 2 days of encrypted dumps on the VPS
PARTIAL_KEEP_MINUTES=1440    # leftovers of an interrupted run
LEGACY_KEEP_MINUTES=20160    # old unencrypted prod-YYYY-MM-DD.sql.gz, 14 days
RANDOM_NAME_LENGTH=12
MARKER="$BACKUP_DIR/.yandex-last-month"

fail() {
  echo "backup failed: $*" >&2
  exit 1
}

[ -r "$ENV_FILE" ] || fail "env file not readable: $ENV_FILE"

# Value of the last NAME= line: text after the first '=', quotes and CR removed.
# The file is read with grep, never sourced, so nothing in it is executed.
env_get() {
  { grep "^$1=" "$ENV_FILE" || true; } | tail -n 1 | cut -d= -f2- | tr -d '"\r'
}

for name in DATABASE_URL BACKUP_AGE_RECIPIENT \
  SELECTEL_BACKUP_ENDPOINT SELECTEL_BACKUP_REGION SELECTEL_BACKUP_BUCKET \
  SELECTEL_BACKUP_ACCESS_KEY_ID SELECTEL_BACKUP_SECRET_ACCESS_KEY \
  YANDEX_BACKUP_ENDPOINT YANDEX_BACKUP_REGION YANDEX_BACKUP_BUCKET \
  YANDEX_BACKUP_ACCESS_KEY_ID YANDEX_BACKUP_SECRET_ACCESS_KEY; do
  [ -n "$(env_get "$name")" ] || fail "$name is missing or empty in $ENV_FILE"
done

# pg_dump rejects Prisma-only URL params such as ?schema=public.
DB_URL=$(env_get DATABASE_URL | sed 's/?.*//')
RECIPIENT=$(env_get BACKUP_AGE_RECIPIENT)
case "$RECIPIENT" in
  age1*) ;;
  *) fail "BACKUP_AGE_RECIPIENT must be an age public key (age1...)" ;;
esac
[ -x "$AGE_BIN" ] || fail "age not found or not executable: $AGE_BIN"
[ -x "$RCLONE_BIN" ] || fail "rclone not found or not executable: $RCLONE_BIN"

mkdir -p "$BACKUP_DIR" || fail "cannot create $BACKUP_DIR"

# Clean up first, so a full disk can recover on the next run.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'prod-*.sql.gz.age' -mmin +"$LOCAL_KEEP_MINUTES" -delete
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'prod-*.partial' -mmin +"$PARTIAL_KEEP_MINUTES" -delete
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'prod-*.sql.gz' -mmin +"$LEGACY_KEEP_MINUTES" -delete

# Upload-only keys cannot list the bucket: the random part keeps names unguessable.
RANDOM_PART=$(LC_ALL=C tr -dc 'a-z0-9' < /dev/urandom | head -c "$RANDOM_NAME_LENGTH")
[ "${#RANDOM_PART}" -eq "$RANDOM_NAME_LENGTH" ] || fail "could not generate a random file name"
NAME="prod-$(date -u +%Y-%m-%dT%H-%M)-$RANDOM_PART.sql.gz.age"
FILE="$BACKUP_DIR/$NAME"
PARTIAL="$FILE.partial"
STAGE_ERRORS="$FILE.errors"

# dash has no pipefail: each stage records its own failure. Write to .partial first so
# the final name never holds an incomplete dump.
rm -f "$STAGE_ERRORS"
{ pg_dump "$DB_URL" || echo pg_dump >> "$STAGE_ERRORS"; } |
  { gzip || echo gzip >> "$STAGE_ERRORS"; } |
  { "$AGE_BIN" -r "$RECIPIENT" || echo age >> "$STAGE_ERRORS"; } > "$PARTIAL" ||
  echo write >> "$STAGE_ERRORS"
if [ -s "$STAGE_ERRORS" ]; then
  stages=$(tr '\n' ' ' < "$STAGE_ERRORS")
  rm -f "$PARTIAL" "$STAGE_ERRORS"
  fail "dump failed in: $stages"
fi
rm -f "$STAGE_ERRORS"
if [ ! -s "$PARTIAL" ]; then
  rm -f "$PARTIAL"
  fail "dump is empty"
fi
mv "$PARTIAL" "$FILE"

# Uploads $FILE to <remote>:<bucket>/<name>. The rclone remote is defined only by
# exported RCLONE_CONFIG_<REMOTE>_* variables inside a subshell, so keys never appear
# in any process's arguments. The flags skip the bucket/object checks that upload-only
# keys are not allowed to make.
upload() {
  remote=$1
  provider=$2
  prefix=$3
  bucket=$(env_get "${prefix}_BACKUP_BUCKET")
  (
    export "RCLONE_CONFIG_${remote}_TYPE=s3"
    export "RCLONE_CONFIG_${remote}_PROVIDER=$provider"
    export "RCLONE_CONFIG_${remote}_ENDPOINT=$(env_get "${prefix}_BACKUP_ENDPOINT")"
    export "RCLONE_CONFIG_${remote}_REGION=$(env_get "${prefix}_BACKUP_REGION")"
    export "RCLONE_CONFIG_${remote}_ACCESS_KEY_ID=$(env_get "${prefix}_BACKUP_ACCESS_KEY_ID")"
    export "RCLONE_CONFIG_${remote}_SECRET_ACCESS_KEY=$(env_get "${prefix}_BACKUP_SECRET_ACCESS_KEY")"
    "$RCLONE_BIN" copyto "$FILE" "$remote:$bucket/$NAME" \
      --s3-no-check-bucket --s3-no-head --no-check-dest
  )
}

FAILED=0
UPLOADED=""

if upload SELECTEL Selectel SELECTEL; then
  UPLOADED=selectel
else
  echo "backup failed: selectel upload failed (local file kept: $FILE)" >&2
  FAILED=1
fi

# Monthly copy: due until a Yandex upload has succeeded in the current UTC month, so a
# failed or missed run on the 1st is retried by the next run.
MONTH=$(date -u +%Y-%m)
LAST_MONTH=$(head -n 1 "$MARKER" 2> /dev/null | tr -d '\r ' || true)
if [ "$LAST_MONTH" != "$MONTH" ]; then
  if upload YANDEX Other YANDEX; then
    printf '%s\n' "$MONTH" > "$MARKER.tmp" && mv "$MARKER.tmp" "$MARKER"
    UPLOADED="${UPLOADED:+$UPLOADED, }yandex"
  else
    echo "backup failed: yandex upload failed (local file kept: $FILE)" >&2
    FAILED=1
  fi
fi

[ "$FAILED" -eq 0 ] || exit 1

echo "$(date -u -Is) backup ok: $FILE ($(du -h "$FILE" | cut -f1)) uploaded: $UPLOADED"
curl -fsS -m 10 "$HEARTBEAT_URL" > /dev/null || fail "heartbeat ping failed"
