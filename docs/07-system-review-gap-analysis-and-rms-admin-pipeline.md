# CampusBaba SaaS — Full System Review, Module Gap Analysis & RMS / Admin Pipeline Redesign

> **Document:** `docs/07-system-review-gap-analysis-and-rms-admin-pipeline.md`
> **Review date:** 2026-12-18
> **Scope:** `campusBaba_api` (Express/TS), `campusBaba_ui` (tenant portals: Admin / Teacher / Student / Parent), `campusbaba-rms` (platform SuperAdmin control plane), `packages/shared`, `infra/`, and `docs/`
> **Baseline commit:** `7839014` — *self service org onboarding process added*
> **Target segments:** Bangladeshi **schools** (incl. madrasa / English-medium / college), **coaching centres**, and **batch-based private tutors**

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Readiness Scorecard](#2-readiness-scorecard)
3. [What Exists Today (Inventory)](#3-what-exists-today-inventory)
4. [Critical Findings (P0 — Fix Before Any Real Customer)](#4-critical-findings-p0--fix-before-any-real-customer)
5. [High & Medium Findings (P1 / P2)](#5-high--medium-findings-p1--p2)
6. [Module Gap Analysis — School vs Coaching vs Batch Tutor](#6-module-gap-analysis--school-vs-coaching-vs-batch-tutor)
7. [Modules You Need to Integrate (Detailed Specs)](#7-modules-you-need-to-integrate-detailed-specs)
8. [RMS (Platform Control Plane) Review — Page by Page](#8-rms-platform-control-plane-review--page-by-page)
9. [Admin Pipeline Redesign](#9-admin-pipeline-redesign)
10. [Data Model Changes Required](#10-data-model-changes-required)
11. [Phased Roadmap & Effort Estimates](#11-phased-roadmap--effort-estimates)
12. [Documentation Corrections](#12-documentation-corrections)
13. [Appendix A — Route Authorization Matrix](#appendix-a--route-authorization-matrix)
14. [Appendix B — Schema Tables vs Code Usage](#appendix-b--schema-tables-vs-code-usage)
15. [Appendix C — Acceptance Checklist per Phase](#appendix-c--acceptance-checklist-per-phase)

---

## 1. Executive Summary

CampusBaba has a **strong design skeleton**: a hexagonal API with clean ports/adapters, a well-thought-out PostgreSQL RLS schema (`0001_initial_rls_schema.sql`), Bangladesh-specific domain policies (GPA 5.00, BTRC SMS segment math, MFS TrxID verification, fee pro-rating), four role portals with EN/BN localisation, and an RMS with organisation lifecycle, billing, governance and BI screens.

However, the review found that **the system is a high-fidelity prototype, not a production system yet**. Four issues dominate everything else:

| # | Finding | Impact |
|---|---|---|
| **1** | **All data lives in process memory.** `RlsTenantStore`, `PlatformSaasService`, `SuperAdmin`, `BillingService`, `GovernanceControlService`, refresh tokens and the audit log are all JavaScript `Map`/arrays. PostgreSQL is only pinged with `SELECT 1`. | Every restart/deploy **wipes every tenant, student, payment and audit record**. Horizontal scaling is impossible (two instances = two different databases). |
| **2** | **15 of 22 route groups have no permission check** (`authorize()` missing). | Any logged-in **student or parent can create/delete teachers, employees, exams, marks, attendance, notices, routines, departments, classrooms**. |
| **3** | **No row-level ownership scoping.** No controller reads `req.user`. | A student can list **every** student, payment, mark and attendance record in the organisation; a parent can see other families' children. This is a data-protection problem for minors. |
| **4** | **External integrations are simulated.** SMS adapters return fake "sent"; payment gateways keep state in a `Map` and never call bKash/Nagad/SSLCommerz; the PDF adapter writes the HTML string after a `%PDF-1.4` header (not a real PDF); email/push are console adapters. | Marksheets, receipts, SMS alerts and online payments **don't actually work** outside a demo. |

Beyond those, the **functional gaps** for the three target segments are significant: there is **no academic session / promotion**, **no fee structure / monthly invoice engine** (the `fee_heads`, `fee_invoices`, `invoice_lines`, `waivers` tables exist but are unused), **no admission/inquiry CRM**, **no payroll endpoint**, **no transport/hostel UI**, **no result-publishing workflow**, **no ID/admit-card/certificate generation**, **no bulk import**, **no absence-to-guardian SMS automation**, and **no password reset**.

The **RMS** shows the right screens, but its "MRR/ARR" is **projected from headcount × ৳15**, not from money actually received; it has a **single all-powerful `superadmin` role** (no support/finance/ops separation, no MFA despite an `mfa_enabled` column), **localStorage JWT**, and no **tenant health, dunning, support-ticket, or onboarding-progress** views.

**Recommendation:** freeze new feature work for one phase (≈3–4 weeks) and do **Phase 0 "Make it real"** (persistence, authorization, ownership, real adapters). Then build the **fee engine + academic session + admission CRM** (the three modules that decide whether a school/coaching will pay you), then the **RMS pipeline upgrades**. A detailed plan is in §11.

---

## 2. Readiness Scorecard

Scored 0–5 (0 = absent, 3 = demo-ready, 5 = production-grade).

| Area | Score | Notes |
|---|:---:|---|
| Architecture / code structure | **4** | Hexagonal layering, ports, composition root, boundary-check script. Good. |
| Database schema design | **4** | 44 RLS tables, constraints, `FORCE RLS`, append-only audit rules. Good, but unused. |
| **Data persistence** | **0** | In-memory only. |
| **Authorization (RBAC)** | **1** | Matrix is good; enforcement is missing on most routes. |
| **Data ownership (ABAC)** | **0** | No self/child/assigned-class scoping. |
| Authentication | **2** | JWT + refresh + invitations. No password reset, no OTP, no MFA, shared secret across planes. |
| Multi-tenancy isolation | **3** | Host/JWT binding is good; RLS is simulated. |
| Student information system | **2** | CRUD only. No session, promotion, documents, TC, ID cards. |
| Academics (class/section/subject/routine) | **2** | Basic. No subject-teacher allocation, no section model, no syllabus. |
| Attendance | **2** | Manual marking. No guardian alerts, no QR/biometric, no staff attendance. |
| Exams & results | **2.5** | GPA policy is solid; no exam schedule→admit card→marks→moderation→publish workflow. |
| **Fees & accounting** | **1** | Single `payments` table (course+semester shaped). No fee structure, invoices, dues, waivers, fines, receipts, ledger. |
| Coaching / batches | **2** | Batch + capacity + waitlist + pro-rating. No batch schedule, batch fee cycles, demo class, leads. |
| HR & payroll | **0.5** | Staff CRUD; payroll policy exists in domain but not exposed. |
| Communication (SMS/notice/push) | **1.5** | Notice board + SMS counter; SMS doesn't send. |
| LMS (materials, assignments, MCQ) | **3** | Good start; no grading of assignments, no question bank, no timer. |
| Library / Transport / Hostel | **1** | Tables + a few POST endpoints; minimal or no UI. |
| Reports & analytics | **2** | Income/expense/enrolment/projection; no dues aging, no attendance/academic reports. |
| RMS control plane | **2.5** | Rich UI; data is projected; single role; no dunning/health/support. |
| Self-service onboarding | **2.5** | 5-step wizard exists; no OTP/email verify, no setup checklist, no data import. |
| Observability / ops | **1** | No structured logging, metrics, error tracking, backups, health dashboards. |
| Tests | **2** | One custom 30-test runner; tests the in-memory store, not Postgres. |

**Overall: ~1.9 / 5 → "convincing demo, not yet deployable."**

---

## 3. What Exists Today (Inventory)

### 3.1 Applications

| App | Stack | Purpose |
|---|---|---|
| `campusBaba_api` | Express 4, TypeScript, Zod, `pg` (unused for data), JWT | Tenant + platform API |
| `campusBaba_ui` | Next.js 16, React Query, NextAuth, shadcn, Tailwind v4, i18n EN/BN | Admin / Teacher / Student / Parent portals, onboarding wizard, invitation registration |
| `campusbaba-rms` | Next.js 16, shadcn, axios | Platform SuperAdmin: BI overview, BI ledger, organisations, provisioning, plans & billing, broadcasts, audit, control plane |
| `packages/shared` | TS | BD grading, localisation, SMS, permissions shared code |
| `infra/` | docker-compose (Postgres 16, PgBouncer, Redis, MinIO, Mailpit), Caddy | Local infra — **not used by the API at runtime** |

### 3.2 Tenant API route groups (`campusBaba_api/src/routes/index.ts`)

`/auth`, `/billing`, `/students`, `/parents`, `/teachers`, `/employees`, `/departments`, `/courses`, `/classrooms`, `/attendance`, `/routines`, `/exams` (+ `/exams/marks`), `/payments`, `/expenses`, `/notices`, `/dashboard`, `/reports`, `/bd/*` (batches, materials, library, MCQ, assignments, MFS payments, SMS, GPA tabulation, marksheet PDF, files, transport routes, hostel allocations), `/governance`.

### 3.3 Platform API (`/superadmin/*`)

Login/logout, dashboard-stats, audit-logs, billing settings + payment approval, plans, governance (policy, RBAC, per-tenant), tenant lifecycle (list, provision, details, update, trial, suspend, activate, export, impersonate, delete), org-admin CRUD, global notices. Public: `/public/plans`, `/public/tenant/:slug`, `/public/check-subdomain/:slug`, `/public/signup`.

### 3.4 Tenant UI portals

- **Admin (25 pages):** dashboard, students, teachers, employees, parents, departments, courses, batches, library, classrooms, attendance, routines, exams, exam marks, payments, MFS payments, expenses, notices, SMS, reports (enrolment / income / profit-expense / projection), billing, settings.
- **Teacher (9):** dashboard, routines, attendance, materials, assignments, exams, marks, MCQ, notices.
- **Student (10):** dashboard, payments, MFS pay, routines, attendance, library, assignments, exams, marks, MCQ.
- **Parent (8):** dashboard, children, payments, routines, attendance, library, exams, marks.

### 3.5 RMS pages (`campusbaba-rms/src/app/dashboard/*`)

BI Overview, BI Ledger, Organizations (list + `[id]` detail), Provision Org, Plans & Splits (billing), Global Broadcasts, Audit Ledger, Control Plane (settings).

---

## 4. Critical Findings (P0 — Fix Before Any Real Customer)

### P0-A. Persistence is entirely in memory

**Evidence**

| Component | File | What it really is |
|---|---|---|
| Tenant data store ("RLS") | `campusBaba_api/src/infrastructure/persistence/postgres/rlsTransaction.ts:22` | `private readonly tables = new Map<TenantRlsTableName, Map<string, Record<string, any>>>()` |
| Repository used by every controller | `.../postgres/PgRlsRepository.ts` | Mongoose-style query chain that filters the in-memory map in JS (`matchesFilter`) |
| Tenants & plans | `src/application/services/PlatformSaasService.ts:331-332` | `new Map<string, SaasPlan>()`, `new Map<string, TenantLifecycleRecord>()` |
| Super admins | `src/masterModels/SuperAdmin.ts:16` | `const platformAdminsStore = new Map<string, ISuperAdmin>()` |
| Platform payment submissions | `src/application/services/BillingService.ts:110` | `new Map<string, PaymentSubmission>()` |
| Governance (RBAC overrides, flags, encrypted creds) | `src/application/services/GovernanceControlService.ts:75` | `new Map<string, TenantGovernanceConfig>()` |
| Refresh tokens | `src/application/services/InvitationAuthService.ts:36` | `new Map(...)` |
| Audit log | `src/infrastructure/system/system.adapters.ts:139` | `private readonly entries: AuditEntry[] = []` |
| Postgres | `src/config/database.ts:27` | Only `SELECT 1;` — then logs "running in local RLS engine mode" if unreachable and continues |

**Consequences**

1. Restarting the API (deploy, crash, `nodemon` reload) **erases all data**. Seeds re-run on boot (`seedBangladeshArchetypeTenants`).
2. Two API replicas would each have their own "database".
3. `PgRlsRepository` does **full scans** in JS and builds `new RegExp(userInput)` (`PgRlsRepository.ts:32`) from the `search` query string → **ReDoS** risk and O(n) on every list.
4. `.populate()` is a **no-op** (`PgRlsRepository.ts:108`), so the UI receives raw IDs where it expects `{firstName, lastName}` objects — any page that relies on populated names silently shows blanks/IDs.
5. The audit log's "append-only" guarantee is meaningless — it's an array that disappears.
6. The RLS tests in `tests/run-all-tests.ts` validate the simulator, **not PostgreSQL policies**.

**Fix (Phase 0)**

- Introduce a real data-access layer. Recommended: **Drizzle ORM** or **Kysely** (typed SQL, works with PgBouncer transaction mode). Avoid re-creating a Mongo-like API.
- Implement `withTenantTx(tenantId, actorId, fn)`:
  ```ts
  // pseudo
  const client = await pool.connect();
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.current_tenant', $1, true)", [tenantId]);
  await client.query("SELECT set_config('app.actor_user_id', $1, true)", [actorId]);
  try { const r = await fn(client); await client.query("COMMIT"); return r; }
  catch (e) { await client.query("ROLLBACK"); throw e; }
  finally { client.release(); }
  ```
- Connect as a **non-owner role** (`app_user`, `NOBYPASSRLS`) so `FORCE ROW LEVEL SECURITY` actually applies; migrations run as `app_admin`.
- Move `tenants`, `plans`, `subscriptions`, `platform_admins`, `platform_payment_submissions`, `platform_notices`, `audit_logs` to the platform tables that **already exist** in the migration.
- Add a migration tool (`node-pg-migrate`, Drizzle Kit, or `graphile-migrate`) — currently there is a single `0001` file loaded by docker `initdb.d`, which only runs on an empty volume.
- Replace `MemoryCacheAdapter` / `InlineQueueAdapter` with **Redis** + **BullMQ** (already in docker-compose) for rate limiting, refresh-token revocation lists, and background jobs (SMS, PDF, invoice generation).
- Rewrite `verify-rls.ts` tests to run against a **real Postgres** (Testcontainers or the compose DB) with two tenants and assert cross-tenant reads return 0 rows.
- Remove the "fallback to local engine mode" — **fail fast** if `DATABASE_URL` is unreachable in any non-test environment.

### P0-B. Most routes have no permission check

`authenticate` only proves "this is a logged-in user of this tenant". Authorization is applied only on `students`, `payments`, `bd/*`, `governance`, plus `expenses` (read-only gate at mount) and `reports`.

| Route file | Endpoints | `authorize()` calls |
|---|:---:|:---:|
| `attendanceRoutes.ts` | 7 | **0** |
| `classRoomRoutes.ts` | 7 | **0** |
| `courseRoutes.ts` | 5 | **0** |
| `dashboardRoutes.ts` | 6 | **0** |
| `departmentRoutes.ts` | 5 | **0** |
| `employeeRoutes.ts` | 6 | **0** |
| `examRoutes.ts` | 13 | **0** |
| `expenseRoutes.ts` | 6 | 0 (only `EXPENSES_READ` at mount → anyone with read can **create/update/delete**) |
| `noticeRoutes.ts` | 7 | **0** |
| `parentRoutes.ts` | 6 | **0** |
| `routineRoutes.ts` | 7 | **0** |
| `teacherRoutes.ts` | 6 | **0** |
| `billingRoutes.ts` | 2 | **0** (a student can submit the org's SaaS subscription payment / view the org's billing) |
| `reportRoutes.ts` | 4 | 0 (gated at mount — OK) |
| `authRoutes.ts` | 9 | 2 |

**Concrete exploit:** a student logs in, calls `DELETE /api/v1/teachers/:id`, `PUT /api/v1/exams/marks/:id` (change own marks), `POST /api/v1/attendance/bulk` (mark self present), `GET /api/v1/employees` (staff salaries/NID), `GET /api/v1/dashboard/stats` (org finances).

**Fix:** add `authorize(...)` to every mutating and sensitive read route. Add a **CI guard** in `scripts/check-env-and-boundaries.ts` that fails the build if any `router.(post|put|patch|delete)` in `src/routes/` lacks `authorize(`. Also split permissions that are missing today:

- `DASHBOARD_ADMIN_READ`, `ROUTINES_WRITE`, `DEPARTMENTS_WRITE`, `CLASSROOMS_WRITE`, `NOTICES_PUBLISH`, `BILLING_SUBSCRIPTION_MANAGE`, `ATTENDANCE_EDIT_PAST`, `MARKS_EDIT_AFTER_PUBLISH`, `FEES_WAIVE`, `FEES_REFUND`, `PAYROLL_RUN`, `ADMISSIONS_MANAGE`, `SETTINGS_MANAGE`.

Also clean up: `PERMISSIONS.PLATFORM_PLICES_MANAGE` is a typo duplicate of `PLATFORM_PLANS_MANAGE` (`src/domain/rbac/Permissions.ts`).

### P0-C. No ownership / attribute-based scoping

`grep req.user` across `studentController`, `paymentController`, `examController`, `attendanceController`, `parentController`, `noticeController`, `routineController` → **zero hits**. Meanwhile the default matrix grants `STUDENTS_READ`, `PAYMENTS_READ`, `MARKS_READ` to `student` and `parent`.

**Required scoping rules** (implement as a `scopeFilter(req)` helper per resource, applied in the repository layer — ideally also as a second RLS policy using `app.actor_user_id`):

| Role | Students | Payments / Invoices | Marks | Attendance | Routines |
|---|---|---|---|---|---|
| admin | all | all | all | all | all |
| accountant (employee) | read all | all | none | none | read |
| teacher | students in **assigned sections/batches** | none | **assigned subjects** only; edit until published | assigned sections | own + assigned sections |
| student | **self only** | self only | self, **published only** | self | own section/batches |
| parent | **linked children only** (`student_guardians`) | children only | children, published only | children | children's |

Also: the student/parent should never receive other users' email/phone in any list response — add **response DTOs** (serializers) per role rather than returning whole rows.

### P0-D. Integrations are simulated

| Port | Adapter | Reality |
|---|---|---|
| `SmsPort` | `BulkSmsBdAdapter`, `AlphaSmsAdapter`, `SslWirelessSmsAdapter` (`src/infrastructure/sms/sms.adapters.ts:105-121`) | All three are the **same class** as `ConsoleSmsAdapter` with a different name; `send()` returns a random `gatewayMessageId` and `status: "sent"` without any HTTP call. |
| `PaymentGatewayPort` | `BangladeshiPaymentGatewayAdapter` (`payment.adapters.ts:13`) | Stores sessions in a `Map`; `redirectUrl` is a fake `${baseUrl}/checkout/...`. No bKash tokenized checkout, no Nagad, no SSLCommerz IPN. |
| `PdfPort` | `NotoBengaliPdfAdapter` (`system.adapters.ts:117`) | Writes `%PDF-1.4` + the **raw HTML text** into a buffer. Not a valid renderable PDF; Bangla shaping never happens. |
| `EmailPort`, `PushPort`, `ScanPort` | Console / Noop | No delivery, no AV scan. |

**Fix:** implement real adapters behind the existing ports (that's what the hexagonal design is for):
- **SMS:** BulkSMSBD / Alpha SMS / SSL Wireless REST APIs, delivery-report webhook, per-tenant credit ledger debited **after** gateway accepts.
- **Payments:** bKash Tokenized Checkout (grant token → create → execute → query), SSLCommerz (session → IPN → validation API), Nagad (if needed). Webhooks must be idempotent on `(gateway, trx_id)`.
- **PDF:** Playwright/Chromium (`page.pdf()`) or **Gotenberg** in a sidecar container, with Noto Sans Bengali installed — required for correct Bangla conjuncts. Render in a BullMQ worker, not in the request.
- **Email:** SES / Resend / Postmark (Mailpit locally).
- **AV scan:** ClamAV sidecar for uploads.

### P0-E. Authentication gaps

1. **Same secret for platform and tenant tokens** (`config.auth.accessSecret` used by `loginSuperAdmin` and `InvitationAuthService`). Use a **separate `PLATFORM_JWT_SECRET`** and `aud`/`iss` claims (`aud: "rms"` vs `aud: "tenant:<slug>"`), and verify the audience.
2. **No password reset / forgot-password** flow for any user.
3. **No MFA** for super admins although `platform_admins.mfa_enabled` / `mfa_secret_enc` exist. Make TOTP **mandatory** for RMS.
4. **RMS stores the JWT in `localStorage`** (`campusbaba-rms/src/app/page.tsx:48`, `src/lib/api.ts:15`) while the API *also* sets an httpOnly cookie. Drop the localStorage path; rely on the httpOnly cookie + CSRF token.
5. **Impersonation token** (`superAdminController.ts:709`) is a full `admin` token, 15 min, reason ≥5 chars. Good start — but it should be **read-only by default**, show a **persistent red banner** in the tenant UI, notify the tenant owner, and be revocable.
6. Login lockout / per-account rate limiting is IP-only.

### P0-F. Self-service signup has no verification

`POST /public/signup` (`publicRoutes.ts`) is rate-limited (10/h/IP) but has **no email or phone OTP, no CAPTCHA**. Anyone can mass-create tenants and squat subdomains. Add phone OTP (SMS — BD users prefer phone), email verification, Turnstile/hCaptcha, a reserved-slug list, and an RMS **"pending verification"** state.

---

## 5. High & Medium Findings (P1 / P2)

| ID | Severity | Finding | Where | Fix |
|---|---|---|---|---|
| P1-1 | High | Fee model is **university-shaped**: `createPaymentSchema` requires `courseId` and `semester` | `src/validators/payment.validator.ts:6,26` | Replace with fee-head/invoice model (§7.3). |
| P1-2 | High | Schema tables exist but are **never used**: `fee_heads`, `fee_invoices`, `invoice_lines`, `waivers`, `academic_years`, `student_enrollments`, `grading_schemes`, `payroll_runs`, `transport_vehicles`, `transport_assignments`, `hostel_meals` | see Appendix B | Build the modules on top of these. |
| P1-3 | High | Payroll logic exists (`BangladeshModulesService.calculatePayroll`) but **no route/UI** | `BangladeshModulesService.ts:776` | Payroll module (§7.7). |
| P1-4 | High | Transport & hostel: only `POST /bd/transport/routes` and `POST /bd/hostel/allocations`; **no list/update/delete, no UI** | `bdModulesRoutes.ts` | Either finish or hide behind flags (default **off**). |
| P1-5 | High | Revenue in RMS is **projected** (`students × perStudentFeeBdt`), not actual cash. `tenant.perStudentFeeBdt ?? 15` hard-coded fallback | `superAdminController.ts:427-575` | Separate **Billed**, **Collected**, **Outstanding**, **Projected** (§8). |
| P1-6 | High | Dashboard counts use `Math.max(rlsCount, memCount)` — two sources of truth | `superAdminController.ts` getDashboardStats | Single source (DB). |
| P1-7 | High | Quota enforcement counts via `countDocuments` then "reserves" in memory — race-prone | `studentController.ts:14-35` | Enforce in DB: `SELECT ... FOR UPDATE` on `tenant_limits` or a trigger. |
| P1-8 | High | Classroom `currentEnrollment` is incremented but never decremented on delete/transfer | `studentController.ts` | Derive from enrollments with a `COUNT`, don't store a counter. |
| P1-9 | Medium | Student IDs `STU-0001` are per-tenant sequential but not **session/class-aware** (schools want `2026-06-A-012`) | `studentController.ts` | Configurable ID pattern per tenant. |
| P1-10 | Medium | `deleteTenant` supports `force=true` to bypass the retention window, with no second approver | `superAdminController.ts:669` | Four-eyes approval for purge (§9.1). |
| P1-11 | Medium | Audit action strings are path-based (`superadmin.post./tenants/:id/suspend`) — hard to query | `authMiddleware.ts` requireSuperAdmin | Semantic actions (`tenant.suspended`) + before/after diff. |
| P1-12 | Medium | Tenant-side mutations are **not audited** (only superadmin routes are) | — | Audit fees, marks, attendance edits, role changes, deletions. |
| P1-13 | Medium | No soft delete — `DELETE` removes students/payments permanently | controllers | `deleted_at` + restore; never hard-delete financial rows. |
| P2-1 | Medium | No structured logging / request IDs in logs / error tracking | `app.ts` (morgan) | pino + Sentry + OpenTelemetry. |
| P2-2 | Medium | No backups / PITR plan in infra | `infra/` | Managed Postgres with PITR, or WAL-G to R2. |
| P2-3 | Medium | Monorepo declares pnpm + turbo but each app has its own `package-lock.json` | root | Pick one package manager; use the workspace. |
| P2-4 | Low | Package name is `schooler_api`, description "School Management System API" | `campusBaba_api/package.json` | Rename. |
| P2-5 | Low | Docs link to `file:///d:/Personal-projects/...` paths | `docs/ARCHITECTURE_OVERVIEW.md` §6.2 | Use relative links. |
| P2-6 | Low | `.env.local` files are present in all three apps | — | Confirm they're git-ignored and contain no real secrets; ship `.env.example`. |

---

## 6. Module Gap Analysis — School vs Coaching vs Batch Tutor

Legend: ✅ usable · 🟡 partial / demo-only · ❌ missing · — not relevant

### 6.1 Core / Student lifecycle

| Module | School | Coaching | Batch tutor | Status today | Gap |
|---|:---:|:---:|:---:|:---:|---|
| Inquiry / lead CRM (walk-in, phone, Facebook) | ● | ●●● | ●● | ❌ | Coaching centres live on leads. Missing entirely. |
| Online admission form (public link) | ●●● | ●● | ● | ❌ | Only invitation links for existing users. |
| Admission test / merit list | ●● | ● | — | ❌ | |
| Student profile (photo, birth reg. no, blood group, address, previous school) | ●●● | ●● | ● | 🟡 | Basic fields only; no documents. |
| Guardian linking (multiple guardians, relation) | ●●● | ●● | ●● | 🟡 | `student_guardians` table exists; UI is single `parentId`. |
| **Academic session / year** | ●●● | ●● | ● | ❌ | `academic_years` unused. Everything is session-less. |
| Class → Section → Roll | ●●● | ● | — | 🟡 | `class_sections` only; no roll numbers, no shift (morning/day). |
| **Promotion / year-end rollover** | ●●● | ● | — | ❌ | |
| Transfer certificate (TC), testimonial | ●●● | — | — | ❌ | |
| ID card generation (with QR) | ●●● | ●● | ● | ❌ | PDF port is fake. |
| Bulk import (Excel/CSV) | ●●● | ●●● | ●● | ❌ | Onboarding blocker — nobody types 800 students. |
| Student documents vault | ●● | ● | — | 🟡 | `files` + storage exist; not wired to student profile. |
| Alumni / passed-out | ● | ● | — | ❌ | |

### 6.2 Academics

| Module | School | Coaching | Batch | Status | Gap |
|---|:---:|:---:|:---:|:---:|---|
| Subjects per class + optional/4th subject | ●●● | ●● | ● | 🟡 | GPA policy supports 4th subject; no subject-per-class config. |
| Subject-teacher allocation | ●●● | ●● | ● | ❌ | Needed for teacher scoping (P0-C). |
| Class routine / timetable | ●●● | ●● | ●● | 🟡 | No clash detection (teacher/room double-booking). |
| **Batch schedule (days + time, e.g., Sat/Mon/Wed 4–5pm)** | — | ●●● | ●●● | ❌ | Batches have capacity/fee only. |
| Syllabus / lesson plan tracking | ●● | ●● | ● | ❌ | |
| Lecture sheets / materials | ●● | ●●● | ●●● | ✅ | Works (in memory). |
| Homework / assignments | ●● | ●● | ●● | 🟡 | No grading/feedback, no file submission. |
| Online class (Zoom/Meet/Jitsi links + recordings) | ● | ●●● | ●●● | ❌ | |
| Academic calendar / holidays | ●●● | ●● | ● | ❌ | Only `weekend_days`. |

### 6.3 Attendance

| Module | School | Coaching | Batch | Status | Gap |
|---|:---:|:---:|:---:|:---:|---|
| Daily class attendance | ●●● | ●● | ●● | ✅🟡 | No RBAC (P0-B). |
| Subject/period-wise attendance | ●● | — | — | ❌ | |
| **Batch-session attendance** | — | ●●● | ●●● | 🟡 | Not linked to batch schedule. |
| **Absent → guardian SMS (auto)** | ●●● | ●●● | ●● | ❌ | Single most-requested BD feature. |
| QR / RFID / biometric (ZKTeco) device sync | ●● | ●● | — | ❌ | |
| Staff attendance & leave | ●●● | ●● | — | ❌ | |
| Attendance reports (monthly register, %) | ●●● | ●● | ● | 🟡 | Basic stats only. |

### 6.4 Exams & results

| Module | School | Coaching | Batch | Status | Gap |
|---|:---:|:---:|:---:|:---:|---|
| Exam setup (term/half-yearly/annual/model test) | ●●● | ●●● | ●● | 🟡 | |
| Exam schedule / seat plan | ●●● | ● | — | ❌ | |
| **Admit card** | ●●● | ● | — | ❌ | |
| Marks entry (CQ/MCQ/Practical split) | ●●● | ●● | ● | 🟡 | Single mark value; BD boards need CQ+MCQ+Practical with separate pass marks. |
| GPA 5.00 / grading scheme config | ●●● | ● | — | ✅ | Domain policy good; `grading_schemes` table unused. |
| **Result moderation → approval → publish** | ●●● | ●● | ● | ❌ | Marks are visible as soon as entered. |
| Tabulation sheet, merit list | ●●● | ●● | ● | 🟡 | Exists; PDF is fake. |
| Marksheet / progress report PDF (Bangla) | ●●● | ●● | ● | 🟡 | Fake PDF. |
| Result SMS to guardians | ●●● | ●● | ● | ❌ | |
| Online MCQ exam (timer, randomisation, question bank) | ● | ●●● | ●●● | 🟡 | No timer, no bank, no shuffle, no leaderboard. |
| Weekly test leaderboard / progress graph | — | ●●● | ●● | ❌ | Key coaching retention feature. |

### 6.5 Finance

| Module | School | Coaching | Batch | Status | Gap |
|---|:---:|:---:|:---:|:---:|---|
| **Fee heads** (admission, tuition, exam, session, transport, lab) | ●●● | ●● | ● | ❌ | Table unused. |
| **Fee structure per class/batch/session** | ●●● | ●●● | ●● | ❌ | |
| **Monthly invoice auto-generation** | ●●● | ●●● | ●●● | ❌ | |
| Dues ledger per student, due aging | ●●● | ●●● | ●●● | ❌ | |
| Waivers / scholarship / sibling discount | ●●● | ●● | ● | ❌ | Table unused. |
| Late fine rules | ●● | ● | — | ❌ | |
| Collection at counter + receipt (A4 / thermal 80mm) | ●●● | ●●● | ●● | 🟡 | `InvoiceDialog` exists; no receipt numbering/PDF. |
| MFS manual TrxID verification | ●●● | ●●● | ●●● | ✅ | Good — keep. |
| Online gateway (bKash/SSLCommerz) | ●● | ●● | ● | 🟡 | Simulated. |
| Due reminder SMS (scheduled) | ●●● | ●●● | ●●● | ❌ | |
| Refunds / adjustments | ●● | ●● | ● | ❌ | |
| Expenses + approval | ●●● | ●● | ● | 🟡 | `EXPENSES_APPROVE` permission exists, no approval workflow. |
| Income/expense, P&L | ●●● | ●● | ● | 🟡 | |
| Chart of accounts / double-entry / cashbook / bank reconciliation | ●● | ● | — | ❌ | Phase 3+. |
| Teacher payment for coaching (per-class / per-student / % share) | — | ●●● | — | ❌ | Coaching specific. |

### 6.6 HR & Operations

| Module | School | Coaching | Batch | Status |
|---|:---:|:---:|:---:|:---:|
| Staff profiles, designations, departments | ●●● | ●● | — | 🟡 |
| Payroll (salary structure, allowances, deductions, payslip) | ●●● | ●● | — | ❌ (logic only) |
| Leave management | ●●● | ● | — | ❌ |
| Transport (routes, vehicles, stoppages, fee) | ●● | ● | — | 🟡 (POST only) |
| Hostel (rooms, beds, meals, fees) — madrasa critical | ●● (madrasa ●●●) | — | — | 🟡 (POST only) |
| Library circulation (issue/return/fine, barcode) | ●● | ● | — | 🟡 |
| Inventory / assets | ● | ● | — | ❌ |

### 6.7 Communication & engagement

| Module | Status | Gap |
|---|:---:|---|
| Notice board | ✅ | No RBAC on writes. |
| SMS (bulk, templates, Bangla, scheduled) | 🟡 | Doesn't send; no templates, no scheduler, no per-tenant sender ID management. |
| Push notifications / PWA | ❌ | Parents in BD live on mobile. |
| In-app messaging (teacher ↔ guardian) | ❌ | |
| Event calendar | ❌ | |
| Public school website / CMS (notice, results, admission) | ❌ | Strong upsell for schools. |

### 6.8 Platform / multi-org

| Module | Status | Gap |
|---|:---:|---|
| Multi-branch under one organisation (coaching chains) | ❌ | Tenant = single campus. Needs `branches` + branch-scoped roles. |
| Custom domain | 🟡 | Column exists; no verification flow / TLS automation. |
| White-label (logo, colours, report header) | 🟡 | Settings exist partially. |
| Data export for the tenant (self-service) | 🟡 | RMS-side export only. |

---

## 7. Modules You Need to Integrate (Detailed Specs)

Ordered by **business value ÷ effort** for the BD market. Each spec lists entities, key flows, permissions, and acceptance criteria.

### 7.1 Academic Session & Promotion (foundation — build first)

**Why:** every other module (fees, attendance, results, routines) must be session-scoped or year 2 breaks.

- **Entities:** `academic_years` (exists), `student_enrollments` (exists: student × session × class_section × roll × status), `shifts` (new), `class_levels` (new: Play, Nursery, KG, Class 1–12, HSC-1/2, Dakhil, Alim…).
- **Flows:**
  1. Admin creates session `2027` (Jan–Dec, or Jul–Jun for colleges).
  2. **Promotion wizard:** pick source session/class → system proposes promotion using result (pass → next class, fail → retain) → admin edits exceptions → bulk create new enrollments → re-assign roll numbers (by merit or alphabetic).
  3. Mark session "closed" → read-only.
- **Permissions:** `ACADEMICS_SESSION_MANAGE`, `ACADEMICS_PROMOTE`.
- **Acceptance:** all lists default to the active session with a session switcher; closing a session blocks edits to its marks/attendance/invoices.

### 7.2 Admission & Inquiry CRM (revenue engine for coaching)

- **Entities:** `leads` (name, phone, source, interested class/batch, status, assigned_to, next_follow_up_at), `lead_activities`, `admission_applications`, `admission_forms` (configurable fields).
- **Flows:**
  - Lead capture: walk-in form, public form link, Facebook lead import (CSV first).
  - Pipeline: `New → Contacted → Demo class booked → Attended → Admitted / Lost(reason)`.
  - **One-click convert** lead → student + guardian + batch enrollment + first invoice.
  - Follow-up reminders (today's calls), SMS templates.
- **Reports:** conversion funnel, source ROI, counsellor performance.
- **Acceptance:** a counsellor can see "today's follow-ups" and convert a lead in < 30 s.

### 7.3 Fee Engine (most important for paying customers)

Use the tables you already designed: `fee_heads`, `fee_invoices`, `invoice_lines`, `payments`, `payment_allocations`, `waivers`.

```mermaid
flowchart LR
  FH[Fee Heads] --> FS[Fee Structure<br/>per session × class/batch]
  FS --> GEN[Invoice Generator<br/>monthly cron / on enrollment]
  W[Waivers & Scholarships] --> GEN
  GEN --> INV[Fee Invoices + Lines]
  INV --> DUE[Dues Ledger]
  PAY[Payments<br/>Counter · MFS TrxID · Gateway] --> ALLOC[Allocation<br/>oldest-due-first]
  ALLOC --> INV
  INV --> RCPT[Receipt PDF<br/>A4 / 80mm]
  DUE --> REM[Due Reminder SMS<br/>scheduled]
  INV --> FINE[Late Fine Rule]
```

- **Fee structure:** `(session, class_level | batch, fee_head, amount, frequency: one_time|monthly|termly|yearly, due_day)`.
- **Generator:** BullMQ cron on the 1st of each month (tenant-timezone `Asia/Dhaka`), idempotent on `(student, fee_head, period)`. Mid-month joiners use the existing `FeeAllocationPolicy` pro-rating.
- **Waivers:** % or fixed, per head, with reason + approver; sibling discount rule.
- **Collection:** counter collection (cash/cheque/bank), MFS TrxID (existing), online gateway. Every payment gets an immutable **receipt number** per tenant per year.
- **Allocation:** oldest-due-first (already in `FeeAllocationPolicy`) with manual override.
- **Never hard delete** a payment: use `void` with reason + audit.
- **Reports:** daily collection (cashier closing), dues by class/batch, aging (0–30/31–60/61–90/90+), head-wise income, waiver report.
- **Permissions:** `FEES_STRUCTURE_MANAGE`, `FEES_COLLECT`, `FEES_WAIVE`, `FEES_VOID`, `FEES_REFUND`.
- **Acceptance:** an accountant can collect a payment and print an 80 mm Bangla receipt in < 20 s; the guardian receives an SMS with the receipt number.

### 7.4 Coaching / Batch Management Enhancements

Current: batch with capacity, waitlist, pro-rated fee. Add:

- **Batch schedule:** weekdays + start/end time + room + teacher; clash detection.
- **Batch fee plan:** monthly / per-course (e.g., "HSC 2027 full course ৳12,000 in 4 instalments") / per-class.
- **Course packages:** bundle multiple subjects/batches with a discount.
- **Demo / trial class** booking linked to the CRM.
- **Batch transfer** with fee adjustment.
- **Teacher remuneration rule:** fixed per class, per student, or revenue %; generates a payable each month.
- **Attendance per batch session** with auto-SMS.
- **Weekly test + leaderboard** per batch; progress graph in the student/parent portal.
- **Batch capacity dashboard:** fill rate, waitlist, revenue per batch.

### 7.5 Exam & Result Workflow

```mermaid
stateDiagram-v2
  [*] --> Draft: Exam created
  Draft --> Scheduled: Routine + seat plan
  Scheduled --> AdmitCards: Generate admit cards (dues check optional)
  AdmitCards --> MarksEntry: Exam held
  MarksEntry --> Submitted: Subject teacher submits
  Submitted --> Moderated: Class teacher / exam controller reviews
  Moderated --> Approved: Head teacher approves
  Approved --> Published: Visible to students/guardians + SMS
  Published --> Revised: Correction with audit (MARKS_EDIT_AFTER_PUBLISH)
  Revised --> Published
```

- Marks components: **CQ / MCQ / Practical / CA** with separate pass marks (NCTB pattern).
- Use `grading_schemes` (exists) so tenants can choose GPA 5.00, percentage, letter, or madrasa schemes.
- Option: block result/admit card if dues > threshold.
- Outputs: tabulation sheet, merit list, marksheet, progress report, result SMS.

### 7.6 Attendance Automation

- Absent/late → guardian SMS (template, Bangla), configurable cutoff time, daily credit cap.
- QR-code attendance (student ID card QR scanned by teacher phone).
- Device integration (ZKTeco push API) — Phase 3.
- Staff attendance + leave → feeds payroll.
- Monthly attendance register PDF (the government-style format schools print).

### 7.7 HR & Payroll

- Salary structure (basic, house rent, medical, conveyance), deductions (absence, advance, PF), bonus (Eid).
- Monthly `payroll_runs` (exists) → payslips (PDF) → mark paid → posts to expenses.
- Coaching teacher remuneration from §7.4.
- Leave types, balances, approval.

### 7.8 Communication Hub

- SMS: templates with variables (`{student_name}`, `{due_amount}`), scheduler, audience builder (class/section/batch/dues > X/absent today), delivery reports, **per-tenant credit wallet** with purchase via RMS billing.
- Push notifications (FCM) via a PWA or a lightweight React Native/Expo guardian app.
- Teacher ↔ guardian messaging (moderated, with admin visibility).

### 7.9 Documents & Certificates

Template engine (HTML + Handlebars → real PDF): ID card (with QR), admit card, marksheet, testimonial, TC, character certificate, fee receipt, payslip. Per-tenant header/logo/signature images. Verification QR that opens a public verify page.

### 7.10 Bulk Import / Export

Excel templates for students, guardians, staff, opening dues, marks. Validate-then-commit with a row-level error report. **This is an onboarding blocker** — without it, the self-service funnel stalls at "add students".

### 7.11 Transport, Hostel, Library (finish or hide)

Either complete CRUD + UI + fees integration, or keep the feature flags **default-off** and remove them from plan comparison pages until done. Madrasa hostel (rooms, beds, meal plan, monthly hostel fee) is worth prioritising if you target Qawmi/Alia madrasas.

### 7.12 Multi-Branch

Coaching chains (e.g., 5 branches across Dhaka) need one organisation with branches: `branches` table, `branch_id` on students/batches/staff/payments, branch-scoped roles, consolidated reports. Decide this **before** you scale the schema — retrofitting is painful.

### 7.13 Public Website / Admission Portal

`<slug>.campusbaba.com` public pages: about, notices, results lookup, online admission, fee payment. Cheap to build once the API is real; strong differentiator for schools.

---

## 8. RMS (Platform Control Plane) Review — Page by Page

### 8.1 Cross-cutting RMS issues

| Issue | Detail | Recommendation |
|---|---|---|
| **Single god-role** | Every RMS user is `superadmin`; `PERMISSIONS.PLATFORM_*` codes exist but are never checked. | Platform roles: **Owner**, **Ops/Onboarding**, **Finance**, **Support (L1/L2)**, **Sales**, **Read-only/Investor**. Enforce `requirePlatformPermission()`. |
| **No MFA** | `mfa_enabled` column unused. | Mandatory TOTP; WebAuthn later. |
| **localStorage token** | XSS = full platform takeover. | httpOnly cookie only + CSRF. Short TTL + refresh. |
| **Projected ≠ actual revenue** | MRR = students × ৳15 split. | Show **Billed / Collected / Outstanding / Projected** separately; compute from `platform_invoices` + approved `platform_payment_submissions`. |
| **No dunning** | `past_due` gate exists, but no reminders, grace ladder, or auto-suspend schedule. | Dunning engine (§9.1). |
| **No tenant health** | Can't see who's at churn risk. | Health score (§8.3). |
| **No support tooling** | No tickets, no notes, no contact log. | Support module (§8.4). |
| **Audit is path-based & volatile** | See P1-11 / P0-A. | Semantic events, persisted, filterable, exportable. |
| **No platform-level approvals** | Purge with `force=true`, plan price changes, manual payment approval → single person. | Four-eyes approvals for destructive/financial actions. |
| **No environment awareness** | RMS can't tell staging vs prod. | Coloured env banner. |

### 8.2 Page-by-page

| Page | What it does well | What's missing / wrong | Improve to |
|---|---|---|---|
| **BI Overview** (`/dashboard`) | Rich KPI tiles, tier mix, quota "upsell radar". | KPIs are projections; no time range; no cohort/churn; MRR includes suspended/trialing assumptions inconsistently. | Real MRR (collected), net new MRR, churned MRR, expansion MRR, trial→paid conversion, activation rate, DAU/WAU per org, SMS credit consumption. Date-range filter. |
| **BI Ledger** (`/dashboard/bi-ledger`) | Per-org split table, filters. | Ledger is computed, not a ledger. No invoice/payment linkage. | Turn into a **true ledger**: rows = platform invoices & payments, running balance per org, export to CSV/Excel for accounting, monthly close. |
| **Organizations** (list) | Status counts, search. | No health, no last-active, no onboarding progress, no owner contact, no bulk actions, no saved filters. | Columns: plan, status, **health score**, **onboarding %**, last admin login, students (active/limit), outstanding ৳, renewal date, owner phone. Bulk: send notice, extend trial, export. |
| **Organization detail** (`/organizations/[id]`, 1,700 lines) | Quotas, admins, people tabs, governance, impersonation. | One giant client component; no timeline; no notes; no invoices tab; impersonation not read-only. | Split into tabs: **Overview · Timeline (audit) · Billing (invoices/payments) · Usage (quotas, storage, SMS) · Users & Admins · Modules/Flags · Support (tickets/notes) · Danger zone**. Read-only impersonation by default with "elevate" requiring reason + 2nd approver. |
| **Provision Org** | Detailed 4-card form, password generator. | Duplicates the public self-service wizard; no template/archetype selection beyond defaults; no data-import step. | Make it "**create on behalf of**" using the **same backend pipeline** as self-signup, plus archetype templates (School / Madrasa / Coaching / Tutor) that pre-seed classes, fee heads, grading scheme, flags. |
| **Plans & Splits** (billing) | Payment settings (bKash/Nagad/bank/QR), trial control, plans. | Plan edits apply immediately to everyone; no versioning; no add-ons (SMS packs, storage); no coupons. | **Plan versioning** (existing customers grandfathered), add-ons, coupons, annual discount, proration on upgrade. Manual payment approval queue with **evidence image**, duplicate-TrxID detection (exists) and SLA timer. |
| **Global Broadcasts** | Target by audience and tenant. | No scheduling preview, no read receipts, no channel choice. | Channels: in-app banner / email / SMS to org owners; read receipts; maintenance-window template. |
| **Audit Ledger** | Exists, filterable. | Volatile, path-based actions, no diff, no export. | Persisted, semantic, with before/after JSON diff, actor IP/UA, impersonation flag, CSV export, retention policy. |
| **Control Plane** (settings) | Global RBAC matrix, security policy, font size. | Global RBAC edits instantly affect every tenant with no preview/rollback. | Versioned policy changes with diff preview, staged rollout (% of tenants or allow-list), rollback button. Feature-flag service with per-tenant overrides & kill switches. |

### 8.3 Tenant Health Score (new)

Compute nightly per org (0–100):

| Signal | Weight |
|---|:---:|
| Admin logins in last 7 days | 20 |
| Teacher activity (attendance/marks entered) last 7 days | 20 |
| Students with ≥1 attendance record this month / total | 15 |
| Fee invoices generated this month | 15 |
| Guardian portal activations / guardians | 10 |
| Payment status (current / past-due days) | 10 |
| Open support tickets (negative) | 10 |

Buckets: **Healthy ≥70**, **At-risk 40–69**, **Critical <40** → feeds the Organisations list, BI overview and a weekly "at-risk" digest to the success team.

### 8.4 Support Module (new)

- Tickets raised from the tenant admin UI (with auto-attached org, user, page URL, browser, last API errors).
- RMS queue with SLA, assignment, internal notes, canned replies (EN/BN).
- Link ticket → impersonation session → audit trail.

---

## 9. Admin Pipeline Redesign

There are two pipelines: the **platform pipeline** (CampusBaba staff managing organisations in RMS) and the **tenant admin pipeline** (a school/coaching admin setting up and running their institution).

### 9.1 Platform (RMS) pipeline — organisation lifecycle

```mermaid
flowchart TD
  L[Lead<br/>website / sales / referral] --> S{Signup path}
  S -->|Self-service| SS[Public signup wizard]
  S -->|Assisted| AP[RMS: Provision on behalf]
  SS --> V[Verify phone OTP + email<br/>CAPTCHA, slug reserve]
  AP --> V2[Owner invited<br/>sets password + OTP]
  V --> T[Tenant created: status = trialing<br/>archetype template seeded]
  V2 --> T
  T --> OB[Onboarding checklist<br/>tracked % in RMS]
  OB --> ACT{Activated?<br/>≥ N students + 1 attendance + 1 invoice}
  ACT -->|No, day 3/7| NUDGE[Auto nudges: SMS/email<br/>+ success-team task]
  NUDGE --> OB
  ACT -->|Yes| TR[Trial ends]
  TR --> PAY{Payment received?}
  PAY -->|bKash/Nagad TrxID or gateway| APPR[Finance approval queue<br/>or auto-verify via gateway]
  APPR --> ACTIVE[Active]
  PAY -->|No| DUN[Dunning ladder]
  ACTIVE --> REN[Renewal invoice T-7 days]
  REN --> PAY
  DUN --> D1[Day 0: past_due, banner + SMS]
  D1 --> D2[Day 3: read-only mode for staff writes]
  D2 --> D3[Day 14: suspended — login → billing only]
  D3 --> D4[Day 45: export bundle generated + emailed]
  D4 --> D5[Day 90: purge request → 2nd approver → purge]
  D3 -->|Pays| ACTIVE
```

**Key changes vs today**

1. **One provisioning service** used by both self-signup and RMS (today they are separate code paths: `publicController.signupOrganization` and `superAdminController.provisionTenant`).
2. **Archetype templates:** School (Bangla medium), School (English medium), Madrasa (Alia/Qawmi), College, Coaching, Individual tutor — each seeds class levels, subjects, grading scheme, fee heads, feature flags, SMS templates. (`bdArchetypeSeeds.ts` is a good starting point.)
3. **Activation definition** and automated nudges.
4. **Graduated dunning** instead of an instant 402 wall — today `subscriptionGate` flips straight from usable to blocked. Keep **guardian/student read access** during the grace period; schools hate parents seeing an error page.
5. **Four-eyes** for purge, refunds, plan price changes, and manual payment approval above a threshold.
6. **Every step emits a semantic audit event** (`tenant.created`, `tenant.activated`, `subscription.past_due`, `tenant.suspended`, `export.generated`, `tenant.purge_requested`, `tenant.purged`).

### 9.2 Tenant admin pipeline — first-run setup

Replace "here is a dashboard, good luck" with a **guided setup checklist** (persisted, shown on the admin dashboard, progress synced to RMS):

| # | Step | Required for | Done when |
|---|---|---|---|
| 1 | Institution profile (logo, address, EIIN, signature, report header) | All | Profile saved |
| 2 | Academic session | School | Active session exists |
| 3 | Classes / sections / shifts **or** batches & schedules | School / Coaching | ≥1 class or batch |
| 4 | Subjects & subject-teacher allocation | School | Every class has subjects |
| 5 | Staff import + invites | All | ≥1 teacher active |
| 6 | Fee heads & fee structure | All | Structure for every class/batch |
| 7 | Student import (Excel) + guardian linking | All | ≥ N students |
| 8 | Opening dues import (optional) | Migrating schools | Done or skipped |
| 9 | Payment methods (bKash number/QR, gateway creds) | All | ≥1 method |
| 10 | SMS sender ID & credit purchase | Optional | Credits > 0 |
| 11 | Routine / timetable | School | Routine for ≥1 class |
| 12 | Invite guardians (bulk SMS with app link) | All | ≥30% guardians activated |
| 13 | **Go live** | All | Admin clicks "Go live" → first invoices generated |

### 9.3 Tenant admin roles (operational separation)

Today tenant roles are `admin`, `employee`, `teacher`, `student`, `parent`. Real institutions need:

| Role | Typical person | Key permissions |
|---|---|---|
| **Owner / Principal** | Head / proprietor | Everything + billing + role management |
| **Admin / Office** | Office manager | Students, staff, academics, notices |
| **Accountant** | Cashier | Fees, receipts, expenses (no deletes), daily closing |
| **Exam controller** | Senior teacher | Exams, moderation, publish |
| **Class teacher** | Teacher | Own section: attendance, remarks, guardian messages |
| **Subject teacher** | Teacher | Own subjects: marks, materials, assignments |
| **Counsellor** (coaching) | Front desk | Leads, admissions, demo classes |
| **Branch manager** | Multi-branch | Everything within one branch |
| Student / Guardian | — | Self / children only |

Implement as **seeded custom roles** on top of the existing `roles` + `role_permissions` tables (already in the schema) so tenants can clone and tweak them in `/admin/settings`.

### 9.4 Daily operational pipelines inside a tenant

```mermaid
flowchart LR
  subgraph Morning
    A1[Teacher marks attendance<br/>by 10:00] --> A2[Absent SMS job<br/>10:15]
  end
  subgraph Counter
    F1[Accountant collects fee] --> F2[Receipt PDF + SMS]
    F2 --> F3[Daily closing report<br/>cash vs system]
  end
  subgraph Monthly
    M1[1st: invoice generation] --> M2[5th: due reminder SMS]
    M2 --> M3[15th: late fine applied]
    M3 --> M4[25th: payroll run]
  end
  subgraph Exams
    E1[Marks entry] --> E2[Moderation] --> E3[Approval] --> E4[Publish + SMS]
  end
```

All of these are **background jobs** → you need BullMQ (Redis already in docker-compose) and a per-tenant job dashboard ("SMS sent today: 412, failed: 3").

---

## 10. Data Model Changes Required

### 10.1 Start using existing tables

`academic_years`, `student_enrollments`, `student_guardians`, `roles`, `role_permissions`, `grading_schemes`, `fee_heads`, `fee_invoices`, `invoice_lines`, `payment_allocations`, `waivers`, `payroll_runs`, `transport_*`, `hostel_*`, `library_loans`, `notice_targets`, `audit_logs`, `platform_invoices`, `subscriptions`, `platform_admins`.

### 10.2 New tables (all tenant tables with `tenant_id` + RLS)

| Table | Purpose |
|---|---|
| `branches` | Multi-branch orgs |
| `class_levels`, `shifts`, `subjects`, `class_subjects`, `subject_teacher_allocations` | Academic structure |
| `batch_schedules`, `course_packages`, `package_items` | Coaching |
| `leads`, `lead_activities`, `admission_forms`, `admission_applications` | CRM |
| `fee_structures`, `fine_rules`, `receipts` (immutable, numbered) | Fees |
| `exam_components`, `exam_schedules`, `result_publications` | Exams |
| `staff_attendance`, `leave_types`, `leave_requests`, `salary_structures`, `payslips` | HR |
| `teacher_remuneration_rules`, `teacher_payables` | Coaching teacher pay |
| `sms_templates`, `sms_credit_ledger`, `scheduled_jobs` | Communication |
| `document_templates`, `issued_documents` (with verify token) | Certificates |
| `import_jobs`, `import_job_rows` | Bulk import |
| `setup_checklist` | Onboarding progress |
| `support_tickets`, `ticket_messages` (platform) | Support |
| `tenant_health_snapshots` (platform) | Health score |
| `platform_roles`, `platform_admin_roles`, `approval_requests` (platform) | RMS RBAC & four-eyes |
| `plan_versions`, `addons`, `coupons` (platform) | Commercial |

### 10.3 Cross-cutting columns

- `deleted_at`, `deleted_by` (soft delete) on people, invoices, payments, marks.
- `academic_year_id` on attendance, marks, invoices, timetable.
- `branch_id` where multi-branch applies.
- `created_by`, `updated_by` everywhere (fed from `app.actor_user_id`).

---

## 11. Phased Roadmap & Effort Estimates

Estimates assume **1–2 full-stack developers**. "w" = developer-weeks.

### Phase 0 — Make it real (3–4 weeks) — **blocker for any paying customer**

| Item | Effort |
|---|:---:|
| Real Postgres data layer (Drizzle/Kysely), `withTenantTx`, non-owner DB role, migrations tool | 1.5w |
| Port all controllers off `PgRlsRepository` mongo-style chains; DTO serializers; fix `populate` dependents | 1w |
| `authorize()` on every route + CI guard; new permissions | 0.3w |
| Ownership scoping (self / children / assigned sections) | 0.5w |
| Persist platform tables (tenants, plans, admins, billing, governance, audit, refresh tokens) | 0.5w |
| Redis cache + BullMQ queue adapters | 0.3w |
| Separate platform JWT secret + audience; RMS httpOnly-only; TOTP MFA for RMS | 0.4w |
| Forgot password (OTP via SMS/email) for tenant users | 0.3w |
| Real PDF (Gotenberg/Playwright + Noto Sans Bengali) | 0.3w |
| One real SMS adapter (e.g., BulkSMSBD) + delivery webhook | 0.3w |
| Signup OTP + CAPTCHA | 0.3w |
| Real-Postgres RLS integration tests; Sentry + pino; daily backups | 0.5w |

**Exit criteria:** restart the API and all data is still there; a student token gets 403 on every admin endpoint and sees only their own records; a marksheet opens in Adobe/Chrome with correct Bangla.

### Phase 1 — Sellable core (5–6 weeks)

Academic session & promotion · Fee engine (structure, monthly invoices, waivers, receipts, dues, reminders) · Bulk import (students/guardians/staff/opening dues) · Absent → guardian SMS · Result workflow with publish · Setup checklist · Tenant roles (Owner/Accountant/Exam controller/Class teacher) · bKash tokenized checkout **or** SSLCommerz (pick one first).

### Phase 2 — Coaching & RMS (4–5 weeks)

Lead CRM & admissions · Batch schedules, course packages, batch transfer · Teacher remuneration · Weekly tests + leaderboard · MCQ timer/question bank · **RMS:** platform roles, real revenue ledger, dunning ladder, health score, onboarding % column, plan versioning, four-eyes approvals, semantic audit with diff.

### Phase 3 — Depth (6–8 weeks)

HR & payroll + leave · Documents (ID card, admit card, TC, testimonial) with verify QR · Multi-branch · Support tickets in RMS · PWA + push for guardians · Public website / admission portal · Transport & hostel completion (madrasa focus) · Library circulation.

### Phase 4 — Scale & differentiation

Biometric/ZKTeco sync · Double-entry accounting & bank reconciliation · Native guardian app · Analytics warehouse (per-tenant academic insights) · Dedicated DB per large tenant (`tenants.dedicated_db_url` already anticipated) · Marketplace for add-ons.

---

## 12. Documentation Corrections

The current docs describe the target state as if it were implemented. Update them so future contributors (and AI agents following `Agent_instruction_to_develop.md`) aren't misled:

| Doc | Claim | Reality |
|---|---|---|
| `docs/ARCHITECTURE_OVERVIEW.md` §3.2 | "Every tenant operation executes inside `RlsTenantStore.runWithTenantContext` … generating `SET LOCAL`" | AsyncLocalStorage context only; no SQL executed. |
| §3.2 | "Fail-closed: querying without `app.current_tenant` returns zero rows" | True only for the in-memory simulator. |
| §2.2 | "switches to production drivers via environment configuration" (SMS / payment) | Production drivers are stubs. |
| §5 | "Noto Sans Bengali PDF rendering" | Not a real PDF. |
| §8 | "verify-rls.ts (44 RLS tables)" | Verifies DDL text, not live policy behaviour. |
| §6.2 | Links `file:///d:/Personal-projects/...` | Broken paths on any other machine. |
| `docs/03-handover-and-runbooks.md` | Runbook assumes Postgres/PgBouncer/Redis in use | API never connects for data. |

Add a short **"Implementation status"** table at the top of `ARCHITECTURE_OVERVIEW.md` (Designed / Simulated / Implemented) and keep it current.

---

## Appendix A — Route Authorization Matrix

Target state. ✅ = allowed, 🔒 = allowed with ownership scope, ❌ = denied.

| Endpoint group | Owner/Admin | Accountant | Exam ctrl | Teacher | Student | Guardian |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `GET /students` | ✅ | ✅ | ✅ | 🔒 sections | 🔒 self | 🔒 children |
| `POST/PUT/DELETE /students` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `GET /teachers`, `/employees` | ✅ | ✅ (no salary) | ✅ (no salary) | directory only | directory only | directory only |
| `POST/PUT/DELETE /teachers`, `/employees` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/departments`, `/courses`, `/classrooms` writes | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/routines` writes | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |
| `POST /attendance`, `/attendance/bulk` | ✅ | ❌ | ❌ | 🔒 assigned, today | ❌ | ❌ |
| `PUT/DELETE /attendance/:id` (past) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `POST /exams` | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |
| `POST/PUT /exams/marks` | ✅ | ❌ | ✅ | 🔒 own subjects, pre-publish | ❌ | ❌ |
| `GET /exams/marks` | ✅ | ❌ | ✅ | 🔒 | 🔒 self, published | 🔒 children, published |
| `/payments`, `/fees` writes | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `DELETE /payments/:id` → **void** | ✅ (+reason) | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/expenses` writes | ✅ | ✅ (approve ❌) | ❌ | ❌ | ❌ | ❌ |
| `/notices` writes | ✅ | ❌ | ✅ | 🔒 own sections | ❌ | ❌ |
| `/dashboard/*` (financial) | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/billing/*` (SaaS subscription) | ✅ Owner only | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/governance` writes | ✅ Owner only | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## Appendix B — Schema Tables vs Code Usage

| Table | Used by code? | Note |
|---|:---:|---|
| `tenant_sequences`, `departments`, `staff`, `guardians`, `courses`, `class_sections`, `students`, `tenant_memberships`, `timetable_entries`, `attendance_records`, `exams`, `exam_marks`, `payments`, `expenses`, `notices`, `files`, `sms_logs`, `coaching_batches`, `batch_enrollments`, `library_books`, `invitations`, `provider_credentials` | ✅ (in-memory) | |
| `library_loans`, `transport_routes`, `hostel_rooms`, `hostel_allocations` | 🟡 | Insert-only from `BangladeshModulesService` |
| `academic_years`, `student_enrollments`, `student_guardians`, `roles`, `role_permissions`, `grading_schemes`, `mcq_questions`*, `fee_heads`, `fee_invoices`, `invoice_lines`, `payment_allocations`, `waivers`, `payroll_runs`, `notice_targets`, `transport_vehicles`, `transport_assignments`, `hostel_meals` | ❌ | Designed but unused |
| Platform: `platform_admins`, `plans`, `tenants`, `subscriptions`, `platform_invoices`, `platform_payment_settings`, `platform_payment_submissions`, `platform_notices`, `users`, `permissions`, `audit_logs` | ❌ | Replaced by in-memory Maps |

\* MCQ quizzes are stored through the generic store; verify against `mcq_questions` when migrating.

---

## Appendix C — Acceptance Checklist per Phase

**Phase 0**
- [ ] `docker compose up` + API restart → data persists.
- [ ] Two API instances behind Caddy return the same data.
- [ ] Connecting as `app_user` without `app.current_tenant` returns 0 rows from every tenant table (tested in CI against real Postgres).
- [ ] CI fails if any mutating route lacks `authorize(`.
- [ ] Student token: 403 on `DELETE /teachers/:id`, `POST /exams/marks`, `POST /attendance/bulk`, `GET /employees`, `GET /dashboard/stats`, `GET /billing/overview`.
- [ ] Student `GET /students` returns exactly 1 row; guardian returns only linked children.
- [ ] RMS login requires TOTP; no token in `localStorage`.
- [ ] Platform token rejected by tenant API and vice-versa (audience check).
- [ ] Marksheet PDF opens in Chrome & Acrobat with correct Bangla conjuncts.
- [ ] SMS reaches a real handset; delivery report updates `sms_logs`.
- [ ] Signup requires phone OTP.

**Phase 1**
- [ ] Promote a class of 100 students to the next session in < 2 minutes.
- [ ] Monthly invoices generate idempotently (running the job twice creates no duplicates).
- [ ] Accountant prints an 80 mm receipt; guardian receives SMS with receipt no.
- [ ] Import 1,000 students from Excel with row-level error report.
- [ ] Absent SMS sent within 15 min of attendance cutoff.
- [ ] Marks invisible to students until published.

**Phase 2**
- [ ] Lead → student conversion creates guardian, batch enrollment and first invoice.
- [ ] RMS shows Collected vs Projected MRR; they reconcile with approved payments.
- [ ] Dunning ladder moves a test tenant through past_due → read-only → suspended on schedule.
- [ ] Purge requires two different platform admins.
- [ ] Health score visible on Organisations list; at-risk digest emailed weekly.

---

*End of review.*
