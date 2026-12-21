# 01 — Getting Started

## Base URLs & Environments

| Environment | Platform / Public (`baseUrl`) | Tenant (`tenantBaseUrl`) | Tenant Resolution |
| :--- | :--- | :--- | :--- |
| Local (header) | `http://localhost:5001` | `http://localhost:5001` | `x-tenant-id: demo` (`TENANT_RESOLUTION=host_or_header`) |
| Local (subdomain) | `http://localhost:5001` | `http://demo.localhost:5001` | `Host` subdomain (+ matching `x-tenant-id`) |
| Staging | `https://api.staging.campusbaba.com` | `https://<slug>.staging.campusbaba.com` | `Host` subdomain |
| Production | `https://api.campusbaba.com` | `https://<slug>.campusbaba.com` | `Host` subdomain (`TENANT_RESOLUTION=host`) |

- Health probes live at the server root: `GET /health` and `GET /ready`.
- All API routes are prefixed with `/api/v1`.

## Running the API Locally

```bash
cd campusBaba_api
cp .env.example .env.local   # fill secrets + optional SUPERADMIN_BOOTSTRAP_EMAIL / TOKEN
npm install
npm run dev                  # starts on PORT=5001 with embedded PGlite by default
```

## Multi-Tenancy (`tenantResolver`)

All routes except `/health`, `/ready`, `/api/v1/public/*`, and `/api/v1/superadmin/*` run behind `tenantResolver`:

1. **Subdomain first:** Extracts `<slug>` from `x-forwarded-host` / `host` (`<slug>.campusbaba.com` or `<slug>.localhost`).
2. **Anti-spoofing guard:** If both a subdomain `Host` and `x-tenant-id` header are sent and do not match, the request is rejected with `403`.
3. **Strict host mode:** When `TENANT_RESOLUTION=host` (default in production), `x-tenant-id` alone is rejected (`400`); callers must hit `https://<slug>.<APP_BASE_DOMAIN>`.
4. **Reserved subdomains:** `www`, `app`, `api`, `admin`, `rms`, `mail`, `support`, `status` return `400` on tenant routes.
5. **Lifecycle block:** `inactive`, `suspended`, and `purged` tenants are blocked with `403`.
6. **RLS binding:** Every tenant request runs inside PostgreSQL `SET LOCAL app.current_tenant` (`RlsTenantStore`).

## Subscription Gate (`402`)

When a tenant's trial or paid period expires (`subscriptionStatus: "past_due"`), most tenant routes return `402` (`code: "SUBSCRIPTION_EXPIRED"`). Only `/api/v1/auth/*`, `/api/v1/billing/*`, and `GET /api/v1/governance/*` remain reachable so admins can sign in and submit a renewal payment.

## Response & Error Envelopes

- **Success (Phase C modules):** `{ "success": true, "data": ..., "pagination": { "page": 1, "limit": 50, "total": 1, "pages": 1 } }` (query: `page`, `limit` up to 200).
- **Success (Legacy ERP modules):** `{ "success": true, "data": ..., "pagination": { "currentPage": 1, "totalPages": 1, "totalItems": 1, "itemsPerPage": 10, "hasNextPage": false, "hasPrevPage": false } }` (query: `page`, `limit`, `sortBy`, `sortOrder`).
- **Validation error (`400`):** `{ "success": false, "message": "Validation failed", "errors": [{ "path": "body.email", "message": "..." }] }` (or inline `AppError` `{ "success": false, "message": "..." }`).
- **Unexpected error (`500`):** `{ "success": false, "message": "Something went wrong. Please try again.", "errorId": "..." }`.

Common status codes: `400` bad request/validation, `401` unauthenticated, `402` subscription expired, `403` forbidden / cross-tenant / CSRF / disabled feature flag, `404` not found, `409` conflict, `423` account locked, `429` rate-limited, `502` upstream gateway failure.

## Data Conventions

- **Currency:** BDT (2 decimal places).
- **Dates / times:** `YYYY-MM-DD`, periods `YYYY-MM`, times `HH:MM` (24-hour). Timezone: `Asia/Dhaka`.
- **Phones:** Bangladeshi mobile numbers (`01XXXXXXXXX` / `+8801XXXXXXXXX`).
- **Field casing:** Legacy & most Phase C modules use `camelCase`; `/api/v1/operations/{transport,hostel,library}` uses `snake_case` (shared with `/api/v1/bd` tables).
- **Uploads & CSV:** `/api/v1/bd/files/upload-direct` and `/api/v1/bd/materials` take JSON with `base64Content` (not `multipart/form-data`) with magic-byte MIME verification. `POST /api/v1/imports/students/validate` takes JSON `{ "csv": "..." }`.

## Seeded Development Data (Non-Production Only)

On a fresh non-production database, `src/seed/bdArchetypeSeeds.ts` seeds 5 tenants: `demo`, `dhakamodel`, `chittagongcollege`, `darululoom`, and `udvashbatch`.

Demo accounts in every seeded tenant (password: `password123`, **dev only**):

| Role | Email | Profile ID (`<slug>`) |
| :--- | :--- | :--- |
| `superadmin` (Org Master) | `superadmin@demo.campusbaba.com` (also `superadmin@<slug>.campusbaba.com`) | `sadm-1-<slug>` |
| `admin` | `admin@demo.campusbaba.com` | `emp-admin-<slug>` |
| `teacher` | `teacher@demo.campusbaba.com` | `tch-1-<slug>` |
| `parent` | `parent@demo.campusbaba.com` | `par-1-<slug>` |
| `student` | `student@demo.campusbaba.com` | `stu-1-<slug>` |

Seeded academic IDs for `demo`: `dept-sci-demo`, `crs-ssc-demo`, `cls-10a-demo` (`Class 10 - Section Padma`).
