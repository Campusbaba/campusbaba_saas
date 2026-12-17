# CampusBaba API — Postman Collection & Environment

## Files

| File | Description |
| :--- | :--- |
| `CampusBaba_API.postman_collection.json` | Postman Collection v2.1.0 containing all **423** mounted endpoints across 22 numbered folders |
| `environments/CampusBaba_API.postman_environment.json` | Single Postman environment (defaults to local `http://localhost:5001`, `tenantSlug: demo`, seeded dev IDs & dev-only password `password123`; update `baseUrl`, `tenantBaseUrl`, and `tenantSlug` for subdomain/staging/production) |

## Quick Start

1. Open Postman, click **Import**, and drag this entire `postman/` folder in.
2. Select **CampusBaba API** in the top-right environment dropdown.
3. Run `00 - System & Health → GET Health Check (Liveness)`.
4. Run `02 - Auth & Invitations → POST Tenant User Login` (auto-saves `accessToken` and `refreshToken`).
5. For RMS endpoints, enter `superAdminEmail` / `superAdminPassword` (from `.env.local` bootstrap values) and run `03 - Platform (SuperAdmin RMS) → Auth & Account → POST Platform Admin Login`.

See [`../docs/03-postman-guide.md`](../docs/03-postman-guide.md) for the full guide and [`../docs/README.md`](../docs/README.md) for complete API docs.

> **Security:** Never commit exported Postman environments containing real staging or production passwords/tokens.
