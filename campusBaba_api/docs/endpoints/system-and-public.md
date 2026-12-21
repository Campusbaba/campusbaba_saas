# System, Health & Public Endpoints

> 13 endpoints · All unauthenticated (no `x-tenant-id` header, use `{{baseUrl}}`). See [Docs Home](../README.md) or [Master Index](../API_ENDPOINTS_INDEX.md).

## 00 - System & Health

| Method | Path | Status | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/health` | `200` | Liveness probe returning server status and ISO timestamp. |
| `GET` | `/ready` | `200` / `503` | Readiness probe reporting persistence health, active plug-and-play drivers (`storage`, `cache`, `queue`, `sms`, `email`, `pdf`, `payments`), feature flags, and queue stats. |

## 01 - Public & Onboarding (`/api/v1/public`)

| Method | Path | Rate Limit | Status | Description |
| :--- | :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/public/plans` | — | `200` | Active SaaS plans, `trialDays`, `baseDomain`, `signupRequiresOtp`, `humanVerificationRequired`. |
| `GET` | `/api/v1/public/tenant/:slug` | — | `200` | Basic public institution info for login page tenant switcher. |
| `GET` | `/api/v1/public/check-subdomain/:slug` | 60 / 60s | `200` | Validates subdomain format (3–30 lowercase chars/digits/hyphens), reserved list, and availability. |
| `POST` | `/api/v1/public/signup/send-otp` | 5 / 1h | `200` | Sends signup OTP to a BD mobile (`01XXXXXXXXX`). Check terminal logs when `SMS_DRIVER=console`. |
| `POST` | `/api/v1/public/signup` | 10 / 1h | `201` | Creates a `trialing` tenant and its Organization SuperAdmin (Master). |
| `GET` | `/api/v1/public/admissions/:slug` | 60 / 60s | `200` | Public admission form options (institution, class levels, open batches). |
| `POST` | `/api/v1/public/admissions/:slug` | 10 / 1h | `201` | Submits an admission application and creates/links a `website` lead. |
| `GET` | `/api/v1/public/verify/:token` | 30 / 60s | `200` | Verifies an issued certificate/document (`<tenant>.<secret>`). |
| `GET` | `/api/v1/public/payments/:gateway/callback` | 60 / 60s | `303` | Browser return URL for GET gateways (e.g. bKash). Query: `tenant`, `ref`, gateway params. |
| `POST` | `/api/v1/public/payments/:gateway/callback` | 60 / 60s | `303` | Browser return URL for POST gateways (e.g. SSLCommerz). Query: `tenant`, `ref`; optional header `x-gateway-signature`. |
| `POST` | `/api/v1/public/payments/:gateway/ipn` | 60 / 60s | `200` | Server-to-server IPN webhook returning JSON. Optional `x-gateway-signature`. Falls back to `body.value_b` (tenant) and `body.tran_id` (ref). |

### Key Request Bodies

- **`POST /api/v1/public/signup/send-otp`:** `{ "phone": "01712345678", "turnstileToken": "" }`
- **`POST /api/v1/public/signup`:**
  ```json
  {
    "account": { "fullName": "Nusrat Jahan", "email": "owner@sunrise-academy.edu.bd", "password": "Password123!", "phone": "01712345678", "otp": "123456" },
    "organization": { "name": "Sunrise Model Academy", "subdomain": "sunrise-academy", "institutionType": "school", "shortName": "SMA", "eiin": "108234", "address": "Uttara Sector 7, Dhaka", "phone": "01712345678" },
    "planCode": "campus_connect",
    "settings": { "academicYearStartMonth": 1, "weekendDays": ["friday", "saturday"], "language": "en", "gradingScheme": "gpa5" },
    "turnstileToken": ""
  }
  ```
  - `institutionType`: `school` | `college` | `madrasa_alia` | `madrasa_qawmi` | `coaching` | `english_medium`.
  - `account.otp` is required when `SIGNUP_REQUIRE_OTP=true`.
- **`POST /api/v1/public/admissions/:slug`:** `{ "studentName", "guardianName", "phone", "email?", "classLevelId?", "batchId?", "previousInstitution?", "message?", "turnstileToken?" }`
- **Online payment `:gateway`:** `bkash` | `sslcommerz` | `nagad` | `aamarpay`.
