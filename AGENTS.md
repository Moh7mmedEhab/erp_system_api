# AGENTS.md

Working notes and multi-agent governance rules for AI models in this repository. Read this before changing code.

## What this is

ERP REST API: Node 22 / JavaScript ES modules / Express 5 / Zod 4 / PostgreSQL (`pg`, no ORM) / bcrypt / server-side sessions. Portfolio & production-ready API.

## Multi-Model Agent Pipeline & Role Map

To ensure maximum code quality, zero regressions, and strict adherence to SOLID, KISS, DRY, and YAGNI principles, agent work in this repository is strictly partitioned across specialized AI models:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PLANNING & GOVERNANCE                           │
│  Hermes Parent & Codex: Architecture Plan, AGENTS.md, Model Mapping     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
         ┌──────────────────────────┴──────────────────────────┐
         ▼                                                     ▼
┌──────────────────────────────┐              ┌──────────────────────────────┐
│  CLAUDE CODE CLI             │              │  OPENCODE (DeepSeek Flash)  │
│  - Core API & Refactoring    │   TOGETHER   │  - OpenAPI/Swagger Specs    │
│  - SOLID/KISS/DRY Compliance │ ──────────── │  - Docker & CI/CD Setup      │
│  - Junior-Friendly Code      │              │  - Real Test Suites (Vitest) │
└────────┬─────────────────────┘              └────────┬─────────────────────┘
         │                                                     │
         └──────────────────────────┬──────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│               QA & VERIFICATION GATE: CODEX (Luna-6 xhigh)            │
│  - Pre-commit code review & security audit                             │
│  - Full Vitest suite & edge-case testing                               │
│  - Verification report before human review & production release       │
└────────────────────────────────────────────────────────────────────────┘
```

### 1. Claude Code CLI (`claude`)
- **Model:** `auto` via FreeLLM API (`effortLevel: xhigh`)
- **Domain:** Core API implementation, modular service refactoring, architecture consistency.
- **Assigned Skills:** `claude-code`, `test-driven-development`
- **Guidelines:** Keep files < 250 lines, functions < 35 lines. Ensure code is clear, beginner/junior friendly, highly readable, and free of unnecessary abstractions.

### 2. OpenCode (`opencode`)
- **Model:** `opencode/deepseek-v4.1-flash-free` (DeepSeek 4.1 Flash)
- **Domain:** OpenAPI 3.0 documentation, Docker containerization, CI/CD pipelines, and writing non-trivial Vitest integration/unit tests.
- **Assigned Skills:** `subagent-driven-development`, `test-driven-development`
- **Guidelines:** Produce real, non-trivial assertions (no dummy self-passing assertions). Ensure zero-dependency installation via Docker.

### 3. Codex CLI (`codex`)
- **Model:** `gpt-6-luna` (Luna-6 with `xhigh` reasoning effort)
- **Domain:** Final QA Tester, Security Auditor, and Pre-Commit Gate.
- **Assigned Skills:** `codex`, `requesting-code-review`, `systematic-debugging`
- **Guidelines:** Act as the final gatekeeper. Execute full test suite, perform static security checks (SQL injection, auth bypass, secret leaks), review diffs, and confirm production readiness before handing over to human review.

## Architecture & Coding Standards
- **Modular & Maintainable:** Small, decoupled single-responsibility files and functions.
- **Design Principles:** SOLID, KISS, DRY, and YAGNI.
- **File & Function Limits:** Files under 250 lines; functions under 35 lines.
- **Code Style:** Plain ES module JavaScript (`.js`), clear naming, zero TypeScript, zero magic numbers.
- **Testing Standard:** Every test must test true logic and database state changes. No empty or self-referential assertions.

## Shared task reservations

This repository may be edited by agents from different tools (Codex, Claude,
Copilot, OpenCode, Antigravity, and others). Before changing files for a user
request, every agent must read the root `TASKS.md` ledger and reserve its scope
there. Do not assume another agent has read this file automatically.

1. Check `TASKS.md` for active reservations before editing.
2. Add a reservation with a unique task ID, agent/tool name, short goal, exact
   files or modules in scope, start time, and status `IN PROGRESS`.
3. Keep reservations narrow. If any planned file overlaps an active reservation,
   coordinate with that owner first or choose a disjoint scope. Shared files
   such as migrations, `database/schema.sql`, `package.json`, lockfiles, and
   project-wide docs must be reserved explicitly.
4. Update the ledger when scope changes or work becomes blocked. When finished,
   mark the reservation `COMPLETED`, record a brief result and checks run, and
   release its file scope. If work is abandoned, mark it `CANCELLED` with a
   short reason rather than deleting its history.
5. Never remove or overwrite another agent's reservation. If a reservation
   appears stale, contact its owner or the user before taking its scope.

Reservations coordinate cooperating tools; they are not a filesystem lock.
When multiple tools work from separate clones or worktrees, sync `TASKS.md`
through the shared branch before beginning overlapping work.

## QA role for Codex

When the user assigns Codex a testing, review, or exploration task, act as the
project's QA agent. Focus on verifying behavior and reporting actionable
findings; do not implement product fixes unless the user asks for fixes too.

- Choose the available workflow that fits the request: `bug-reproduction` for
  reproducing a reported defect, `test-driven-development` and `unit-testing`
  for regression coverage, `api-testing` for endpoint contracts, and
  `exploratory-testing` for structured manual exploration. Use
  `accessibility-testing` or `performance-testing` when those are in scope.
- Use `code-review-and-quality` for requested code or diff reviews. Keep review
  findings separate from test execution results.
- Before testing, read the relevant requirements, routes, validation,
  authorization rules, and existing tests. Use the isolated test database only;
  never point destructive test setup at a development or production database.
- Report each finding with severity, affected behavior, reproduction steps, and
  evidence. Distinguish confirmed failures from risks that could not be tested.
- State exactly which commands ran and their results. Do not claim a test,
  browser check, deployment check, or review passed unless it was performed.
- Record task ownership and file scope in `TASKS.md` under the shared task
  reservation rules above before editing tests or other project files.

## Commands

```bash
npm run dev            # Node watch mode
npm start              # run src/server.js
npm test               # Vitest, serial, real test DB
npm run test:unit
npm run test:integration
npm run db:migrate
npm run db:seed
npm run db:reset       # destructive; test DB only unless ALLOW_DB_RESET=true
node database/build-schema.js      # regenerate database/schema.sql after migrations
```

Always run `npm test` after changes. Run `node --check` on changed JavaScript when a focused syntax check is useful. Never claim checks pass without running them.

## Hard conventions

- **ESM:** every relative import ends in `.js` (`./customers.service.js`).
- **JavaScript:** keep runtime code in `.js` files; do not add TypeScript, declaration files, compiler configs, or type-only modules.
- **Money:** strings only. Use `src/utils/money.js` (`dec`, `multiplyMoney`, `calculateBillTotals`, `toMoneyString`). Never use `number` arithmetic for money.
- **SQL:** parameterized only. Sort columns come from allowlisted `*_SORT_COLUMNS` maps; never interpolate request values.
- **Validation:** Zod `strictObject` for create bodies; query schemas `.extend(paginationQuerySchema)`.
- **RBAC:** `PERMISSION_KEYS` in `src/modules/roles/roles.constants.js` must match `database/seeds/001_rbac.sql` (30 keys). Routes use `authorize('<resource>:<action>')`.
- **Errors:** throw `ApiError` from services; the error middleware normalizes Zod/pg/multer errors. Add pg constraint names to `src/middlewares/error.middleware.js` when introducing new unique/FK constraints.
- **Responses:** use `sendSuccess` / `sendPaginated` / `sendNoContent` from `src/utils/http.js`.
- **Auth:** `authenticate` populates `req.auth` (`customerId`, `email`, `status`, `roles`, `permissions`). Use `requireAuthContext(req)` in controllers.
- **CSRF:** every unsafe authenticated request needs `x-csrf-token`; public auth entrypoints are exempt in `src/middlewares/csrf.middleware.js`.

## Module layout

`src/modules/<domain>/` contains `routes`, `controller`, `service`, `repositories`, `validation`, `errors`, `constants`. Follow the existing layering; do not put SQL in services or business logic in controllers.

Current modules: `auth`, `customers`, `roles`, `employees`, `notes`, `products`, `services`, `bills`.

## Database

- Migrations are ordered and append-only: `database/migrations/001..004`.
- `database/schema.sql` is generated (concatenated migrations). Regenerate it after adding a migration.
- Seeds are idempotent; `database/seed.js` also upserts the bootstrap admin from `SEED_ADMIN_*`, overwriting its name and password hash on every run.
- Test DB: `TEST_DATABASE_URL`, name must contain `test`; `tests/setup/test-database.js` drops `public` and replays migrations + seeds.
- Migration `003` renamed `users` → `customers`, `user_roles` → `customer_roles`, `user_id` → `customer_id`, permission keys `users:*` → `customers:*`, role `user` → `customer`, and added `services`.

## Testing gotchas

- `tests/setup/setup-env.js` must load before app modules; it sets `NODE_ENV=test`, `BCRYPT_ROUNDS=4`, high auth rate limits and `EMAIL_DELIVERY=disabled`.
- Tests run serially (`fileParallelism: false`); each integration file resets the schema in `beforeAll`.
- `tests/setup/test-database.js` refuses to reset a database that is not test-named or not local; `ALLOW_REMOTE_TEST_DATABASE_RESET=true` opts in to an isolated remote test database.
- Use helpers from `tests/setup/helpers.js`: `createAdminSession`, `createStaffSession`, `createTestCustomer`, `loginAs`.
- Supertest agents keep cookies; pass `session.csrfToken` via `x-csrf-token` on mutations.

## Express 5 gotchas

- `req.query` is a prototype getter that re-parses the URL. The validation middleware installs parsed output as an own property; do not mutate `req.query` in place.
- Rejected promises are forwarded automatically, but controllers are still wrapped in `asyncHandler` for Express 4 compatibility.
- `req.params`/`req.body` are replaced by validated values.

## Repository conventions

- Never log passwords, tokens, session ids or hashes.
- Deleting an employee must not destroy financial history (`ON DELETE SET NULL`).
- Notes are soft-deleted (`deleted_at`); all read paths filter it.
- Bill totals are always recalculated server-side; bill items snapshot product name/price.
- Only `draft` bills are editable/deletable; status transitions live in `bills.constants.js`.
- System roles (`admin`, `manager`, `accountant`, `staff`, `customer`) can never be renamed or re-permissioned — the seed re-applies their grants and name-based guards (last-admin check) depend on `admin`. Only `description` is mutable.

## Docs policy

`.gitignore` tracks `README.md`, `API_ENDPOINTS.md`, `AGENTS.md`, and `TASKS.md`; other Markdown files are local working documents. Keep `API_ENDPOINTS.md` and `README.md` in sync with route changes.

Statistics/analytics are intentionally out of scope and marked `UNDONE` in `PROJECT_PROGRESS.md`.
