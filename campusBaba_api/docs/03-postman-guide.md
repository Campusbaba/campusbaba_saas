# 03 — Postman Testing Guide

## 1. Import into Postman

1. Open Postman → click **Import**.
2. Drag in the entire `campusBaba_api/postman/` folder (or pick the two files individually):
   - `CampusBaba_API.postman_collection.json` (423 endpoints)
   - `environments/CampusBaba_API.postman_environment.json`
3. Select **CampusBaba API** in the top-right dropdown.

## 2. First Smoke Test (Tenant Flow)

1. Start the API: `cd campusBaba_api && npm run dev` (listens on `http://localhost:5001`).
2. Run **00 - System & Health → GET Health Check (Liveness)** and **GET Readiness Probe & Active Drivers**.
3. Run **02 - Auth & Invitations → POST Tenant User Login**.
   - Sends `superadmin@demo.campusbaba.com` / `password123` with header `x-tenant-id: demo`.
   - Post-response script auto-saves `accessToken`, `refreshToken`, and `currentUserId`.
4. Run any tenant endpoint. Most `POST` create requests auto-save their returned ID (e.g. `studentId`, `invoiceId`, `batchId`, `leadId`) so subsequent `GET /:id`, `PUT /:id`, and `DELETE /:id` calls work directly.
5. Bulk/generator endpoints (`promotions`, `invoices/generate`, `reminders`, `payables/generate`, `payroll/run`, `comms/send`) default to `dryRun: true` so your first click previews safely.

## 3. Switching Tenant Roles

Update `tenantEmail` (keep `tenantPassword` = `password123`) and re-run **POST Tenant User Login**:

- `superadmin@demo.campusbaba.com` — Organization Master
- `admin@demo.campusbaba.com` — Principal / Admin
- `teacher@demo.campusbaba.com` — Teacher (ABAC-scoped)
- `parent@demo.campusbaba.com` — Guardian (ABAC-scoped)
- `student@demo.campusbaba.com` — Student (ABAC-scoped)

## 4. Testing Platform (SuperAdmin RMS) Endpoints

1. Set `SUPERADMIN_BOOTSTRAP_EMAIL` and `SUPERADMIN_BOOTSTRAP_TOKEN` (12+ chars) in `campusBaba_api/.env.local` and restart the API if needed.
2. Put those into `superAdminEmail` and `superAdminPassword` (**Current Value**) in Postman.
3. Run **03 - Platform (SuperAdmin RMS) → Auth & Account → POST Platform Admin Login**.
   - Postman automatically stores the `httpOnly` `superadmin_token` cookie for `localhost`.
   - All mutating RMS requests already carry `x-campusbaba-csrf: 1`.
   - If `data.restricted` is `"password_change"`, run **POST Change My Platform Password** once first.
   - To use a Bearer token instead, set `superAdminToken` (attached automatically by the folder pre-request script).
4. **POST Impersonate Tenant** saves `impersonationToken` without overwriting `accessToken`; paste it into `accessToken` manually if you want to test as that impersonated session.

## 5. PDF / CSV Downloads & Redirects

- Use **Send and Download** for:
  - `GET /api/v1/fees/receipts/:id/pdf`
  - `GET /api/v1/hr/payslips/:id/pdf`
  - `GET /api/v1/hr/me/payslips/:id/pdf`
  - `GET /api/v1/documents/issued/:id/pdf`
  - `GET /api/v1/bd/materials/:id/view`
  - `GET /api/v1/imports/students/template`
- `GET/POST /api/v1/public/payments/:gateway/callback` returns `303 See Other` — turn off *Automatically follow redirects* in request settings to inspect the redirect URL.
- `POST /api/v1/bd/academics/marksheet-pdf` returns JSON containing `pdfBase64`.

## 6. Subdomain Mode, Staging & Production

- When `TENANT_RESOLUTION=host` (production default), `tenantBaseUrl` must include the tenant subdomain (e.g. `https://acme.campusbaba.com`) and `tenantSlug` must match (`acme`).
- Public and SuperAdmin requests target `baseUrl` and omit `x-tenant-id`.
- Never commit exported environments containing real passwords or tokens.

## 7. Optional Newman CLI Run

```bash
npx newman run postman/CampusBaba_API.postman_collection.json \
  -e postman/environments/CampusBaba_API.postman_environment.json \
  --folder "00 - System & Health"
```
