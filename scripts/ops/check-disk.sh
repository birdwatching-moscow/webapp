#!/bin/sh
# Disk space check for cron. Pings the BetterStack heartbeat ($1) only while every real
# filesystem is below the threshold; no ping → BetterStack alerts. A full disk stops
# PostgreSQL and both apps at once.
# Usage: check-disk.sh <heartbeat-url> [threshold-percent, default 80]
set -eu
HEARTBEAT_URL=${1:?usage: check-disk.sh <heartbeat-url> [threshold]}
THRESHOLD=${2:-80}
# Take the field ending in "%" (Use%), not a fixed column — names with spaces shift columns.
MAX=$(df -P -x tmpfs -x devtmpfs -x overlay -x squashfs | awk 'NR>1 {for (i=1;i<=NF;i++) if ($i ~ /^[0-9]+%$/) {p=$i+0; if (p>m) m=p}} END {print m+0}')
if [ "$MAX" -ge "$THRESHOLD" ]; then
  echo "$(date -Is) disk usage ${MAX}% >= ${THRESHOLD}% — not pinging heartbeat" >&2
  df -h -x tmpfs -x devtmpfs -x overlay -x squashfs >&2
  exit 1
fi
curl -fsS -m 10 "$HEARTBEAT_URL" > /dev/null
