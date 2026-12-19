# Deploy DevBrief (Supabase + Render + Vercel)

Monorepo layout:

- `devbrief-ai-backend/` → Render (Web Service)
- `devbrief-ai-frontend/` → Vercel
- Postgres → Supabase

Keep `AUTO_INGEST`, `AUTO_GENERATE`, and `AUTO_PUBLISH` as `false` unless you intentionally want cron spend.

## 1. GitHub

Public monorepo with both apps at the root (secrets only in host env / local `.env`, never in git).

## 2. Supabase

1. Create a project.
2. **Connect → ORM → Prisma** (or Connection string URI).
3. Set on Render:

| Env | Which string |
|-----|----------------|
| `DATABASE_URL` | Transaction pooler (port `6543`), Prisma/pgbouncer style |
| `DIRECT_URL` | Direct connection (port `5432`) for `prisma migrate deploy` |

Append `?schema=public` if missing. Pooler often needs `?pgbouncer=true&connection_limit=1`.

Migrations run automatically on Render start via `npm run start:prod`.

## 3. Render (backend)

1. [dashboard.render.com](https://dashboard.render.com) → **New** → **Web Service**.
2. Connect GitHub repo `devbriefai`.
3. Settings:

| Field | Value |
|-------|--------|
| Root Directory | `devbrief-ai-backend` |
| Runtime | Docker (uses `Dockerfile`) |
| Instance | at least a plan that allows a **persistent Disk** if you need images to survive redeploys |

4. **Disk** (recommended): mount path `/app/uploads` (size 1 GB is enough to start). Without a disk, generated images disappear on every redeploy and Instagram/Threads cannot refetch them.
5. Environment variables (Raw Edit or one-by-one):

```
DATABASE_URL=...
DIRECT_URL=...
PUBLIC_API_URL=https://YOUR-SERVICE.onrender.com
TEXT_PROVIDER=openai
IMAGE_PROVIDER=flux
GEMINI_API_KEY=...
FAL_KEY=...
FLUX_MODEL=fal-ai/flux/schnell
AUTO_INGEST=false
AUTO_GENERATE=false
AUTO_PUBLISH=false
MIN_RELEVANCE_SCORE=80
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=...
THREADS_ACCESS_TOKEN=...
THREADS_USER_ID=...
INSTAGRAM_ACCESS_TOKEN=...
INSTAGRAM_USER_ID=...
META_GRAPH_VERSION=v23.0
```

6. Deploy. After the first URL is known, set `PUBLIC_API_URL` to that HTTPS origin (no trailing slash) and redeploy once.
   Meta fetches images and videos from this origin in production. Local development also supports direct MP4 uploads to Instagram and rehosting stills for Instagram and Threads.
   Quick check: open `https://YOUR-SERVICE/.../uploads/generated/<file>.png` in a private browser tab; it must return the image, not HTML.

Render sets `PORT` automatically; do not set `API_PORT`.

## 4. Vercel (frontend)

1. Import the same GitHub repo.
2. **Root Directory**: `devbrief-ai-frontend`.
3. Env:

```
NEXT_PUBLIC_API_URL=https://YOUR-SERVICE.onrender.com
```

No trailing slash.

## 5. Smoke test

1. Open the Vercel URL → Sources / Articles load from the API.
2. Generate one draft manually → image URL under `https://YOUR-SERVICE.onrender.com/uploads/...` opens in the browser.
3. Only then publish to Instagram/Threads.

## Local note after schema change

Local `.env` needs `DIRECT_URL` (same value as `DATABASE_URL` for docker Postgres).
