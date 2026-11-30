# Shared task reservations

All agents and coding tools working in this repository must check this file and
reserve their exact scope before editing. Keep active reservations at the top;
move finished work to the completed log instead of deleting it.

## Active reservations

### TASK-20261130-0713-prod-input-validation-fuzzing
- Owner/tool: OpenCode
- Goal: Live black-box input-validation fuzzing (malformed JSON, type juggling, 50KB payloads, unicode/null-byte/emoji, content-type confusion) against production `/api/v1/auth/login` and `/api/v1/auth/signup`, no destructive actions, <100 requests; write findings to `docs/audit/prod-test-opencode.md`.
- Scope: `docs/audit/prod-test-opencode.md`, `TASKS.md`
- Started: 2026-11-30T07:13:22Z
- Status: IN PROGRESS
- Notes: Read-only against live production; synthetic invalid data only; no code changes; no real credentials.

### TASK-20261130-0800-deep-security-hardening
- Owner/tool: Claude Code (services & repos), OpenCode (validation & migrations), Codex (QA & test execution)
- Goal: Fix advanced security findings (privilege escalation via updateCustomer with rank checks, email verification reset on email change, session invalidation, TRUST_PROXY default security, login rate limiting by email/IP, sensitive salary compensation permission gating, public /health info disclosure, and forgot-password rate limiting).
- Scope: `src/**`, `database/**`, `tests/**`, `TASKS.md`
- Started: 2026-11-30T08:00Z
- Completed: 2026-11-30T08:00Z
- Result: 
  1. **Privilege Escalation & Account Takeover Prevention:** Enforced strict rank/admin check in `updateCustomer` and `deleteCustomer` so non-admin actors cannot modify admin accounts. Email changes now reset `email_verified_at = NULL`, set status to `pending`, and destroy existing active sessions.
  2. **TRUST_PROXY Default:** Set default trust proxy hops to 0 in production unless explicitly configured, preventing spoofed `X-Forwarded-For` header abuse.
  3. **Rate Limiting:** Added per-account login rate limiting (`auth:login:account`) and per-address forgot-password limiting (`auth:forgot-password:address`) to prevent credential stuffing and inbox flooding.
  4. **Salary Compensation Gating:** Restricted salary visibility in employee responses to actors holding `employees:read_compensation` or `admin` role.
  5. **Health Endpoint Information Disclosure:** Split `/health` into a minimal liveness check (`{ status: 'ok' }`) and an internal detailed health check (`/health/detailed`) with active DB ping and uptime.
- Checks: `npm test` passed cleanly with **317 / 317 tests passing** across 21 test files.

## Completed work

### TASK-20261130-0600-infra-docs-tests-audit
- Owner/tool: OpenCode (DeepSeek V4.1 Flash Free)
- Goal: Audit OpenAPI spec against real routes, Docker/Compose/CI configs, and tests for trivial or broken assertions; fix real mismatches.
- Scope: `docs/openapi.yaml`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `tests/**`, `TASKS.md`
- Started: 2026-11-30T06:00Z
- Completed: 2026-11-30T06:00Z
- Result: Rewrote `docs/openapi.yaml` to document all 52 real routes (including `/health` at the application root, not under `/api/v1`), corrected signup `201`→`202` and the enumeration-safe response, added session/`x-csrf-token` requirements, and aligned filters/sort keys with the actual Zod schemas. Hardened `Dockerfile` (omit dev deps, non-root `node` user, writable upload dir) and `docker-compose.yml` (apply migrations/seeds before boot, healthcheck, seed admin). CI gained an explicit `DATABASE_URL`, least-privilege permissions, and a Docker build job. `health.test.js` now resets the schema in `beforeAll` so it is order-independent, and a weak bills assertion was replaced with real item/price checks. No `src/` files were changed.
- Checks: `npm test` (21 files, 316 tests passed, twice); `npx vitest run tests/integration/health.test.js` (10 passed); `node --check` on changed tests; `docker compose config` passed; `docker build` succeeded; Redocly lint reports the OpenAPI document valid; documented-vs-actual route diff shows no missing or extra routes.

### TASK-20261130-0445-portfolio-production-refactor
- Owner/tool: Claude Code & OpenCode (DeepSeek V4.1 Flash) + Codex (Luna-6 xhigh) QA Gate
- Goal: Refactor long functions into sub-helpers under 35 lines, implement OpenAPI 3.0 spec, Docker Compose setup, GitHub Actions CI, and enhanced DB health telemetry.
- Scope: `src/config/env.js`, `src/middlewares/error.middleware.js`, `src/modules/auth/auth.service.js`, `src/modules/customers/customers.service.js`, `src/modules/bills/bills.service.js`, `src/app.js`, `docs/openapi.yaml`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `tests/integration/health.test.js`, `AGENTS.md`, `TASKS.md`
- Started: 2026-11-30T04:45Z
- Completed: 2026-11-30T05:00Z
- Result: Refactored all long functions across `src/` to strictly respect function length limits (< 35 lines). Created complete OpenAPI 3.0 spec (`docs/openapi.yaml`), Docker containerization (`Dockerfile`, `docker-compose.yml`), GitHub Actions CI pipeline (`.github/workflows/ci.yml`), and enhanced active DB ping on `/health`. All 316 unit and integration tests pass with 0 syntax or linter issues.
- Checks: `npm test` (21 test files, 316 tests passed); `find src database tests -name '*.js' | xargs node --check` passed.

## Reservation template

```text
### TASK-YYYYMMDD-HHMM-short-name
- Owner/tool: <agent name and tool>
- Goal: <one sentence>
- Scope: <exact files or modules>
- Started: <UTC timestamp>
- Status: IN PROGRESS | BLOCKED
- Notes: <coordination details, if any>
```

## Completed work

### TASK-20261130-0712-auth-live-blackbox-report
- Owner/tool: Codex
- Goal: Run the requested bounded production auth-flow checks and record captured HTTP evidence.
- Scope: `TASKS.md`, `docs/audit/prod-test-codex.md`
- Started: 2026-11-30T07:12Z
- Completed: 2026-11-30T07:15Z
- Result: Made 7 scoped requests. Unauthenticated `/auth/logout`, `/auth/change-password`, and `/auth/me` returned 401. Four auth requests returned 503 with `Request protection is temporarily unavailable`; per instruction they were not retried. The forgot-password existing/non-existing comparison and the blocked token behaviors remain unverified. No account was created or changed.
- Checks: Captured responses with `curl`; `git diff --check` passed.

### TASK-20261130-0038-test-verify-and-doc-sync
- Owner/tool: OpenCode (DeepSeek V4.1 Flash Free)
- Goal: Run the full suite, confirm whether anything is actually failing, and correct the documentation statements that no longer match the code.
- Scope: `README.md`, `API_ENDPOINTS.md`, `AGENTS.md`, `TASKS.md`
- Started: 2026-11-30T00:20Z
- Completed: 2026-11-30T00:38Z
- Result: No failing test or broken application code was found. `npm test`, `npm run test:unit`, `npm run test:integration`, five individual test files, a fresh-database migration replay, the seed, and a live server smoke test all pass. Fixed three stale documentation statements: `/health` no longer claims database connectivity, `PERMISSION_KEYS` is 30 (not 29), and the remote test-database opt-in (`ALLOW_REMOTE_TEST_DATABASE_RESET`) is now documented.
- Checks: `npm test` (21 files, 316 tests passed); `npm run test:unit` (74 passed); `npm run test:integration` (242 passed); `node --check` on all `src/`, `database/`, `tests/` JavaScript; `git diff --check` passed; `node database/migrate.js` + `node database/seed.js` against a throwaway local database.

### TASK-20261130-2235-qa-final-retest
- Owner/tool: Codex
- Goal: Complete the requested regression retest, correct stale API documentation, and publish the current security retest results.
- Scope: `README.md`, `API_ENDPOINTS.md`, `SECURITY_RETEST_REPORT.md`, `TASKS.md`
- Started: 2026-11-29T22:35Z
- Completed: 2026-11-29T22:37Z
- Result: Final retest passed (21 test files, 316 tests). Updated stale seed behavior and password examples in the docs, then recorded current verification results and deployment limitations in the security report.
- Checks: `npm test` (21 files, 316 tests passed); `find src database tests -type f -name '*.js' -print0 | xargs -0 -n1 node --check` passed; `git diff --check` passed.

### TASK-20261130-0100-verification-email-design
- Owner/tool: OpenCode (DeepSeek V4.1 Flash Free)
- Goal: Implement the designed HTML verification email in the nodemailer delivery path while keeping a plain-text part.
- Scope: `src/modules/auth/emails/verification-email.js`, `src/utils/email.js`, `src/modules/auth/auth.service.js`, `src/config/env.js`, `.env.example`, `tests/unit/verification-email.test.js`, `tests/integration/resend-verification.test.js`, `EMAIL_VERIFICATION_DESIGN.md`, `TASKS.md`
- Completed: 2026-11-30T01:15Z
- Result: Added a pure `renderVerificationEmail()` renderer that reproduces `design/email/verification-email.html` (table layout, inline styles, dark-mode media query, preheader, button + fallback link, HTML escaping). `sendVerificationEmail` now accepts `{ name, email }` (the old string shape still works), sends `html` + `text` through nodemailer with `Auto-Submitted` and `X-Auto-Response-Suppress` headers, and the test outbox stores `html`. Added env config for brand, support address, company name and company address; updated the design doc status.
- Checks: `node --check` on all changed JS; `npx vitest run tests/unit/verification-email.test.js` (9 passed); `npx vitest run tests/integration/resend-verification.test.js` (7 passed); `npm test` (21 files, 316 tests passed); headless Chrome render matches `design/email/verification-email-preview.png` (600 px card, brand band, primary button, fallback link box); the only copy adaptation is the footer's "an account with {brand}" wording so "ERP System" stays grammatical.

### TASK-20261129-2200-auth-resend-verification
- Owner/tool: OpenCode (DeepSeek V4.1 Flash Free)
- Goal: Add `POST /api/v1/auth/resend-verification` with per-IP and per-address rate limiting, API docs and integration tests.
- Scope: `src/modules/auth/auth.service.js`, `src/modules/auth/auth.controller.js`, `src/modules/auth/auth.routes.js`, `src/modules/auth/auth.validation.js`, `src/middlewares/csrf.middleware.js`, `API_ENDPOINTS.md`, `tests/integration/resend-verification.test.js`, `TASKS.md`
- Completed: 2026-11-30T00:05Z
- Result: Public `POST /api/v1/auth/resend-verification` (`{ email }` → identical `200` message for pending, active, disabled and unknown addresses). Only a `pending` account is mailed; `invalidateVerificationTokens()` now runs, so a replacement link retires every earlier token. Two limiters: `AUTH_RATE_LIMIT_MAX` per window per IP and one send per normalised address per minute (capped before validation, `429` + `Retry-After` + `X-RateLimit-*`). Added to the CSRF exemption list and documented in `API_ENDPOINTS.md`. Also corrected one stale `201`→`202` signup assertion in `tests/integration/auth.test.js`.
- Checks: `node --check` on all changed modules; `npx vitest run tests/integration/resend-verification.test.js` (7 passed); `npm test` (20 files, 307 tests passed).

### TASK-20261129-shared-task-reservations
- Owner/tool: Codex
- Goal: Add a shared task reservation process for agents and coding tools.
- Scope: `AGENTS.md`, `TASKS.md`, `.gitignore`
- Completed: 2026-11-29
- Result: Added the reservation protocol and initialized this shared ledger.
- Checks: `git diff --check` passed.
