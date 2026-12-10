# Deploy notes (hostlab, https://city.rustapi.cloud)

| Port | Bind | What |
|------|------|------|
| 8797 | 127.0.0.1 | citymorphics-api (nginx proxies `/api/` and `/healthz` here) |

- Static app: `/var/www/city.rustapi.cloud` (the `dist/` of `npm run build`).
- API: `/opt/citymorphics`, `docker compose -f deploy/docker-compose.yml`. Data (SQLite + gzipped projects) in `deploy/data/`, secrets in `deploy/.env` (never committed).
- nginx: `deploy/nginx-city.rustapi.cloud.conf`, uses the `*.rustapi.cloud` wildcard certificate. Its data-source proxies mirror `vite.config.js`: change both together.
- nginx cache: the Microsoft building downloads (`/microsoft-data*`, dated and immutable, kept 30 days) and `/neighborhood-data/` (1 day) are cached in `/var/cache/nginx/city`, at most 1 GB. Create it once before `nginx -t`: `install -d -o www-data -m 750 /var/cache/nginx/city` (hostlab had no `/var/cache/nginx`). Responses carry `X-Cache-Status: MISS|HIT|...`. Purge: `find /var/cache/nginx/city -type f -delete` (no restart needed: nginx treats a missing cache file as a miss). Overpass, WorldPop and OpenAQ (POST, per-query or task polling) are not cached.
- DNS: `city.rustapi.cloud` already resolves to hostlab (31.210.42.139).

## First deploy

On the workstation (from the repo root):

```sh
git -c core.autocrlf=false archive --format=tar.gz HEAD -o citymorphics.tgz
npm ci && npm run build && tar -czf city-dist.tgz -C dist .
scp citymorphics.tgz city-dist.tgz hostlab:/tmp/
```

On hostlab:

```sh
mkdir -p /opt/citymorphics && tar -xzf /tmp/citymorphics.tgz -C /opt/citymorphics
cd /opt/citymorphics
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
install -d -o 65532 -g 65532 -m 750 deploy/data      # distroless nonroot user
docker compose -f deploy/docker-compose.yml up -d --build
mkdir -p /var/www/city.rustapi.cloud && tar -xzf /tmp/city-dist.tgz -C /var/www/city.rustapi.cloud
ln -s /opt/citymorphics/deploy/nginx-city.rustapi.cloud.conf /etc/nginx/sites-enabled/city.rustapi.cloud.conf
nginx -t && systemctl reload nginx
```

## Update

Repeat the archive/scp steps, then on hostlab:

```sh
tar -xzf /tmp/citymorphics.tgz -C /opt/citymorphics          # .env and data/ are not in the archive
cd /opt/citymorphics && docker compose -f deploy/docker-compose.yml up -d --build
rm -rf /var/www/city.rustapi.cloud.new && mkdir /var/www/city.rustapi.cloud.new && tar -xzf /tmp/city-dist.tgz -C /var/www/city.rustapi.cloud.new
mv /var/www/city.rustapi.cloud /var/www/city.rustapi.cloud.old && mv /var/www/city.rustapi.cloud.new /var/www/city.rustapi.cloud && rm -rf /var/www/city.rustapi.cloud.old
nginx -t && systemctl reload nginx   # only if the nginx file changed
```

## Verify

```sh
curl -fsS https://city.rustapi.cloud/healthz            # {"ok":true,"storageBytes":...}
curl -fsS -o /dev/null -w '%{http_code}\n' https://city.rustapi.cloud/p/anything   # 200 (SPA)
curl -fsS 'https://city.rustapi.cloud/open-meteo-air?latitude=39.92&longitude=32.85&current=pm10' | head -c 200
```

## Backup

`deploy/backup.sh` writes `/var/backups/citymorphics/city-YYYYmmdd-HHMMSS.tar.gz` (a `VACUUM INTO` copy of the database plus `projects/`) and keeps 7 days. The privacy note in the app promises that deleted accounts leave the backups within 7 days: do not raise `keep_days` without changing that text.

`/etc/cron.d/citymorphics-backup`:

```
23 3 * * * root /opt/citymorphics/deploy/backup.sh >>/var/log/citymorphics-backup.log 2>&1
```

### Off-site copy (restic)

Until `deploy/backup.env` exists the backups stay on hostlab only. To add the off-site copy:

1. Create a private bucket at any S3-compatible provider (Backblaze B2, Cloudflare R2, AWS S3) and an access key limited to that bucket.
2. On hostlab, as root:

   ```sh
   cd /opt/citymorphics
   cp deploy/backup.env.example deploy/backup.env && chmod 600 deploy/backup.env   # fill in the repository URL and the key
   (umask 077 && openssl rand -base64 32 >/root/.citymorphics-restic-password)     # keep a copy of this password outside hostlab
   deploy/backup.sh && echo ok                                                      # the first run initialises the repository
   ```

Each run then uploads the new archive with `restic backup` and runs `restic forget --keep-within 7d --prune`, so the off-site copy keeps the same 7 days. If the upload fails the script exits non-zero (see `/var/log/citymorphics-backup.log`); the local archive is kept.

Restore from off-site:

```sh
set -a && . /opt/citymorphics/deploy/backup.env && set +a
restic snapshots
restic restore latest --target /tmp/city-restore      # or a snapshot ID instead of latest
# the archive is under /tmp/city-restore/var/backups/citymorphics/; continue as below
```

Restore: stop the app, extract the archive, move `backup.db` to `deploy/data/city.db` (delete `city.db-wal`/`city.db-shm`), put `projects/` back, `chown -R 65532:65532 deploy/data`, start the app.

## Email

Off at launch: with `CITY_RESEND_KEY` empty, new accounts start verified and password-reset requests only log "not sent". To turn mail on, verify the sending domain in Resend (SPF/DKIM), set `CITY_RESEND_KEY` and `CITY_MAIL_FROM` in `.env`, and `docker compose ... up -d`. Accounts created before that stay verified.

## Disk

hostlab's root disk was 96% full (7 GB free) at launch, so `CITY_STORAGE_CAP_GB=3`: past that, saving answers 507 and the app tells the user the server is full. `/healthz` reports the bytes in use. Raise the cap only after freeing disk.

## Logs

```sh
cd /opt/citymorphics && docker compose -f deploy/docker-compose.yml logs -f app
```

nginx: `/var/log/nginx/city.rustapi.cloud.{access,error}.log`.
