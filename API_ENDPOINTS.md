# API Endpoints

Base URL: `http://localhost:4000/api/v1`

All request and response bodies are JSON unless stated otherwise.

---

## Conventions

### Success envelope

```json
{ "success": true, "data": { } }
```

Paginated lists put the items in `data` and pagination in `meta`:

```json
{
  "success": true,
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Error envelope

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "email", "message": "Invalid email address" }]
  }
}
```

Codes: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `CSRF_FAILED`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`.

### Pagination and sorting

Every list endpoint accepts:

| Parameter | Default | Notes |
| --- | --- | --- |
| `page` | `1` | ≥ 1 |
| `limit` | `20` | 1–100 |
| `sort_by` | module-specific | Allowlisted per module |
| `sort_order` | `desc` | `asc` \| `desc` |

### Money and dates

- Money is a **string** with at most 2 decimal places, e.g. `"1500.00"`.
- Quantities are strings with at most 3 decimal places.
- Dates are `YYYY-MM-DD`; timestamps are ISO-8601 UTC strings.

### Authentication and CSRF

1. `POST /auth/login` sets the `erp.sid` cookie and returns `csrf_token`.
2. Send the cookie on every request.
3. Send `x-csrf-token: <csrf_token>` on every `POST`/`PUT`/`PATCH`/`DELETE` to an authenticated route (including `logout` and `change-password`).
4. Public credential/verification endpoints are exempt: `signup`, `login`, `verify-email`, `resend-verification`, `forgot-password`, `forgot-password/verify`, `reset-password`.

Sessions are stored server-side in PostgreSQL; the raw session id is never stored (only its SHA-256 hash).

---

## Authentication

| Method | Path | Auth | Rate limited | Description |
| --- | --- | --- | --- | --- |
| POST | `/auth/signup` | — | yes | Create a `pending` account with the `customer` role |
| POST | `/auth/verify-email` | — | yes | Activate an account with a single-use token |
| POST | `/auth/resend-verification` | — | yes | Send a new verification link to a pending account |
| POST | `/auth/login` | — | yes | Authenticate and start a session |
| POST | `/auth/logout` | session + CSRF | — | Destroy the session |
| GET | `/auth/me` | session | — | Current account with effective permissions |
| GET | `/auth/csrf` | session | — | Fetch/rotate the CSRF token |
| POST | `/auth/forgot-password` | — | yes | Request a reset token |
| POST | `/auth/forgot-password/verify` | — | yes | Check a reset token without consuming it |
| POST | `/auth/reset-password` | — | yes | Consume the token and set a new password |
| POST | `/auth/change-password` | session + CSRF | — | Change password (revokes all sessions) |
| GET | `/auth/login-history` | session | — | Own history; all history with `audit:read` |

### `POST /auth/signup`

```json
{ "name": "Jane Doe", "email": "jane@example.com", "password": "Str0ngPassword!" }
```

`202` → `{ "message": "If signup is available, verification instructions will be sent." }`

Signup responses are identical for new and already-registered addresses. Verification links are delivered out of band and are never returned by the API.
Passwords must be at least 12 characters and include upper and lowercase letters, a digit, and a symbol. Common compromised password patterns are rejected.

### `POST /auth/resend-verification`

```json
{ "email": "jane@example.com" }
```

`200` → `{ "message": "If that address is waiting for verification, a new link has been sent." }`

- Only a `pending` account receives mail. Unknown, `active` and `disabled` addresses take the same silent path and get the **same** `200` body, so the endpoint cannot be used to enumerate accounts.
- Issuing a link invalidates every earlier verification token for that account: the previous link stops working immediately.
- The new token uses `EMAIL_VERIFICATION_TTL_MINUTES` (default 60 minutes) and is single-use, like the signup token.
- Rate limited twice: `AUTH_RATE_LIMIT_MAX` per `AUTH_RATE_LIMIT_WINDOW_MINUTES` per IP, **and** one message per address per minute regardless of IP, so the endpoint cannot be used to flood a third party's inbox. The second limit answers `429` with `Retry-After` and `X-RateLimit-*` headers. In production the counters are stored in PostgreSQL, so the limits survive restarts and are shared by every instance.
- Exempt from CSRF: a pending account cannot hold a session yet.

### `POST /auth/login`

```json
{ "email": "jane@example.com", "password": "Str0ngPassword!" }
```

`200` → `{ "customer": { ..., "permissions": [] }, "csrf_token": "..." }`

Failure reasons (`401`/`403`): wrong password, unknown email (generic message), unverified account, disabled account. Every attempt is written to `login_audit_logs` without credentials.

### `GET /auth/login-history`

Query: `page`, `limit`, `customer_id` (requires `audit:read`), `success` (`true`\|`false`).

---

## Customers

Account administration. Self-service routes are always available to the authenticated customer.

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/customers/me` | session | Own profile |
| PATCH | `/customers/me/profile` | session + CSRF | Update own name and/or profile image |
| GET | `/customers` | `customers:read` | List customers |
| POST | `/customers` | `customers:create` | Create a customer |
| GET | `/customers/:id` | `customers:read` | Get one |
| PATCH | `/customers/:id` | `customers:update` | Update |
| DELETE | `/customers/:id` | `customers:delete` | Delete |

### Create/update payload

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "Str0ngPassword!",
  "status": "active",
  "employee_id": null,
  "roles": ["customer"]
}
```

- `password` is required on create and never accepted on update.
- `status`: `pending` \| `active` \| `disabled`. Disabling or deleting revokes all sessions.
- `roles`: role names, 1–10 entries, must exist. Assigning roles requires `roles:assign` (or the `admin` role), and an actor can never grant a role with permissions they do not hold themselves.
- A customer cannot change their own roles/status or delete themselves.
- The last remaining `admin` cannot be demoted or deleted.
- `PATCH /customers/me/profile` accepts JSON `{ "name": "..." }` or `multipart/form-data` with a `profile_image` file (JPEG/PNG/WebP, max `MAX_IMAGE_SIZE_MB`).

List filters: `q` (name/email), `status`, `role`.
Sort keys: `name`, `email`, `status`, `created_at`, `updated_at`.

---

## Roles and permissions

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/roles/permissions` | `roles:read` | Permission catalog |
| GET | `/roles` | `roles:read` | List roles |
| POST | `/roles` | `roles:create` | Create a role |
| GET | `/roles/:id` | `roles:read` | Get one |
| PATCH | `/roles/:id` | `roles:update` | Update name/description/permissions |
| DELETE | `/roles/:id` | `roles:delete` | Delete an unused, non-system role |

```json
{ "name": "auditor", "description": "Read-only audit", "permissions": ["audit:read"] }
```

- Role names: lowercase slug, 2–50 chars.
- Permission keys must exist in the catalog.
- System roles (`admin`, `manager`, `accountant`, `staff`, `customer`) cannot be deleted, renamed or re-permissioned; only their description can change. Use a custom role for anything else.
- Roles still assigned to customers cannot be deleted.

### Permission catalog (30 keys)

`customers:{read,create,update,delete}`, `roles:{read,create,update,delete,assign}`, `employees:{read,create,update,delete}`, `notes:{read,create,update,delete}`, `products:{read,create,update,delete}`, `services:{read,create,update,delete}`, `bills:{read,create,update,delete}`, `audit:read`.

`roles:assign` is required to change a customer's role list; the `admin` role implies it.

| Role | Scope |
| --- | --- |
| `admin` | Every permission |
| `manager` | All operational modules + audit; no customer/role administration |
| `accountant` | Employees (read), notes, products (read), services (read), bills |
| `staff` | Read-only: employees, notes, products, services, bills |
| `customer` | No administrative permissions (self-service only) |

---

## Employees

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/employees` | `employees:read` |
| POST | `/employees` | `employees:create` |
| GET | `/employees/:id` | `employees:read` |
| PATCH | `/employees/:id` | `employees:update` |
| DELETE | `/employees/:id` | `employees:delete` |

```json
{
  "name": "Ali Hassan",
  "phone": "+201234567890",
  "email": "ali@example.com",
  "salary": "8500.50",
  "contract_since": "2024-01-15"
}
```

- `contract_since` cannot be in the future.
- Email is unique (case-insensitive).
- Deleting an employee sets `notes.employee_id` and `customers.employee_id` to `NULL`; history is preserved.

List filters: `q` (name), `email`, `contract_from`, `contract_to`.
Sort keys: `name`, `salary`, `contract_since`, `created_at`, `updated_at`.

---

## Notes (financial transactions)

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/notes` | `notes:read` |
| POST | `/notes` | `notes:create` |
| GET | `/notes/:id` | `notes:read` |
| PATCH | `/notes/:id` | `notes:update` |
| DELETE | `/notes/:id` | `notes:delete` |

```json
{
  "type": "expense",
  "title": "Electricity bill",
  "description": "October invoice",
  "category": "utilities",
  "amount": "1500.00",
  "currency": "EGP",
  "employee_id": "uuid-or-omitted",
  "transaction_date": "2026-11-29"
}
```

- `type`: `income` \| `expense`; `amount` > 0; `category` is a lowercase slug.
- `created_by` is taken from the session and cannot be supplied.
- `DELETE` is a **soft delete**: the row stays with `deleted_at` set and disappears from all reads.

List filters: `type`, `category`, `employee_id`, `date_from`, `date_to`, `q` (title/description).
Sort keys: `transaction_date`, `created_at`, `updated_at`, `amount`, `title`.

---

## Products

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/products` | `products:read` |
| POST | `/products` | `products:create` |
| GET | `/products/:id` | `products:read` |
| PATCH | `/products/:id` | `products:update` |
| DELETE | `/products/:id` | `products:delete` |

```json
{
  "name": "Laser toner",
  "sku": "toner-01",
  "description": "HP 26A",
  "unit_price": "250.75",
  "currency": "EGP",
  "is_active": true
}
```

- `sku` is uppercased and unique (`A-Z0-9._-`, 2–64 chars).
- Bill items keep their own snapshot, so deleting/renaming a product never rewrites issued history.

List filters: `q` (name/SKU), `sku`, `is_active`, `currency`.
Sort keys: `name`, `sku`, `unit_price`, `created_at`, `updated_at`.

---

## Services

Maintenance and other billable services.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/services` | `services:read` |
| POST | `/services` | `services:create` |
| GET | `/services/:id` | `services:read` |
| PATCH | `/services/:id` | `services:update` |
| DELETE | `/services/:id` | `services:delete` |

```json
{
  "name": "AC maintenance",
  "code": "maint-ac-01",
  "description": "Quarterly HVAC service",
  "category": "maintenance",
  "unit_price": "350.00",
  "currency": "EGP",
  "is_active": true
}
```

- `category`: `maintenance` \| `other`.
- `code` is uppercased and unique (`A-Z0-9._-`, 2–64 chars).
- Services can be billed as free-text bill lines (`product_name` + `unit_price`); bill items do not reference the services table yet.

List filters: `q` (name/code), `code`, `category`, `is_active`, `currency`.
Sort keys: `name`, `code`, `category`, `unit_price`, `created_at`, `updated_at`.

---

## Bills

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/bills` | `bills:read` |
| POST | `/bills` | `bills:create` |
| GET | `/bills/:id` | `bills:read` |
| PUT | `/bills/:id` | `bills:update` |
| PATCH | `/bills/:id/status` | `bills:update` |
| DELETE | `/bills/:id` | `bills:delete` |

### Create/update payload

```json
{
  "type": "sales",
  "counterparty_name": "Acme Corp",
  "issue_date": "2026-11-29",
  "due_date": "2026-12-15",
  "currency": "EGP",
  "tax_rate": "14",
  "discount_amount": "10.00",
  "notes": "November contract",
  "items": [
    { "product_id": "uuid", "quantity": "3" },
    { "product_name": "Service fee", "quantity": "1", "unit_price": "100.00" }
  ]
}
```

- `type`: `sales` \| `purchase`.
- Each item requires `product_id` **or** `product_name`; `unit_price` is optional when a product is referenced.
- Product name and price are snapshotted at creation; `line_total`, `subtotal`, `tax_amount`, `discount_amount` and `total_amount` are always calculated on the server with `decimal.js`.
- `due_date` cannot precede `issue_date`; the discount cannot exceed subtotal + tax.
- Inactive or unknown products are rejected.
- Bill numbers come from a PostgreSQL sequence (`BILL-000001`).
- `PUT` replaces the bill and all its items and is only allowed while `draft`.

### Status transitions

```text
draft ──► issued ──► paid
  │          │
  └──────────┴──────► cancelled
```

| Status | Meaning |
| --- | --- |
| `draft` | Editable; no financial effect |
| `issued` | Finalized; items and totals frozen |
| `paid` | Settled; terminal |
| `cancelled` | Void; terminal |

Only `draft` bills can be deleted; cancel issued/paid bills instead.

List filters: `status`, `type`, `date_from`, `date_to`, `q` (bill number/counterparty).
Sort keys: `bill_number`, `issue_date`, `total_amount`, `created_at`, `updated_at`.

---

## Health

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Liveness only; does not query or expose database status (mounted at the server root, not under `/api/v1`) |
