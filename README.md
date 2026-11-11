# Flopex Backend

Zero-budget MVP backend for Flopex — a location-based job marketplace. See
[`docs/flopex-prd-frd.md`](docs/flopex-prd-frd.md) for the full product/functional spec, and
[`.claude` plan history / architecture notes] for the engineering decisions behind this build
(Prisma + PostGIS via a raw-SQL escape hatch, Firebase Auth token verification, polling-based
messaging — no paid services anywhere).

## Stack

- Node.js + Express + TypeScript
- PostgreSQL + PostGIS via Supabase (free tier)
- Prisma ORM (raw SQL only for the PostGIS nearby-search query)
- Firebase Auth (Google + Email/Password) — token verification only, no custom password logic
- Firebase Cloud Messaging (Android push only for this phase)

## Setup

### 1. Install dependencies

```
npm install
```

### 2. Create a free Supabase project

1. Create a project at supabase.com (free tier — no card required for the free tier itself,
   though Supabase may ask for one on some signup flows; if it does, stop and flag it back —
   that would break the zero-budget constraint).
2. Click the **Connect** button (top of the project dashboard) → **ORM** tab → **Prisma**. It
   gives you both env values pre-formatted:
   - the **transaction-mode pooler** string (port 6543) → `DATABASE_URL` in `.env` (keep the
     `?pgbouncer=true` suffix — required or Prisma's prepared statements break under pooling)
   - the **session-mode pooler** string (port 5432) → `DIRECT_URL` in `.env` (used only for
     migrations)
   Swap in your real database password for `[YOUR-PASSWORD]` in both (set at project creation;
   resettable under Project Settings → Database if lost).
3. PostGIS ships enabled on Supabase's default extensions list, but the migration below still
   runs `CREATE EXTENSION IF NOT EXISTS postgis;` defensively.

### 3. Create a Firebase project

1. Create a project at the Firebase console (free "Spark" plan).
2. Enable Authentication → Sign-in method → Google and Email/Password.
3. Project Settings → Service Accounts → Generate new private key. Copy `project_id`,
   `client_email`, and `private_key` into `.env` as `FIREBASE_PROJECT_ID`,
   `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (keep the quotes and `\n` escapes exactly as
   in the downloaded JSON).
4. (For FR-NOT-02 later) Enable Cloud Messaging in the same project — no extra setup needed
   server-side, it uses the same service account.

### 4. Fill in `.env`

Copy `.env.example` to `.env` and fill in the values from steps 2–3.

### 5. Run migrations

```
npx prisma migrate dev --name init
```

This creates every table from `prisma/schema.prisma` except the PostGIS geography column.
Then apply the hand-written PostGIS follow-up:

```
npx prisma migrate dev --create-only --name enable_postgis_location_geog
```

Open the generated (empty) `prisma/migrations/<timestamp>_enable_postgis_location_geog/migration.sql`
and paste in the contents of `prisma/postgis-followup-migration.sql`. Then:

```
npx prisma migrate dev
```

This adds the `geog geography(Point,4326)` column to `locations`, a GIST index, and a trigger
that keeps it in sync with `lat`/`lng` automatically — application code never touches it
directly except in `src/modules/discovery/discovery.service.ts`.

From this point on, always use `--create-only` for new migrations and review the generated SQL
before applying, since hand-written and Prisma-generated SQL now coexist in the same
migrations folder.

### 6. Run the dev server

```
npm run dev
```

Server listens on `PORT` (default 4000). `GET /health` returns `{ "status": "ok" }` with no
auth required — everything else requires a `Authorization: Bearer <Firebase ID token>` header.

### 7. Interactive API docs (Swagger UI)

`GET /docs` serves a Swagger UI page generated from `src/docs/openapi.json`, covering every
route with real request/response shapes — click **Authorize** and paste a Firebase ID token to
use "Try it out" against your local server (or the deployed one). The raw spec is also served
at `GET /docs/openapi.json`. Edit `src/docs/openapi.json` directly to keep it in sync when
routes change — it's plain JSON, not generated from code.

### Deploying on Vercel (free tier)

This repo has two entrypoints on purpose:
- `src/server.ts` — a normal long-running process (`app.listen()`), used for local dev and Render.
- `api/index.ts` — exports the same Express app for Vercel's Node.js serverless runtime; routing
  is handled by the catch-all rewrite in `vercel.json` so every path (not just `/api/*`) reaches it.

Steps:
1. Push this repo to GitHub (see below), then in the Vercel dashboard: **Add New → Project →
   Import** your GitHub repo. Vercel auto-detects the `api/` folder — no framework preset needed.
2. In the project's **Settings → Environment Variables**, add every variable from `.env`
   (`DATABASE_URL`, `DIRECT_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`,
   `FIREBASE_PRIVATE_KEY`, `CORS_ORIGINS`). **Never commit `.env`** — it's gitignored, this is
   the only place these secrets should live besides your local machine.
   - Append `&connection_limit=1` to `DATABASE_URL` specifically for the Vercel deployment —
     serverless cold starts otherwise exhaust the connection pooler. Not needed for local dev
     or Render.
   - Paste `FIREBASE_PRIVATE_KEY` exactly as it is in `.env`, `\n` escapes and all — Vercel
     stores env vars as-is, and `src/config/env.ts` un-escapes them at runtime.
3. Run migrations against the database **before or during** the first deploy — Vercel doesn't
   run this for you: `npx prisma migrate deploy` (locally, using your real `.env`, or as a
   one-off step in CI). This uses `DIRECT_URL`, never the pooled URL.
4. Deploy. Vercel runs `npm install` (which triggers `postinstall: prisma generate`, producing
   the `rhel-openssl-3.0.x` engine binary the Lambda runtime needs — see `binaryTargets` in
   `prisma/schema.prisma`) then builds and ships `api/index.ts`.
5. Verify: `https://<your-project>.vercel.app/health` and `https://<your-project>.vercel.app/docs`.

### Deploying on Render (free tier, alternative)

- Build command: `npm run build`
- Start command: `npm start`
- Migration step (run once per deploy, e.g. as part of the build/release step):
  `npx prisma migrate deploy` — this MUST use `DIRECT_URL`, never the pooled `DATABASE_URL`.
- Render is a long-running process, not serverless — `&connection_limit=1` is a Vercel-only
  concern, skip it here.

## API overview

Full interactive reference: `GET /docs` (Swagger UI). All routes except `/health` and `/docs`
require `Authorization: Bearer <Firebase ID token>`.

| Module | Routes |
|---|---|
| Auth | `GET /auth/me` |
| Profiles | `POST/GET/PATCH /users/profile`, `POST /users/role`, `PUT /users/worker-details`, `PUT /users/hirer-details` |
| Discovery | `PUT /discovery/location`, `GET /discovery/workers?lat&lng&radiusKm&profession&minRating`, `GET /discovery/clients?lat&lng&radiusKm&activeWithinDays` (worker-side map; approximate client coords + open jobId), `GET /discovery/jobs?lat&lng&radiusKm&postedWithinDays` (worker-side map: one pin per job) |
| Jobs | `POST /jobs`, `GET /jobs`, `GET /jobs/:id`, `POST /jobs/:id/respond`, `POST /jobs/:id/start`, `POST /jobs/:id/cancel`, `POST /jobs/:id/confirm-completion`; open jobs (omit `workerId` on `POST /jobs`): `POST/DELETE /jobs/:id/apply`, `GET /jobs/:id/applications`, `POST /jobs/:id/applications/:applicationId/select`, `GET /jobs/applications/mine` |
| Messaging | `POST/GET /jobs/:jobId/messages` |
| Ratings | `POST /jobs/:jobId/ratings`, `GET /ratings/me` |
| Notifications | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/device-tokens` |
| Admin | `POST /admin/reports` (any user), `GET /admin/reports`, `GET /admin/users`, `POST /admin/users/:userId/suspend`, `POST /admin/users/:userId/unsuspend` (admin only — set `is_admin = true` on your own user row via Prisma Studio to bootstrap the first admin) |

## Known FRD deviations (flagged deliberately, see plan)

- **FR-DIS-03** ("Haversine formula"): implemented as PostGIS `ST_Distance` on a `geography`
  column instead — the DB-indexed equivalent, still zero-cost, satisfies the same acceptance
  criteria.
- **FR-NOT-02**: required a `DeviceToken` table not present in the PRD's Section 21 sketch;
  added.

## Verifying the build end-to-end

1. `npx prisma studio` — browse/seed data directly, and the easiest way to bootstrap the first
   admin user (`is_admin = true`) and inspect state during manual testing.
2. Get a Firebase ID token from your mobile/web client (or the Firebase Auth REST API) and hit
   `GET /auth/me` — should upsert and return your `User`.
3. Create a worker + hirer test account, complete their profiles, set locations via
   `PUT /discovery/location`, then confirm `GET /discovery/workers` returns the worker with a
   correct `distanceKm` and respects the radius filter.
4. Walk the job lifecycle: create → counter → accept → start → both confirm completion → verify
   `POST /jobs/:jobId/ratings` is rejected before both confirmations and succeeds after.
