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

## 6. TikTok Login Kit and manual photo posting

Deploy both apps together. The Render start command applies the Prisma migrations. Use a database role with access to the private `TikTokConnection` table. Browser clients must never have direct table access.

| TikTok portal field | Current deployment |
| --- | --- |
| Website | https://devbriefai-gamma.vercel.app/ |
| Terms | https://devbriefai-gamma.vercel.app/terms |
| Privacy | https://devbriefai-gamma.vercel.app/privacy |
| API origin | https://devbriefai.onrender.com |
| Login Kit for Web callback | https://devbriefai.onrender.com/tiktok/callback |

1. In the [TikTok Sandbox](https://developers.tiktok.com/docs/en/add-a-sandbox), add the operator as a target user. Enable Login Kit for Web and Content Posting API with Direct Post. Request only `user.info.basic` and `video.publish`. The [web flow](https://developers.tiktok.com/doc/login-kit-web/) uses a short-lived state cookie. The [PKCE verifier](https://developers.tiktok.com/docs/en/oauth-get-a-user-access-token) is required for mobile and desktop clients.
2. Set `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` and `TIKTOK_REDIRECT_URI` on Render. Copy the **exact registered redirect URI**, including any trailing slash, into the environment. Confirm it reaches this backend's callback. Start login on the same API host as the callback. Keep `TIKTOK_PRIVACY_LEVEL=SELF_ONLY` and all three `AUTO_*` flags false. Keep the target account private. The operator must manually choose **Only me** before sending. After a successful audit, `CREATOR_OPTIONS` enables other visibility choices offered by TikTok.
3. Set `PUBLIC_API_URL=https://devbriefai.onrender.com` on Render and `NEXT_PUBLIC_API_URL=https://devbriefai.onrender.com` on Vercel. The default frontend origin is https://devbriefai-gamma.vercel.app. Override `TIKTOK_SITE_URL` on the backend only for a different frontend origin. For local login use a registered HTTPS backend host and the matching frontend origin. Never put a secret or a TikTok token in Vercel frontend variables.
4. Confirm the **website URL prefix** https://devbriefai-gamma.vercel.app/ is verified for this TikTok app. The verification file alone does not establish ownership. The website serves generated JPEGs under `/tiktok-media/` from Render without redirecting. Check that a slide opens while signed out. [PULL_FROM_URL](https://developers.tiktok.com/doc/content-posting-api-media-transfer-guide/) requires public HTTPS with no auth gate or redirect. Keep the files available throughout processing. Older PNG drafts need a new carousel.
5. In **Settings**, choose **Connect TikTok**, authorize both scopes, and verify the account name and open ID. Use the same browser for the review. A first-party HttpOnly cookie identifies the connection. The backend stores encrypted, rotating tokens in PostgreSQL. Reconnect after changing the app secret or clearing cookies. **Disconnect TikTok** removes local credentials and requests revocation.
6. In **Articles**, explicitly select TikTok and generate one draft. Review all five photos, edit the caption, save, and approve. Use **Review & post to TikTok** on the approved card. Select visibility, configure comments and disclosures, confirm, and choose **Post to TikTok**. The general Publish approved button and scheduler exclude TikTok. Keep Drafts open for status checks. A publish ID indicates acceptance for processing. Only `PUBLISH_COMPLETE` marks the post published. Reopen Drafts to resume status checks.

Read the [Direct Post guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines/) before submission. TikTok requires a broad creator use case for its audit and excludes private upload utilities restricted to the developer or their team. Sandbox testing does not establish audit eligibility.

## Local note after schema change

Local `.env` needs `DIRECT_URL` (same value as `DATABASE_URL` for docker Postgres).
