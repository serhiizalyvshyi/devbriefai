# Deploy DevBrief (Supabase + Railway + Vercel)

Monorepo layout:

- `devbrief-ai-backend/` → Railway
- `devbrief-ai-frontend/` → Vercel
- Postgres → Supabase

Keep `AUTO_INGEST`, `AUTO_GENERATE`, and `AUTO_PUBLISH` as `false` unless you intentionally want cron spend.

## 1. GitHub

Already expected: one private repo with both apps at the root.

## 2. Supabase

1. Create a project.
2. **Project Settings → Database → Connection string**.
3. Set on Railway:

| Env | Which string |
|-----|----------------|
| `DATABASE_URL` | Transaction pooler (port `6543`), Prisma/pgbouncer style |
| `DIRECT_URL` | Direct connection (port `5432`) for `prisma migrate deploy` |

Append `?schema=public` if missing. Pooler often needs `?pgbouncer=true&connection_limit=1` (Supabase Prisma docs).

Migrations run automatically on Railway start via `npm run start:prod`.

## 3. Railway (backend)

1. New project → Deploy from GitHub.
2. **Root Directory**: `devbrief-ai-backend`.
3. Builder: Dockerfile (auto-detected).
4. Add a **Volume** mounted at `/app/uploads` (generated images must survive redeploys; Meta fetches them from `PUBLIC_API_URL`).
5. Variables (copy from local `.env`, replace DB URLs):

```
DATABASE_URL=...
DIRECT_URL=...
PUBLIC_API_URL=https://YOUR-RAILWAY-DOMAIN
TEXT_PROVIDER=gemini
IMAGE_PROVIDER=flux
GEMINI_API_KEY=...
TOGETHER_API_KEY=...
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

6. After the first deploy, copy the public HTTPS domain into `PUBLIC_API_URL` and redeploy once.

Railway sets `PORT` automatically; do not force `API_PORT`.

## 4. Vercel (frontend)

1. Import the same GitHub repo.
2. **Root Directory**: `devbrief-ai-frontend`.
3. Env:

```
NEXT_PUBLIC_API_URL=https://YOUR-RAILWAY-DOMAIN
```

No trailing slash.

## 5. Smoke test

1. Open the Vercel URL → Sources / Articles load from the API.
2. Generate one draft manually → image URL under `https://YOUR-RAILWAY-DOMAIN/uploads/...` opens in the browser.
3. Only then publish to Instagram/Threads (they need that public image URL).

## Local note after schema change

Local `.env` needs `DIRECT_URL` (same value as `DATABASE_URL` for docker Postgres).
