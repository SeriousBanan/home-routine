# home-routine

Self-hosted household chore tracker (a [Tody](https://todyapp.com/) alternative):
rooms, tasks with custom periods ("vacuum every 7 days"), overdue highlighting,
shared households with invite links, per-user reminders via Web Push, and full
multi-device sync — no subscriptions, no vendor lock-in.

Runs as a single Docker stack: **FastAPI + PostgreSQL + nginx (PWA) + backup sidecar**.

## Features

- Households shared via invite links (multi-use, revocable, expire in 7 days)
- Rooms and tasks with period in days; due date = last completion + period
- Overdue counters ("3 days overdue") and "due today" states
- Optional task assignment to a household member (with instant push)
- Completion history per task (who / when)
- Daily aggregated reminder at a user-configured time (Web Push)
- Installable PWA: iOS (16.4+, add to Home Screen) and Android
- Optimistic offline completion with a sync queue; board refresh every 45s
- UI in Russian and English
- Daily `pg_dump` backups to Yandex Object Storage (S3-compatible)

## Requirements

- A server with Docker + Docker Compose v2
- A domain pointed at the server, with your existing reverse proxy
  (nginx / caddy / traefik) terminating HTTPS — push notifications **require HTTPS**
- A Yandex Object Storage bucket + static access keys (for backups)

## Quick start

```bash
cp .env.example .env        # then edit .env (see below)
./deploy.sh                 # or: docker compose up -d --build
```

The stack binds nginx to `127.0.0.1:8080` (configurable via `APP_PORT`).
Point your reverse proxy there, e.g. for nginx:

```nginx
server {
    server_name routine.example.com;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    # + TLS via certbot
}
```

## .env values

| Variable | Notes |
|---|---|
| `POSTGRES_PASSWORD`, `JWT_SECRET` | Generate: `python3 -c "import secrets; print(secrets.token_urlsafe(24))"` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push key pair; generate: `docker run --rm node:22-alpine npx web-push generate-vapid-keys` |
| `APP_URL` | Public URL; used to build invite links |
| `APP_TIMEZONE` | e.g. `Europe/Moscow`; drives "today" logic, reminders and backup schedule |
| `COOKIE_SECURE` | Keep `true` behind HTTPS |
| `YANDEX_ACCESS_KEY_ID`, `YANDEX_SECRET_ACCESS_KEY`, `BACKUP_BUCKET` | Yandex Cloud console → IAM → Static keys; create the bucket first |

Without Yandex credentials the backup sidecar still keeps 14 daily dumps
in the `backups` volume, just skips the offsite upload.

## Usage

1. Open `https://<your-domain>/register`. The **first account** on a fresh
   install registers without an invite and bootstraps the system; afterwards
   registration is invite-only.
2. Create your household: Board → household switcher → *Create household*.
   The creator becomes its admin and can generate invite links (Board → Admin).
3. Send an invite link (`https://<your-domain>/join/<token>`) to your partner;
   they register via that link. Invites are multi-use, expire in 7 days, and
   can be revoked by the admin.
4. Add rooms, then tasks with a period and an optional assignee.
5. On phones: open the site → *Add to Home Screen* → allow notifications.
   On iOS this is required for push (iOS 16.4+).
6. Daily reminder time: Settings → Notifications.

## Development

```bash
# backend (needs a local postgres, or adjust DATABASE_URL)
cd backend && pip install -r requirements.txt
DATABASE_URL=postgresql+psycopg://home:pass@localhost:5432/home_routine \
JWT_SECRET=dev-secret COOKIE_SECURE=false \
  uvicorn app.main:app --reload

# frontend (proxies /api to localhost:8000)
cd frontend && npm install && npm run dev

# tests: scheduling core (pure stdlib)
cd backend && python -m pytest tests/

# PWA icons are placeholder art — restyle via scripts/generate_icons.py
```

## Operations

- Deploy updates: `./deploy.sh` (pulls, rebuilds, restarts; Alembic migrations
  run automatically on backend start).
- Backups land in the `backups` volume and in `s3://<BACKUP_BUCKET>/<BACKUP_PREFIX>`
  daily at `BACKUP_TIME` (container timezone = `APP_TIMEZONE`); 14 kept locally.
- Restore: `zcat home_routine_<date>.sql.gz | docker compose exec -T postgres psql -U home home_routine`.
- Logs: `docker compose logs -f backend` etc.
- Push not arriving? Force a test notification and read the push service's
  response per subscription:

  ```bash
  docker compose exec backend python -m app.send_test_push
  ```

  `[OK]` but silent phone → device side (old service worker still active —
  reopen the app; on iOS it must be added to the Home Screen; check OS-level
  notification permission). `[FAIL] status=401/403` → VAPID key pair
  mismatch: fix keys in `.env`, redeploy, re-subscribe on every device.
  `[FAIL]` connection error → the server blocks outbound 443 from Docker.
  `[FAIL] status=404/410` → stale subscription, re-subscribe in the app.

## Notes & limits (v1)

- Reminders are one aggregated push per user per day — no nagging repeats.
  Changing the reminder time resets the once-a-day flag, so the new time
  takes effect (and can be tested) the same day.
- iOS push requires the PWA to be added to the Home Screen (Apple's rule).
- Planned next: completion stats, snooze endpoint, room zones (DB columns
  already reserved: `postponed_until`, `parent_room_id`).
