#!/usr/bin/env bash
# Rebuild the public current-affairs archive ON THE VPS and swap it in.
#   cd /var/www/tnpsc-app/tnpsc-mentor && git pull --ff-only && bash scripts/ca-archive/rebuild.sh
#   bash scripts/ca-archive/rebuild.sh --if-changed   # cron: skip when the export is unchanged
# Dump → build → verify → rsync. The live tree is only touched after verify
# passes, so a failed run leaves yesterday's pages up. The output includes
# _home-strip.html, which nginx SSI-includes into the home page.
#
# Root cron runs --if-changed every 10 minutes, so pipeline pushes, approvals
# and hides reach the site on their own:
#   */10 * * * * cd /var/www/tnpsc-app/tnpsc-mentor && bash scripts/ca-archive/rebuild.sh --if-changed >> /var/log/ca-archive-rebuild.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/../.."

# One run at a time: a cron tick never overlaps a manual run (or a slow tick).
exec 9>/tmp/ca-archive-rebuild.lock
flock -n 9 || { echo "$(date -Is) another rebuild is running; skipped"; exit 0; }

LIVE=/var/www/tnpsc/current-affairs
STAMP=server/_ca/.built.md5
mkdir -p server/_ca

docker cp scripts/ca-archive/export.sql supabase-db:/tmp/ca-export.sql
docker exec supabase-db psql -U supabase_admin -d postgres -qAt -f /tmp/ca-export.sql > server/_ca/ca.ndjson.tmp
NEW=$(md5sum server/_ca/ca.ndjson.tmp | cut -d' ' -f1)
if [ "${1:-}" = "--if-changed" ] && [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$NEW" ]; then
  rm -f server/_ca/ca.ndjson.tmp
  exit 0
fi
mv server/_ca/ca.ndjson.tmp server/_ca/ca.ndjson

node scripts/ca-archive/build.mjs
node scripts/ca-archive/verify.mjs

mkdir -p "$LIVE"
rsync -a --delete ca-dist/ "$LIVE/"
chown -R root:root "$LIVE"
find "$LIVE" -type d -exec chmod 755 {} +
find "$LIVE" -type f -exec chmod 644 {} +
# Stamped only after the swap: a failed build or verify retries on the next tick.
echo "$NEW" > "$STAMP"
echo "$(date -Is) current-affairs archive live: $(find "$LIVE" -name index.html | wc -l) pages"
