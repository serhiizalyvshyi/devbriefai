# DevBrief AI

DevBrief AI finds fresh AI/web-development news, scores it, generates platform-specific drafts, and publishes approved content to Threads, Instagram, and Telegram.

This ZIP contains two independent applications:

- `devbrief-ai-frontend/` — Next.js + TypeScript dashboard (port 3000)
- `devbrief-ai-backend/` — NestJS + Prisma + PostgreSQL API/workers (port 4000)

Each folder has its own `package.json` and can be opened separately in Cursor.

## Backend

```bash
cd devbrief-ai-backend
cp .env.example .env
npm install
docker compose up -d
npx prisma generate
npx prisma db push
npm run dev
```

Add `OPENAI_API_KEY` to `.env`. `AUTO_PUBLISH=false` is the recommended initial mode.

## Frontend

```bash
cd devbrief-ai-frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. The frontend calls `http://localhost:4000` through `NEXT_PUBLIC_API_URL`.

## Production deploy

See [DEPLOY.md](DEPLOY.md) for Supabase (Postgres) + Railway (API) + Vercel (dashboard).

## Suggested Cursor prompt

> Analyze DevBrief AI without changing its architecture. Frontend and backend are intentionally independent projects. First verify local setup and API connectivity, then help me improve the product incrementally. Use TypeScript, avoid any, do not add dependencies unless necessary, and do not commit or push automatically.

## MVP flow

News/RSS → NestJS ingestion → PostgreSQL/Prisma → OpenAI scoring/content generation → Next.js review → Threads / Instagram / Telegram publishers.
