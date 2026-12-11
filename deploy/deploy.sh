#!/usr/bin/env bash
# Ship the committed HEAD to hostlab: API image, nginx config and static app, then smoke-test.
# Usage (repo root, clean tree): deploy/deploy.sh        Rollback of the static app: deploy/deploy.sh --rollback
set -euo pipefail
HOST=${DEPLOY_HOST:-hostlab}
URL=${DEPLOY_URL:-https://city.rustapi.cloud}
WWW=/var/www/city.rustapi.cloud
cd "$(dirname "$0")/.."

if [ "${1:-}" = --rollback ]; then
  ssh "$HOST" "test -d $WWW.old && mv $WWW $WWW.bad && mv $WWW.old $WWW && rm -rf $WWW.bad && echo 'static app rolled back'"
  exit 0
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Commit or stash your changes first: the deploy ships HEAD." >&2
  exit 1
fi

npm run format:check
npm test
npm run build

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -c core.autocrlf=false archive --format=tar.gz HEAD -o "$tmp/city-src.tgz"
tar -czf "$tmp/city-dist.tgz" -C dist .
scp -q "$tmp/city-src.tgz" "$tmp/city-dist.tgz" "$HOST:/tmp/"

ssh "$HOST" WWW="$WWW" 'bash -s' <<'REMOTE'
set -euo pipefail
cd /opt/citymorphics
cp deploy/nginx-city.rustapi.cloud.conf /tmp/city-nginx.conf.prev
tar -xzf /tmp/city-src.tgz # deploy/.env and deploy/data are not in the archive
install -d -o www-data -m 750 /var/cache/nginx/city
if ! nginx -t 2>/dev/null; then
  cp /tmp/city-nginx.conf.prev deploy/nginx-city.rustapi.cloud.conf
  nginx -t || true
  echo "nginx rejected the new config: restored the previous one, nothing else changed." >&2
  exit 1
fi
docker compose -f deploy/docker-compose.yml up -d --build
rm -rf "$WWW.new" && mkdir "$WWW.new" && tar -xzf /tmp/city-dist.tgz -C "$WWW.new"
rm -rf "$WWW.old" && mv "$WWW" "$WWW.old" && mv "$WWW.new" "$WWW" # .old stays for --rollback
systemctl reload nginx
rm -f /tmp/city-src.tgz /tmp/city-dist.tgz
REMOTE

for i in $(seq 1 30); do
  curl -fsS "$URL/healthz" >/dev/null 2>&1 && break
  [ "$i" = 30 ] && { echo "API did not become healthy at $URL/healthz" >&2; exit 1; }
  sleep 1
done
curl -fsS "$URL/healthz"
echo
for path in / /p/smoke-test; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$URL$path")
  [ "$code" = 200 ] || { echo "$URL$path returned $code" >&2; exit 1; }
done
echo "Deployed $(git rev-parse --short HEAD) to $URL"
