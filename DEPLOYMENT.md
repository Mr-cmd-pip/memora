# Deploying Cardio

Cardio is a single Next.js server with its database in one SQLite file. The recommended setup runs it in Docker behind [Caddy](https://caddyserver.com), which obtains and renews HTTPS certificates automatically.

```
Internet ──HTTPS──▶ Caddy (ports 80/443, TLS, HSTS, gzip) ──▶ Cardio app (port 3000) ──▶ /data/cardio.db (volume)
```

> **Run exactly one app instance.** SQLite lives on one disk, and the rate limits are kept in the server's memory. Don't scale the app container to more than one replica or run it on a serverless platform. A small VPS (1 vCPU, 1–2 GB RAM) handles a typical school or class comfortably. If you outgrow it, the next steps are Postgres (a Prisma provider change and a new migration history) and a shared rate-limit store such as Redis.

## 1. What you need

- A Linux server with Docker and the Docker Compose plugin.
- A domain name. Create a DNS `A` (and `AAAA` for IPv6) record pointing it at the server, plus `www` if you want the redirect.
- Ports 80 and 443 open. Caddy needs port 80 to obtain the certificate.
- Optional: a Claude API key for the AI features, from the Claude Console. Without one, everything except the AI buttons works.

## 2. Environment variables

| Variable | Required | Example | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | `file:/data/cardio.db` | Must be an **absolute** path on the persistent volume. The Docker image sets this already. |
| `ANTHROPIC_API_KEY` | no | `sk-ant-…` | Server-side only. Never prefix it with `NEXT_PUBLIC_`. |
| `CARDIO_DOMAIN` | for compose | `cardio.example.com` | Used by Caddy for the certificate and routing. |
| `PORT` | no | `3000` | Port the app listens on inside the container. |

Put the secrets in `.env.production` on the server, next to `docker-compose.yml`:

```bash
CARDIO_DOMAIN=cardio.example.com
ANTHROPIC_API_KEY=sk-ant-...
```

```bash
chmod 600 .env.production
```

How secrets are handled:

- **`.env` files never enter the image.** `.dockerignore` excludes `.env*` and `*.db`, so secrets reach the container only through its environment at runtime.
- **Don't run `next build` with a real `.env` present** if you build outside Docker. Standalone output copies `.env` into `.next/standalone/`.
- **`NEXT_PUBLIC_*` variables are not used.** No secret is ever sent to the browser.

## 3. First deploy

```bash
git clone <your repo> cardio && cd cardio
# create .env.production as above
# The app runs as uid 1001; let it write backups to the host folder.
mkdir -p backups && sudo chown 1001:1001 backups
docker compose --env-file .env.production up -d --build
docker compose logs -f app       # watch for {"event":"server.start"}
curl https://cardio.example.com/api/health   # {"status":"ok"}
```

On every start, the container runs `prisma migrate deploy` before starting the server.

- **Migrations only add.** `migrate deploy` applies pending migrations and never resets or drops data.
- **A failed migration stops the start.** The container exits, and the error appears in `docker compose logs app`.

## 4. Updating

```bash
git pull
npm run db:backup     # or: docker compose exec app node scripts/backup.mjs
docker compose --env-file .env.production up -d --build
```

## 5. Backups and file storage

All app data lives in the SQLite file `/data/cardio.db` on the `cardio-data` Docker volume. That includes accounts, notes, decks, study history, profile pictures and the extracted text of uploaded PDF/TXT files.

- **Uploaded files themselves are not stored.** Only their extracted text is kept, so there is no separate object store to configure.
- **Backups go to `./backups` on the host.** The backup script writes a consistent copy with SQLite's `VACUUM INTO`, which is safe while the app is running, and keeps the 14 most recent.

Schedule a daily backup with cron on the host:

```cron
15 3 * * *  cd /srv/cardio && docker compose exec -T app node scripts/backup.mjs >> backups/backup.log 2>&1
```

**Copy `./backups` off the server.** For example, use `rclone` to S3 or Backblaze, or the provider's volume snapshots. A backup kept on the same disk doesn't survive losing that disk. For continuous replication, [Litestream](https://litestream.io) works with this setup unchanged.

To restore:

```bash
docker compose stop app
# Remove the WAL side files first: a stale -wal could otherwise be replayed onto the restored copy.
docker run --rm -v cardio_cardio-data:/data -v "$PWD/backups:/backups" alpine sh -c \
  'rm -f /data/cardio.db-wal /data/cardio.db-shm && cp /backups/cardio-YYYY-MM-DDTHH-MM-SS-sssZ.db /data/cardio.db && chown 1001:1001 /data/cardio.db'
docker compose start app
```

## 6. HTTPS and the domain

`deploy/Caddyfile` does the following:

- **Certificates.** Gets a Let's Encrypt certificate for `CARDIO_DOMAIN` and renews it automatically.
- **Redirects.** Redirects HTTP to HTTPS and `www.` to the bare domain.
- **HSTS.** Sends `Strict-Transport-Security`.
- **Body limit.** Caps request bodies at 12 MB, since uploads are limited to 10 MB by the app.
- **Client IP.** Replaces any client-supplied `X-Forwarded-For` with the real client address. The app's per-IP rate limits rely on this, so if you use another proxy (nginx, a load balancer), configure it to do the same.

The app adds its own security headers: CSP with a per-request nonce, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and `X-Frame-Options`. Session cookies are `Secure` in production.

## 7. Logs and monitoring

The app writes one JSON object per line to stdout and stderr. View the logs with `docker compose logs app`, or ship them to any log service.

| Event | Level | Meaning |
| --- | --- | --- |
| `server.start` | info | Server booted. |
| `config.ai_disabled` | warn | No AI credentials; AI buttons show a "not set up" message. |
| `config.relative_database_path` | error | `DATABASE_URL` is relative; the server refuses to start until it is absolute. |
| `request.error` | error | Uncaught error in a page, action or route. `digest` matches the "Ref" shown on the error page. |
| `auth.login_rate_limited` | warn | Repeated failed sign-ins (no email is logged). |
| `ai.api_error`, `ai.unexpected` | error | Problem calling the Claude API. |
| `upload.failed` | error | Unexpected error while processing an upload. |

Logs never contain note text, AI source text, emails or passwords.

For uptime monitoring, point any checker at `GET /api/health`. It returns `200 {"status":"ok"}` when the database is reachable and `503` otherwise. The Docker `HEALTHCHECK` uses the same endpoint.

## 8. Without Docker

On any host with Node.js 20.9 or newer:

```bash
npm ci
export DATABASE_URL="file:/var/lib/cardio/cardio.db" ANTHROPIC_API_KEY="..."
npx prisma migrate deploy
npm run build            # also copies static assets into .next/standalone
PORT=3000 npm start      # node .next/standalone/server.js
```

Run it under a process manager (systemd, pm2) and put Caddy or nginx in front for HTTPS.

## 9. Pre-launch checklist

- [ ] DNS points at the server, and `https://<domain>` loads with a valid certificate.
- [ ] `/api/health` returns `{"status":"ok"}`.
- [ ] `DATABASE_URL` is an absolute path on a persistent volume.
- [ ] You can create an account, write a note, create a deck and study it.
- [ ] A daily backup is scheduled and copied off the server, and you have tried a restore once.
- [ ] The AI key is set, or you accept that AI features are disabled.
- [ ] Exactly one app instance is running.
