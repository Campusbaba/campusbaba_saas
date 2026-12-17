# CampusBaba — Fixed Issues & Threat Remediation Report

> Companion to [07 — System Review & Gap Analysis](07-system-review-gap-analysis-and-rms-admin-pipeline.md).
> Each fix below references the finding ID from doc 07 (P0-A … P2-6), the files that changed, and how it is verified.
> Status: **Phase A (fix all P0/P1 issues and threats) complete.** The test suite runs 54 tests and all pass (32 legacy + 22 new security and persistence tests).

---

## Contents

1. [Summary](#1-summary)
2. [P0 fixes](#2-p0-fixes)
3. [P1 / P2 fixes](#3-p1--p2-fixes)
4. [Additional vulnerabilities found and fixed during remediation](#4-additional-vulnerabilities-found-and-fixed-during-remediation)
5. [Threat model: before and after](#5-threat-model-before-and-after)
6. [Verification evidence](#6-verification-evidence)
7. [Configuration and operations changes](#7-configuration-and-operations-changes)
8. [Breaking changes for clients](#8-breaking-changes-for-clients)
9. [Known limitations and remaining work](#9-known-limitations-and-remaining-work)

---

## 1. Summary

| Area | Before | After |
|---|---|---|
| Persistence | In-memory Maps; Postgres only pinged with `SELECT 1`. Restart = data loss. | Write-through durable store on **PostgreSQL** (production) or **PGlite** (embedded Postgres, development), with FORCE row-level security per tenant and an append-only audit table. |
| Route authorization | 15 of 22 route files had no `authorize()`. | All **201 routes** declare a permission or are explicitly public. A CI guard (`npm run verify:authz`) fails the build otherwise. |
| Ownership scoping | None: any student or parent could read every record. | Attribute-based scope (staff / teacher-assigned / self / linked children) enforced in controllers, with role-specific response shapes. |
| Platform (RMS) auth | Same JWT secret as tenants; token in `localStorage`; no MFA; single all-powerful role. | Separate secret and audience; httpOnly cookie plus CSRF header; TOTP MFA; lockout; 6 least-privilege staff roles; server-side revocation. |
| Tenant auth | No password reset; IP-only rate limit. | OTP password reset (SMS/email), per-account lockout, session revocation on password change. |
| Signup abuse | Rate limit only. | Phone OTP (`SIGNUP_REQUIRE_OTP`, on by default) plus Cloudflare Turnstile. |
| Integrations | SMS, payments and PDF were fakes. | Real BulkSMSBD / Alpha / SSL Wireless SMS, bKash Tokenized and SSLCommerz v4 adapters, valid PDF output (basic) or Chromium via Gotenberg, Resend email. |
| Destructive ops | Purge with `force=true` by one person. | Four-eyes approval queue: the requester cannot approve their own request. |
| Impersonation | Full admin token. | Read-only by default; write mode needs a dedicated permission; banner in the tenant UI. |
| Audit | Platform routes only, path-based. | Semantic events (`payment.voided`, `attendance.corrected`, `platform.mfa_enabled`, …) plus automatic audit of every tenant mutation, persisted append-only. |

---

## 2. P0 fixes

### P0-A — Persistence was entirely in memory ✅ Fixed

**Design: write-through durable store.** The existing synchronous services keep their in-process collections, so behaviour is unchanged. A new `DurabilityService` makes them durable:

1. **Boot:** platform collections (tenants, plans, admins, billing, governance, refresh tokens, encrypted provider credentials, approvals, notices) are hydrated. Then each tenant's rows are loaded **inside that tenant's RLS context**.
2. **Change capture:** the tenant store records inserts, updates and deletes, plus rows that reads hand out (to catch in-place mutation). Changes are diffed by SHA-1 so unchanged rows are not rewritten. Platform collections are diffed by snapshot hash. Audit entries drain append-only.
3. **Flush:** after **every mutating request**, the response is held until the commit succeeds (acknowledge-after-commit). The API returns `503 PERSISTENCE_UNAVAILABLE` if the database rejects the write. A 2-second background flush covers scheduled jobs.
4. **Drivers** (`DB_DRIVER`): `postgres` (required in production), `pglite` (development default, real Postgres compiled to WASM, data in `./.data/pglite`), `memory` (tests only; refused at boot outside tests).

**Schema (runtime migration `0002_document_store`):**

```sql
tenant_records(tenant_id, table_name, id, data jsonb)   -- FORCE RLS
  policy: tenant_id = NULLIF(current_setting('app.current_tenant', true), '')
platform_records(collection, id, data jsonb)
audit_events(...)                                       -- BEFORE UPDATE OR DELETE trigger raises 'append-only'
```

Each tenant transaction runs `SET LOCAL ROLE <DB_RLS_ROLE>` (`NOLOGIN NOBYPASSRLS`) plus `set_config('app.current_tenant', $1, true)`. Migrations can run under a separate admin URL (`DATABASE_ADMIN_URL`).

**Files:** `src/ports/PersistencePort.ts`, `src/application/services/DurabilityService.ts`, `src/infrastructure/persistence/{createPersistence.ts, memory/MemoryPersistenceAdapter.ts, postgres/PostgresPersistenceAdapter.ts, postgres/SqlClient.ts, postgres/runtimeMigrations.ts}`, `src/shared/durableMap.ts`, `src/middlewares/durability.ts`, `src/config/database.ts`, `src/server.ts` (graceful shutdown).

**Verified by** `tests/persistence.pglite.test.ts`:
- Restart restore across two tenants that share the same ids, including in-place mutation capture, date revival, deletes and audit.
- At SQL level: a cross-tenant insert is blocked by RLS, a query without tenant context returns 0 rows, and `UPDATE`/`DELETE` on `audit_events` is rejected.

`/ready` now reports persistence status and returns `503 degraded` if the store is inactive or erroring.

### P0-B — Most routes had no permission check ✅ Fixed

- Every route in attendance, classroom, course, department, employee, exam, expense, notice, parent, routine, teacher, dashboard, report and billing now carries `authorize(PERMISSIONS.X)`.
- New fine-grained permissions:
  - Attendance and staff: `ATTENDANCE_EDIT`, `STAFF_ATTENDANCE_MANAGE`.
  - Results: `MARKS_EDIT_PUBLISHED`.
  - Fees: `FEES_STRUCTURE_MANAGE`, `FEES_COLLECT`, `FEES_WAIVE`, `FEES_VOID`.
  - Admin and operations: `DASHBOARD_ADMIN_READ`, `PAYROLL_*`, `LEAVE_*`, `ADMISSIONS_*`, `IMPORT_RUN`, `DOCUMENTS_ISSUE`, `BRANCHES_MANAGE`, `SETTINGS_MANAGE`, `BILLING_SUBSCRIPTION_MANAGE`, `AUDIT_READ`, `SUPPORT_TICKETS`, `SESSIONS_MANAGE`, `STUDENTS_PROMOTE`.
- The typo permission `PLATFORM_PLICES_MANAGE` was removed.
- New tenant roles: `accountant`, `exam_controller`, `counsellor`, `librarian`, `hr_manager`.
- Saved role matrices automatically receive permissions introduced after they were saved (`knownPermissions` merge), so upgrades don't silently lock users out.
- **CI guard** `scripts/check-route-authz.ts` (`npm run verify:authz`, also part of `verify:all` and the test suite). It fails when:
  - a tenant route lacks `authorize(...)` or a platform route lacks `can(...)`, unless the route is in the explicit public allowlist;
  - a tenant router is not mounted behind `authenticate`;
  - the platform router does not install `requireSuperAdmin`.

**Files:** `src/routes/*.ts`, `src/domain/rbac/Permissions.ts`, `scripts/check-route-authz.ts`.

### P0-C — No ownership / attribute-based scoping ✅ Fixed

`src/middlewares/accessScope.ts` resolves a per-request scope, cached on the request:

| Role | Scope |
|---|---|
| Staff roles | Whole tenant |
| Teacher | Classes and batches they teach: class teacher, routine `teacherId`, `subject_allocations`, batch `teacherId`. An unassigned teacher falls back to a read-only tenant view. |
| Student | Self |
| Guardian | Linked children (`students.parentId` **or** `student_guardians`) |

Applied in:

| Controller | Enforcement |
|---|---|
| `studentController` | Lists filtered to scope; `GET /:id` checks access; non-staff get a limited field set; stats are staff-only; protected fields (`studentId`) cannot be overwritten. |
| `paymentController` | Lists and by-student/by-id reads scoped. `stats` and `enrollments` are staff-only. |
| `attendanceController` | Teachers write only for assigned classes. Every student in a register must belong to that class. Teachers can edit for 3 days; older changes need `ATTENDANCE_EDIT`. No future dates. Reads are scoped. Class registers are hidden from students and guardians. Re-submitting a register updates rows instead of duplicating them. |
| `examController` | Teachers see exams for their classes. Students and guardians see marks **only for published exams** and only their own children's. |
| `parentController` | A guardian sees only themselves. Teachers and students see contact-only views of related guardians. Only staff or the guardian may update the guardian profile. Delete is blocked while students are linked (`?force=true` to override, audited). |
| `noticeController` | Audience filtering per role. Non-staff see published notices only. Teachers may address only student/parent/teacher audiences and edit or delete only their own notices. The author is set server-side. |
| `teacherController` | Non-staff get a directory view (no salary, NID, address, bank details). |
| `bdModulesController` | Guardian MFS listing is limited to linked children; a `?studentId` from another family returns 403. MFS submission checks the student. MCQ answer keys go only to staff and teachers. Submissions are scoped. |
| `governanceController` (`/my-config`) | Every user gets their own permissions and feature flags; the full role matrix and security settings go only to `USERS_MANAGE` holders. |

### P0-D — Integrations were simulated ✅ Fixed (adapters real; see §9 for webhooks)

| Port | New adapter | Notes |
|---|---|---|
| `SmsPort` | `BulkSmsBdAdapter`, `AlphaSmsAdapter`, `SslWirelessSmsAdapter` (`src/infrastructure/sms/sms.adapters.ts`) | Real REST calls; BTRC rules (MSISDN normalisation to `8801XXXXXXXXX`, sender-ID validation, promotional window, GSM-7/UCS-2 segment maths) run before dispatch. Production refuses `SMS_DRIVER=console`. Contract tests use an injected fake HTTP layer. |
| `PaymentGatewayPort` | `BkashTokenizedGatewayAdapter`, `SslCommerzGatewayAdapter` (`src/infrastructure/payments/gateways.ts`) | bKash: grant → create (mode 0011) → execute, with query fallback → search → refund. SSLCommerz v4: session → validation API checking `tran_id`, BDT currency and amount → refund. The simulated adapter is used only outside production when no credentials are set. Tenant credentials are validated when saved (`appKey/appSecret/username/password`, `storeId/storePassword`, SMS `apiKey`). |
| `PdfPort` | `BasicPdfAdapter`, `GotenbergPdfAdapter` (`src/infrastructure/pdf/pdf.adapters.ts`) | `basic` writes a standards-compliant PDF 1.4 (xref, Helvetica, multi-page, A4/thermal/ID-card sizes) with no dependencies. `gotenberg` renders full HTML/CSS in headless Chromium with correct Bangla shaping. The fake `NotoBengaliPdfAdapter` was removed. |
| `EmailPort` | `ResendEmailAdapter` (`src/infrastructure/email/email.adapters.ts`) | `EMAIL_DRIVER=resend` + `RESEND_API_KEY` (checked in production). |

**SMS wallet:** `src/application/modules/notifications.ts`.
- Checks credits **before** dispatch and throws `InsufficientSmsCreditsError` so nothing is sent.
- Debits the actual segment count after the gateway accepts, writing a row to `sms_credit_ledger` (delta, balance after, reason, actor).
- Logs every attempt to `sms_logs`, including failures.
- The manual `POST /bd/sms/send` path previously checked credits *after* sending and never debited; it now uses the real balance and debits it.

### P0-E — Authentication gaps ✅ Fixed

| # | Gap | Fix |
|---|---|---|
| 1 | Same secret for platform and tenant tokens | Platform tokens are signed with `PLATFORM_JWT_SECRET` (production requires ≥32 chars and a value different from the tenant secret), carry `aud=campusbaba-platform`, `iss=campusbaba-api`, `typ=platform`, and are verified with an `HS256` pin. A tenant token or a forged `role:"superadmin"` token is rejected with 401 (tested). |
| 2 | No password reset | Tenant: `POST /auth/forgot-password` + `POST /auth/reset-password`. 6-digit code by SMS (profile mobile) and email. Codes are stored as HMAC-SHA256 keyed with the app key, expire in 10 minutes, allow 5 attempts, are single-use, and supersede older codes. The response is identical whether or not the account exists. All refresh tokens are revoked on reset. UI page: `/forgot-password`. Platform: owners reset staff passwords, which forces a change at next sign-in. |
| 3 | No MFA for RMS | RFC 6238 TOTP (`src/infrastructure/security/totp.ts`, no third-party dependency). The secret is encrypted with AES-256-GCM. Enrolment is confirmed by a valid code; replay protection uses the last accepted time-step. MFA is **mandatory in production** (or via the policy flag `requirePlatformMfa`): un-enrolled staff get a session restricted to `/me` and `/mfa/*`. Disabling needs password plus code and is refused when MFA is mandatory. |
| 4 | RMS token in `localStorage` | The RMS no longer stores tokens. The session is the API's httpOnly cookie (`SameSite=Lax`, `Secure` in production, 8 h). Mutating cookie requests must carry `X-CampusBaba-CSRF: 1`, a custom header that forces a CORS preflight. In production, cookie calls must come from an explicitly allow-listed console origin. The login response no longer contains the token. |
| 5 | Impersonation = full admin | Tokens carry `impersonationMode`. **Read-only by default:** the tenant API rejects any non-GET with `IMPERSONATION_READ_ONLY`. Write mode requires `platform:impersonate:write` (owner only). The RMS opens the tenant portal at `/support-session#tenant=…&token=…`; the token sits in the URL fragment, which never reaches servers or logs, and is removed from the address bar. A sticky banner shows while the session lasts. Start is audited with reason and mode, and every request is audited with `impersonatedByAdminId`. |
| 6 | IP-only rate limiting | Per-account lockout. Platform: 5 failures → 15 min (password and MFA failures both count). Tenant: 10 failures → 15 min. Unknown emails run a decoy bcrypt compare to equalise timing. Platform login limit tightened to 10/min/IP; password, MFA and reset endpoints have their own limits. |

Also:
- **Server-side revocation** for platform sessions via `tokenVersion`. Logout, password change, MFA change, role change and deactivation bump it, so stolen tokens die immediately.
- Each request re-checks that the admin still exists and is active.

### P0-F — Self-service signup had no verification ✅ Fixed

- `POST /public/signup/send-otp` (5/h/IP) sends a 6-digit code to a Bangladeshi mobile through the platform SMS adapter.
- `POST /public/signup` requires that code when `SIGNUP_REQUIRE_OTP=true` (the default; tests set it false).
- **Cloudflare Turnstile** is verified server-side on both endpoints when `TURNSTILE_SECRET_KEY` is set.
- Signup passwords must have ≥8 characters with letters and digits.

---

## 3. P1 / P2 fixes

| ID | Status | Fix |
|---|---|---|
| P1-6 | ✅ (by P0-A) | One source of truth: the durable store backs all reads. |
| P1-8 | ✅ | Class transfer moves the enrollment counter (with a capacity check on the target class). Delete decrements by the stored class id. Deleting a class with active students is blocked (409). |
| P1-10 | ✅ | Four-eyes approvals (`PlatformApprovalService`): `DELETE /superadmin/tenants/:id` returns **202** with an `approvalId`. A second admin holding `platform:tenants:purge:approve` approves at `POST /superadmin/approvals/:id/decision`. Self-approval is refused. Requests expire after 72 h and are deduplicated per target. The executor runs on approval and its result or error is stored. RMS pages: **Approvals**; purge buttons now create requests. |
| P1-11 | ✅ | Semantic platform events: `platform.login`, `platform.login_failed`, `platform.login_locked`, `platform.sessions_revoked`, `platform.password_changed`, `platform.mfa_enabled/disabled`, `platform.staff_created/updated/removed`, `platform.approval_*`, `tenant.impersonation_started` (with mode). Path-based route events are kept and now include the actor's role. |
| P1-12 | ✅ | Every successful tenant mutation is audited automatically (`auditTenantMutations`: actor, role, route, record id, field names only, impersonator). Semantic events cover sensitive changes: `payment.created/updated/voided` (before/after on money fields), `student.transferred/status_changed/deleted/activated`, `attendance.corrected/register_corrected/deleted`, `teacher.created/updated/deleted` (salary/status diffs), `guardian.deleted`, `notice.deleted`, `exam.*`, `auth.password_changed`, `auth.password_reset_requested/completed`, `auth.account_locked`. |
| P1-13 | 🟡 Partial | Financial rows are never hard-deleted. `DELETE /payments/:id` voids instead (needs `fees.void`; stores reason, actor and previous status; voided rows are excluded from lists and stats unless `includeVoided=true`; edits to voided payments are refused). Waivers or discounts need `fees.waive`. Student soft-delete moves to the Phase C session/promotion module. |
| P1-1, P1-2, P1-3, P1-4, P1-5, P1-7, P1-9 | ⏭ Phase C | Module work: fee engine, academic sessions, payroll, transport/hostel completion, revenue ledger, DB-level quota, ID patterns. |
| P2-6 | ✅ | `.env.example` shipped for API, UI and RMS (key names only). `.data/` is git-ignored. |
| P2-1…P2-5 | ⏭ | Tracked in §9. |

---

## 4. Additional vulnerabilities found and fixed during remediation

These were not in doc 07; they were found while fixing it.

| # | Severity | Issue | Fix |
|---|---|---|---|
| A1 | **High** | **Cross-tenant data overwrite.** Tenant store rows were keyed by `id` only, so sequence-counter rows (id `"student"`) of different tenants overwrote each other, and any two tenants with the same row id collided. | Internal key is now `tenantId + id`. `insert` throws on duplicate ids. Covered by a restart test with two tenants sharing ids. |
| A2 | **High** | `Teacher` and `Employee` repositories both read the `staff` table unfiltered, so `Teacher.find()` returned all staff (including salaries). | Discriminator `staffKind` (`teacher` / `employee`) on all repository operations, with legacy-row inference. |
| A3 | **High** | **ReDoS:** search parameters were passed to `$regex` and compiled as regular expressions. | `$regex` is a literal, case-insensitive substring match capped at 100 chars. |
| A4 | Medium | `populate()` was a no-op and could expose raw ids; credential fields could be joined. | Real populate over a whitelist of reference fields; user references expose only `email/role/referenceId/isActive`; credential fields are never populated. |
| A5 | Medium | **Plaintext password fallback:** `comparePassword` accepted plaintext stored passwords, and anything starting with `$2` was treated as an existing hash. | Strict bcrypt hash regex. Legacy plaintext rows are compared in constant time and upgraded to bcrypt on first login. Same fix in the platform admin model. |
| A6 | Medium | Responses could carry secrets (password hashes, MFA secrets, OTP hashes, credential envelopes). | `sanitizeJsonResponses` strips them recursively from every JSON response. |
| A7 | Medium | 500 responses leaked `error.message` (stack fragments, SQL errors). | Generic message plus `errorId` for log correlation. Malformed JSON → 400. Body-too-large → 413. Several controller-level leaks removed. CORS rejection no longer throws (it was producing a 500). |
| A8 | Medium | **Mass assignment** in platform policy updates (any key merged) and in student, teacher, guardian, payment and notice updates (ids, authors, void flags overwritable). | Allow-listed and type-checked policy keys. Protected fields are stripped per entity. Authors and markers are set server-side; `markedBy`, `createdBy` and `modifiedBy` from the client are ignored. |
| A9 | Medium | HTML injection in the marksheet PDF template (student and school names interpolated raw; dangerous once a Chromium renderer is used). | `escapeHtml` on all interpolated values. The Gotenberg adapter does not wait for network resources. |
| A10 | Low | RMS login page displayed hard-coded bootstrap credentials. | Removed; fields start empty with proper `autocomplete` attributes. |
| A11 | Low | `x-powered-by` header. | Disabled. |

---

## 5. Threat model: before and after

| Threat (STRIDE) | Scenario | Before | After |
|---|---|---|---|
| **Spoofing** | Forge an RMS token using the tenant JWT secret | Possible: shared secret, `role` claim only | Separate secret plus audience/issuer/type checks plus live admin lookup |
| Spoofing | Credential stuffing on RMS or tenant login | IP rate limit only | Per-account lockout, timing-equalised unknown users, mandatory TOTP for RMS in production |
| Spoofing | Mass fake tenant signups / subdomain squatting | Rate limit only | Phone OTP plus Turnstile |
| **Tampering** | Teacher edits marks after publication | Possible | Result workflow; published marks need `MARKS_EDIT_PUBLISHED`; history kept |
| Tampering | Accountant deletes a payment to hide cash | Hard delete, unaudited | Void only (`fees.void`), with reason and before/after audit |
| Tampering | Rewrite old attendance | Possible | 3-day teacher window; corrections audited |
| Tampering | Audit log altered at DB level | n/a (memory) | `audit_events` trigger blocks UPDATE/DELETE |
| **Repudiation** | "I didn't do that" | Tenant actions unaudited | Every mutation audited with actor, role, IP and impersonator |
| **Information disclosure** | Guardian enumerates other families' payments or student data | Possible | ABAC scope plus limited DTOs |
| Information disclosure | Cross-tenant read via missing context | Possible in app layer | FORCE RLS with `NULLIF(current_setting)`: no context returns 0 rows |
| Information disclosure | XSS steals the RMS token | Token in `localStorage` | httpOnly cookie only |
| Information disclosure | Error messages leak internals | Yes | Generic 500 plus `errorId` |
| Information disclosure | Password-reset account enumeration | n/a | Identical responses |
| **Denial of service** | ReDoS via search | Yes | Literal matching |
| Denial of service | SMS wallet drained / free SMS | Sent before the credit check, never debited | Pre-check plus ledger debit |
| **Elevation of privilege** | Student calls admin endpoints | 15 route files unguarded | Permission on every route plus CI guard |
| Elevation of privilege | Support staff changes tenant data while impersonating | Full admin token | Read-only by default |
| Elevation of privilege | One rogue admin purges a tenant | Single-person `force=true` | Four-eyes approval |
| Elevation of privilege | CSRF against the RMS cookie session | n/a | Custom-header requirement plus origin allowlist in production |

---

## 6. Verification evidence

Run from `campusBaba_api/`:

```bash
npx tsc --noEmit                 # API type-check: clean
npm test                         # 32/32 legacy + 22/22 new (persistence + security): all pass
npm run verify:authz             # 201 routes declare a permission or are explicitly public
npm run verify:rls               # every tenant table in migrations 0001 + 0003 has FORCE RLS + restrictive policy
```

The RMS (`campusbaba-rms`) and UI (`campusBaba_ui`) also type-check cleanly with `npx tsc --noEmit`.

**New security tests** (`tests/security.test.ts`):

| Suite | Test |
|---|---|
| ABAC | Guardian sees only their own child's payments (list, by-student, by-id; stats denied) |
| ABAC | Student reads only their own record; list returns exactly 1 row |
| ABAC | Guardian MFS listing cannot be widened with another family's `?studentId` |
| ABAC | Teacher marks attendance only for an assigned class; students must belong to it; old dates denied |
| ABAC | Non-staff see the teacher directory view (no salary or NID) |
| Finance | Payment DELETE voids, keeps the row, audits, and cannot void twice |
| PlatformAuth | Login sets an httpOnly cookie; the token is not in the body |
| PlatformAuth | Cookie mutations without the CSRF header → 403 |
| PlatformAuth | Logout revokes the token server-side |
| PlatformAuth | TOTP enrolment; login needs a code; a replayed code is rejected |
| PlatformAuth | 5 failed passwords → 423 locked |
| PlatformAuth | Forced password change restricts the session; weak passwords rejected |
| PlatformAuth | Only owners manage staff; the last owner cannot be demoted |
| Impersonation | Support role: write mode denied; read session can GET, POST → `IMPERSONATION_READ_ONLY` |
| TenantAuth | OTP reset: generic answers, wrong code rejected, single-use, new password works |
| TenantAuth | 10 failed logins → 423 |
| Hardening | Malformed JSON → 400 with a generic message |
| Hardening | Route authorization CI guard passes |
| SMS | Zero credits → nothing sent; with credits → debited, ledger row written |
| Exams | Result workflow transitions enforced; legacy exams count as published |

Updated legacy tests:
- A forged platform token is rejected.
- The `readonly` platform role cannot edit plans.
- Purge goes request → self-approve refused → second owner approves → executed.
- SMS contracts run against a fake gateway HTTP layer.
- bKash credentials must be complete.
- The RLS gate covers all migrations.

---

## 7. Configuration and operations changes

New environment keys (all present in `campusBaba_api/.env.example`):

| Key | Purpose | Production rule |
|---|---|---|
| `DB_DRIVER` | `postgres` \| `pglite` \| `memory` | must be `postgres` |
| `DATABASE_ADMIN_URL` | Migrations / role creation (optional) | recommended |
| `DB_RLS_ROLE` | Role assumed per tenant transaction (default `app_user`) | — |
| `PGLITE_DATA_DIR` | Embedded DB folder (dev) | — |
| `PLATFORM_JWT_SECRET` | RMS token secret | ≥32 chars, ≠ `JWT_ACCESS_SECRET` |
| `TURNSTILE_SECRET_KEY` | Signup bot protection | recommended |
| `SIGNUP_REQUIRE_OTP` | Phone OTP at signup (default `true`) | keep `true` |
| `SMS_DRIVER`, `SMS_API_KEY`, `SMS_SENDER_ID` | Real SMS gateway | not `console` |
| `BKASH_*`, `SSLCOMMERZ_*` | Platform-default gateways | real credentials |
| `EMAIL_DRIVER`, `RESEND_API_KEY` | Email | key required for `resend` |
| `PDF_DRIVER`, `GOTENBERG_URL` | `basic` \| `gotenberg` | `gotenberg` for Bangla |
| `API_PUBLIC_URL`, `APP_PUBLIC_URL` | Callback / link building | set |

RMS: `NEXT_PUBLIC_TENANT_APP_URL` (support-session links).

**First boot:**
- On an empty database the API creates one platform **owner** from `SUPERADMIN_BOOTSTRAP_EMAIL` / `SUPERADMIN_BOOTSTRAP_TOKEN`, flagged *must change password*.
- In production that owner must also enrol MFA before reaching the console.
- Archetype demo tenants are seeded only on a fresh, non-production database.

---

## 8. Breaking changes for clients

| Change | Who is affected | Action |
|---|---|---|
| `POST /superadmin/login` no longer returns `token`; it may answer `401 {code:"MFA_REQUIRED"}` | RMS (updated) and scripts | Use the cookie; resend with `otp`. Scripts may use `Authorization: Bearer` from a platform-signed token. |
| Cookie-authenticated platform mutations need `X-CampusBaba-CSRF: 1` | RMS (updated) | — |
| Platform tokens signed with the tenant secret are rejected | Tests and tools | Use `container.platformAuth.signToken(admin)` |
| Platform routes need role permissions | Non-owner staff | Assign roles in **Staff & Roles** |
| `DELETE /superadmin/tenants/:id` → `202` approval request | RMS (updated) | Approve in **Approvals** |
| `DELETE /payments/:id` voids (needs `fees.void`) | Admin UI | Wording only |
| Impersonation tokens are read-only unless `mode:"write"` | Support staff | Owners can issue write mode |
| `GET /governance/my-config` omits the role matrix for non-admins | Non-admin UI pages | Admin settings unaffected |
| `markedBy` / `createdBy` from clients are ignored | UI forms | None (now optional in validators) |
| Teachers: attendance edits older than 3 days need `attendance.edit` | Teachers | Ask an admin |
| Tenant passwords for change/reset: ≥8 chars, letters and digits; platform: ≥12 chars, 3 character classes | Users | — |

---

## 9. Known limitations and remaining work

Stated plainly so nothing is assumed done when it is not.

| # | Item | Notes |
|---|---|---|
| L1 | **Single writer per database** | The durable store hydrates into process memory. Run **one API instance per database** until the repository layer queries Postgres directly. Horizontal scaling is not yet supported (doc 07 acceptance item "two API instances" remains open). |
| L2 | Payment **webhooks / IPN routes** and idempotency on `(gateway, trx_id)` | Adapters verify transactions; the HTTP callback endpoints and their idempotency table come with the fee engine (Phase C). |
| L3 | SMS **delivery-report webhook** | `parseDeliveryReport` exists; the public DLR endpoint is Phase C. |
| L4 | Bangla glyphs need Gotenberg | `PDF_DRIVER=basic` renders Latin text only (Bangla characters become `?`). Use `gotenberg` with Noto Sans Bengali for real documents. |
| L5 | Nagad / aamarPay adapters | Not implemented; they fall back to the simulated adapter outside production and are refused in production. |
| L6 | Email verification at signup; tenant-owner notification on impersonation; revoking an impersonation token before its 15 min expiry | Not yet done. |
| L7 | DB-level quota enforcement (P1-7) | Still app-level; acceptable with the single-writer model (L1). |
| L8 | Student soft-delete (rest of P1-13) | With the session/promotion module. |
| L9 | AV scanning of uploads (`ScanPort` is a no-op) | ClamAV sidecar recommended. |
| L10 | Structured logging, tracing, error tracking, backups/PITR (P2-1, P2-2) | Infrastructure tasks. |
| L11 | Live provider tests | SMS, bKash, SSLCommerz, Resend and Gotenberg adapters are contract-tested with fake HTTP; they need a sandbox run with real credentials before go-live. |
| L12 | Remote Supabase database | The configured `DATABASE_URL` was unreachable during this work ("tenant/user not found"), so production-Postgres verification ran on PGlite (same SQL, same RLS semantics). Run `npm test` and a boot against the real database once credentials are fixed. |
