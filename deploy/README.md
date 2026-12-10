# Deploy notes (hostlab, https://city.rustapi.cloud)

| Port | Bind | What |
|------|------|------|
| 8797 | 127.0.0.1 | citymorphics-api (nginx proxies `/api/` and `/healthz` here) |

- Static app: `/var/www/city.rustapi.cloud` (the `dist/` of `npm run build`).
- API: `/opt/citymorphics`, `docker compose -f deploy/docker-compose.yml`. Data (SQLite + gzipped projects) in `deploy/data/`, secrets in `deploy/.env` (never committed).
- nginx: `deploy/nginx-city.rustapi.cloud.conf`, uses the `*.rustapi.cloud` wildcard certificate. Its data-source proxies mirror `vite.config.js`: change both together.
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
