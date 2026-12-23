# ERP System API

A learning-focused ERP REST API built with **Node.js 22+, JavaScript ES modules, Express 5, Zod 4 and PostgreSQL** — no ORM, no floating-point money, and PostgreSQL-backed sessions.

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
- **OpenAPI 3.0 Specification:** Complete API contract in `docs/openapi.yaml`.
- **Docker & Compose:** Ready-to-run container environment via `docker-compose up`.
- **GitHub Actions CI:** Automated testing and syntax checks in `.github/workflows/ci.yml`.

> Statistics, analytics and reporting are intentionally **not implemented** yet.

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
> `SESSION_SECRET`, use `EMAIL_DELIVERY=smtp` with `SMTP_HOST`, and replace the
> sample `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (the password must be at least
> 12 characters and meet the password policy). Each intentional run of
> `npm run db:seed` resets the bootstrap admin's name and password hash to the
> configured `SEED_ADMIN_NAME` and `SEED_ADMIN_PASSWORD` values.

Create both databases:

```bash
createdb -U postgres erp_system
createdb -U postgres erp_system_test
```

### 4. Migrate and seed

```bash
npm run db:migrate   # applies database/migrations/*.sql
npm run db:seed      # permission catalog, base roles, bootstrap admin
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
| `npm run db:reset` | Drop and recreate the schema (test databases only unless `ALLOW_DB_RESET=true`) |
| `npm test` | Full Vitest suite |
| `npm run test:unit` | Unit tests only |
| `npm run test:integration` | Integration tests only |

---

## Testing

Integration tests run against a **real PostgreSQL database** rebuilt from the migrations and seeds.

- `TEST_DATABASE_URL` is required and its database name **must contain `test`**; otherwise the suite refuses to reset it.
- The suite also refuses to reset a **non-local** test database. If you intentionally point `TEST_DATABASE_URL` at an isolated remote test database, set `ALLOW_REMOTE_TEST_DATABASE_RESET=true` for that run.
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
- `FRONTEND_URL` set to the deployed frontend origin (HTTPS, no path).
- `CORS_ORIGIN` for the exact frontend origin, or `CORS_ORIGINS` as a comma-separated list. The configured frontend origin and Vercel's `VERCEL_URL` / `VERCEL_PROJECT_PRODUCTION_URL` are also allowed as exact origins.
- `TRUST_PROXY=1` when running behind Vercel's proxy. Production defaults to one trusted proxy when the variable is unset.
- Run `npm run db:migrate` against the production database before deploying. This creates the PostgreSQL session and shared rate-limit tables.
- `EMAIL_DELIVERY=smtp`, `SMTP_HOST`, and any required SMTP credentials.
- `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` for a new database bootstrap.

`npm run db:seed` sets the configured bootstrap administrator's name and
password on every run. Run it intentionally with the desired credentials when
resetting an existing bootstrap account.

After changing production environment variables in Vercel, redeploy so the
functions pick up the new values. The bootstrap admin credentials do not
repair an existing account automatically; verify the production database and
reset that account through an authorized operator if needed.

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

---

## Project documentation

| File | Contents |
| --- | --- |
| [`API_ENDPOINTS.md`](./API_ENDPOINTS.md) | Endpoint reference, permissions, payloads |
| [`docs/openapi.yaml`](./docs/openapi.yaml) | OpenAPI 3.0 contract |
| [`TASKS.md`](./TASKS.md) | Shared task reservations and completed-work log |

## About this project and my current level

I built this as a backend learning project. Node.js, Express, PostgreSQL,
REST APIs, and authentication/authorization (RBAC) are my working project
experience. TypeScript, React, Next.js, NestJS, automated testing, AWS,
Docker, and CI/CD are beginner/learning areas for me — this repository is
practice and portfolio evidence at that level, not a claim of senior or
production expertise.
