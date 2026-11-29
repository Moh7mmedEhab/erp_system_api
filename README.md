# ERP System API

A production-minded ERP REST API built with **Node.js 22+, JavaScript ES modules, Express 5, Zod 4 and PostgreSQL** — no ORM, no floating-point money, and PostgreSQL-backed sessions.

It covers authentication, role-based access control, customer accounts, employees, financial notes, products, services and multi-line bills.

---

## Stack

| Concern | Choice |
| --- | --- |
| Runtime | Node.js 22, native ES modules |
| Language | JavaScript (native ES modules) |
| HTTP | Express 5 |
| Validation | Zod 4 (strict object schemas) |
| Database | PostgreSQL 14+, `pg` with parameterized SQL only |
| Money | `decimal.js` + PostgreSQL `NUMERIC`; amounts are strings end to end |
| Auth | Server-side sessions in PostgreSQL + bcrypt |
| CSRF | Synchronizer token (`x-csrf-token`) |
| Tests | Vitest + Supertest against a real isolated test database |

## Features

- Email/password signup with email verification and password reset.
- Session authentication with hashed session ids, session regeneration on login and server-side revocation.
- CSRF protection on every state-changing authenticated request.
- Per-IP rate limiting on authentication endpoints.
- RBAC with a centralized permission catalog (`PERMISSION_KEYS` mirrors `database/seeds/001_rbac.sql`).
- Login audit log (success/failure reasons, IP, user agent) with self-scoped history.
- Soft-deleted financial notes that remain in the database for audit.
- Multi-line bills with server-calculated totals, product snapshots and explicit status transitions.
- Services catalog split into `maintenance` and `other` services.

> Statistics, analytics and reporting are intentionally **not implemented**. See `PROJECT_PROGRESS.md`.

---

## Getting started

### 1. Requirements

- Node.js ≥ 20.11
- PostgreSQL ≥ 14 running locally

### 2. Install

```bash
npm install
```

### 3. Configure

```bash
cp .env.example .env
```

Set at minimum:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/erp_system
TEST_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/erp_system_test
SESSION_SECRET=<at least 32 random characters>
SEED_ADMIN_EMAIL=admin@erp.local
SEED_ADMIN_PASSWORD=<a strong password>
```

> **Production:** the app refuses to start with sample secrets. Replace
> `SESSION_SECRET` and the sample `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (the
> password must be at least 12 characters). `EMAIL_DELIVERY=console` is rejected
> in production because it writes verification and reset links to the logs.
> Either use `EMAIL_DELIVERY=smtp` with `SMTP_HOST`, or leave it `disabled`: the
> app then boots and logs each delivery attempt without the token, but no
> verification or password-reset mail is delivered. Re-running `npm run db:seed`
> re-applies `SEED_ADMIN_NAME` and `SEED_ADMIN_PASSWORD` to the bootstrap
> administrator, so the environment variable is the source of truth for it.

Create both databases:

```bash
createdb -U postgres erp_system
createdb -U postgres erp_system_test
```

### 4. Migrate and seed

```bash
npm run db:migrate   # applies database/migrations/*.sql
npm run db:seed      # permission catalog, base roles, bootstrap admin
npm run db:deploy    # migrate and seed a deployment database
```

### 5. Run

```bash
npm run dev          # Node watch mode
# or
npm start
```

Health check: `GET http://localhost:4000/health`

---

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Watch-mode development server |
| `npm start` | Run the server directly with Node.js |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Run SQL seeds + bootstrap admin |
| `npm run db:deploy` | Apply migrations and seed roles/admin for a deployment database |
| `npm run db:reset` | Drop and recreate the schema (test databases only unless `ALLOW_DB_RESET=true`) |
| `npm test` | Full Vitest suite |
| `npm run test:unit` | Unit tests only |
| `npm run test:integration` | Integration tests only |

---

## Testing

Integration tests run against a **real PostgreSQL database** rebuilt from the migrations and seeds.

- `TEST_DATABASE_URL` is required and its database name **must contain `test`**; otherwise the suite refuses to reset it.
- The test setup sets `NODE_ENV=test`, low bcrypt rounds, a high auth rate-limit and `EMAIL_DELIVERY=disabled` before any application module loads.
- The suite runs serially (`fileParallelism: false`) because each file resets the shared schema.

```bash
npm test
```

---

## Vercel deployment

The project uses Vercel's Express entry point at `src/server.js`; no compile
step is needed. Configure these production environment variables in
Vercel before deploying:

- `DATABASE_URL` for a PostgreSQL service reachable from Vercel.
- `SESSION_SECRET` with at least 32 random characters.
- `CORS_ORIGINS` as a comma-separated list of the deployed frontend origins.
- `TRUST_PROXY` as a numeric trusted proxy hop count; it defaults to `1` on Vercel.
- `EMAIL_DELIVERY=smtp` with `SMTP_HOST` and any required SMTP credentials, or
  `EMAIL_DELIVERY=disabled` to boot without a mail provider (no verification or
  password-reset mail is delivered; attempts are logged without the token).
- `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` for a new database bootstrap.

Authentication rate-limit counters are stored in PostgreSQL and shared between
Vercel instances. The API currently applies rate limits to authentication routes.

For a one-off administrator password reset, set `ADMIN_RESET_EMAIL` (or
`SEED_ADMIN_EMAIL`) and `ADMIN_RESET_PASSWORD` (or `SEED_ADMIN_PASSWORD`) in a trusted operator environment,
then run `npm run admin:reset-password`. The command accepts only an existing
admin account, applies the password policy, and revokes that account's sessions.
Unlike the seed, it leaves the account's name untouched.

Run `npm run db:deploy` once against the intended database to apply migrations
and seed the permission catalog, roles, and the bootstrap administrator from
`SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`. Re-running it overwrites the bootstrap
administrator's name and password hash with the configured values, so it can
also repair a drifted password; use `npm run admin:reset-password` when you need
to rotate only that account and revoke its sessions. Keep passwords in
deployment environment variables, never in SQL migration files.

Vercel uploads are written under `/tmp`, which is writable but temporary and
local to a function instance. Profile images therefore do not persist reliably
or work as durable public assets on Vercel; use external object storage for
persistent image hosting.

---

## API

Base path: `/api/v1`. Full reference: [`API_ENDPOINTS.md`](./API_ENDPOINTS.md).

Success envelope:

```json
{ "success": true, "data": { }, "meta": { } }
```

Error envelope:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

Authenticated mutations require the CSRF token returned by `POST /auth/login` (or `GET /auth/csrf`) in the `x-csrf-token` header.

Unauthenticated requests to known protected routes return `401`; requests to
unknown `/api/v1` paths return `404`. This route-existence distinction is
accepted as low risk.

---

## Project documentation

| File | Contents |
| --- | --- |
| [`API_ENDPOINTS.md`](./API_ENDPOINTS.md) | Endpoint reference, permissions, payloads |
| `PROJECT_MAP.md` | Directory layout and request lifecycle |
| `DATABASE_SCHEMA.md` | Tables, constraints and relationships |
| `PROJECT_PROGRESS.md` | Delivered scope and explicitly undone work |
| `AGENTS.md` | Working notes for AI agents |

> `.gitignore` tracks only `README.md` and `API_ENDPOINTS.md`; the other Markdown files are local working documents.
