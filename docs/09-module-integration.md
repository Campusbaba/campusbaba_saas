# CampusBaba: Module Integration Guide

> Companion to [07 — System Review & Gap Analysis](07-system-review-gap-analysis-and-rms-admin-pipeline.md) and [08 — Fixed Issues & Threat Remediation](08-fixed-issues-and-threat-remediation.md).
> This guide covers the modules built in Phase C to close the gaps listed in doc 07 §7, and the changes made to existing modules so they work with them. For each module it gives the endpoints, data, business rules, permissions, UI pages, and how it connects to the others.
>
> **Status:** all modules below are built, mounted, and covered by automated tests. `npm run verify:all` passes: RLS on 74 tables, boundaries, an authorization guard over 421 routes, and 32 legacy plus 46 new tests.

---

## Contents

1. [What was built (doc 07 §7 traceability)](#1-what-was-built-doc-07-7-traceability)
2. [How a module is put together](#2-how-a-module-is-put-together)
3. [Module reference](#3-module-reference)
   - 3.1 [Academics: sessions, structure, promotion](#31-academics--sessions-structure-promotion)
   - 3.2 [Fee engine](#32-fee-engine)
   - 3.3 [Online fee payment](#33-online-fee-payment)
   - 3.4 [Admissions CRM and public admission form](#34-admissions-crm-and-public-admission-form)
   - 3.5 [Coaching and batch management](#35-coaching-and-batch-management)
   - 3.6 [HR: staff attendance, leave, payroll](#36-hr--staff-attendance-leave-payroll)
   - 3.7 [Communication hub (SMS)](#37-communication-hub-sms)
   - 3.8 [Documents and certificates](#38-documents-and-certificates)
   - 3.9 [Bulk import](#39-bulk-import)
   - 3.10 [Operations: transport, hostel, library](#310-operations--transport-hostel-library)
   - 3.11 [Organization: branches, setup checklist, support](#311-organization--branches-setup-checklist-support)
   - 3.12 [Platform (RMS) additions](#312-platform-rms-additions)
4. [Cross-module flows](#4-cross-module-flows)
5. [Scheduled jobs](#5-scheduled-jobs)
6. [Public (unauthenticated) endpoints](#6-public-unauthenticated-endpoints)
7. [Permissions and default roles](#7-permissions-and-default-roles)
8. [Changes to existing modules](#8-changes-to-existing-modules)
9. [Configuration](#9-configuration)
10. [Data model](#10-data-model)
11. [Testing](#11-testing)
12. [Rollout checklist](#12-rollout-checklist)
13. [Known limitations and next steps](#13-known-limitations-and-next-steps)

---

## 1. What was built (doc 07 §7 traceability)

| Doc 07 | Module | Status | API mount | Admin UI |
|---|---|---|---|---|
| §7.1 Academic session & promotion | Academics | **Done** | `/api/v1/academics` | `/admin/academics` |
| §7.2 Admission & inquiry CRM | Admissions | **Done** | `/api/v1/admissions` | `/admin/admissions` |
| §7.3 Fee engine | Fees | **Done** | `/api/v1/fees` | `/admin/fees` |
| §7.13 / §7.3 Online fee payment | Fees (online) | **Done** (bKash, SSLCommerz; simulated outside production) | `/api/v1/fees/invoices/:id/pay-online`, `/api/v1/public/payments/*` | Parent and student **Payments** pages; admin **Fees → Online payments** |
| §7.4 Coaching / batch enhancements | Coaching | **Done** | `/api/v1/coaching` (feature flag `coachingBatches`) | `/admin/coaching` |
| §7.5 Exam & result workflow | Exams (existing) | **Partly done**: workflow transitions, publish SMS and batch leaderboard. CQ/MCQ components and tabulation sheets are **not built**. | `/api/v1/exams/:id/workflow` | `/admin/exams` |
| §7.6 Attendance automation | Attendance + jobs | **Partly done**: absent SMS job and staff attendance. QR and device attendance **not built**. | job `absent-sms`, `/api/v1/hr/staff-attendance` | `/admin/hr` |
| §7.7 HR & payroll | HR | **Done** | `/api/v1/hr` | `/admin/hr`, `/teacher/hr` |
| §7.8 Communication hub | Comms | **SMS done**. Push notifications and teacher–guardian messaging **not built**. | `/api/v1/comms` | `/admin/comms` |
| §7.9 Documents & certificates | Documents | **Done** | `/api/v1/documents` | `/admin/documents` |
| §7.10 Bulk import / export | Imports | **Students done** (validate, then commit). Staff, opening dues and marks templates **not built**. | `/api/v1/imports` | `/admin/import` |
| §7.11 Transport, hostel, library | Operations | **Done** (each behind its own feature flag) | `/api/v1/operations/{transport,hostel,library}` | `/admin/operations` |
| §7.12 Multi-branch | Organization | **Partly done**: branches registry only. `branch_id` scoping on records **not built**. | `/api/v1/org/branches` | `/admin/setup` |
| §7.13 Public admission portal | Public | **Done**: admission form, certificate verification, payment return | `/api/v1/public/*` | `/admission?school=<slug>`, `/verify?code=…`, `/payment-result` |
| §8.3 Tenant health score | Platform ops | **Done** | `/api/v1/superadmin/health` | RMS **Tenant Health** |
| §8.4 Support module | Org + platform ops | **Done** | `/api/v1/org/support/*`, `/api/v1/superadmin/support/*` | `/admin/setup` → Support; RMS **Support Inbox** |
| §9.1 Revenue and dunning | Platform ops | **Done** | `/api/v1/superadmin/{revenue,dunning}` | RMS **Revenue & Dunning** |
| §9.2 First-run setup | Organization | **Done** (9-step checklist) | `/api/v1/org/setup-checklist` | `/admin/setup` |

---

## 2. How a module is put together

Every new module follows the same layers. If you add a module, copy this shape; the CI guards depend on it.

```
routes/<module>Routes.ts          HTTP: zod parsing, authorize(), ABAC scope, audit, response shape
   │  uses
http/moduleKit.ts                 crud() factory, h() async wrapper, parse(), audit(), paginate(), zod helpers
   │  calls
application/modules/<module>.ts   business rules (no Express): fees.ts, students.ts, comms.ts, onlinePayments.ts, platformOps.ts
   │  uses
application/modules/store.ts      db.all/get/must/insert/update/remove + serial() — the RLS tenant store
domain/<area>/*.ts                pure engines: FeeEngine, Clash, Payroll, BtrcSmsPolicy, batches/fields
```

### 2.1 Tenant isolation (RLS)

- Each request runs inside `RlsTenantStore.runWithTenantContext({ tenantId })`. `tenantResolver` sets this context, or the scheduler sets it for each tenant. `db.*` only ever sees rows of the active tenant.
- Writes go through to PostgreSQL (production) or PGlite (development) in `tenant_records`, which has FORCE ROW LEVEL SECURITY on `app.current_tenant`.
- Each tenant table must be listed in `TENANT_RLS_TABLES` (`src/infrastructure/persistence/postgres/schema.ts`). It must also be declared in the relational model (`migrations/0003_extended_modules_rls.sql`) with `tenant_id NOT NULL`, ENABLE and FORCE RLS, and a USING / WITH CHECK policy. `npm run verify:rls` fails the build if either part is missing.

### 2.2 Authorization

- **RBAC.** Each route carries `authorize(P.X)`. `crud(router, "/path", { read: P.X, write: P.Y })` must declare both. `npm run verify:authz` parses every route file and fails on a route with no permission unless it is on the explicit public allowlist. It also checks that tenant routers are mounted behind `authenticate`.
- **ABAC.** `resolveScope(req)` returns the caller's scope:
  - `all` for staff.
  - The teacher's assigned classes and batches (including `batch_schedules.teacherId`).
  - The student's own id.
  - A guardian's linked children.

  Handlers call `assertStudentAccess(scope, studentId)` and `assertStaff(scope)`, and filter lists by `scope.studentIds`.
- **Feature flags.** `requireFeatureFlag("coachingBatches" | "transport" | "hostel" | "library")` puts a whole module behind the tenant's governance flags. Online payment checks `featureFlags.onlinePayments` inside the module.

### 2.3 The `crud()` factory

`crud(router, path, { table, entity, read, write, remove?, schema, filters?, search?, sort?, prepare?, beforeDelete?, serialize? })` produces:

| Method | Path | Notes |
|---|---|---|
| GET | `/path` | `?page&limit&q&<filter>`; paginated `{ data, pagination }` |
| GET | `/path/:id` | 404 if not in tenant |
| POST | `/path` | `schema` validated; `prepare(d, req)` enforces business rules |
| PUT | `/path/:id` | `schema.partial()`; `prepare(d, req, existing)` |
| DELETE | `/path/:id` | `remove` permission (defaults to `write`); `beforeDelete` can refuse with 409 |

Every write records an audit event: `<entity>.created|updated|deleted`.

### 2.4 Conventions

- **Money** is BDT and rounded to 2 decimals (`round2`). Invoices store `lines[]`; `net`, `paid`, `balance` and `status` are always recomputed from them.
- **Serial numbers** come from `serial(name, prefix, pad)`. They are monotonic per tenant: `RCPT-2026-000123`, `STU-0042`, `TC-2026-0007`.
- **Errors** are `AppError(status, message)`: 400 validation, 403 permission or scope, 404 not in tenant, 409 business-rule conflict, 502 upstream gateway.
- **Legacy batch fields.** The legacy `batches` and `batch_enrollments` rows use snake_case (`batch_id`, `student_id`, `teacher_staff_id`). Read them only through `src/domain/batches/fields.ts`. New writes store both spellings.
- **Time.** Business dates are Asia/Dhaka (`dhakaNow()`), and the default weekend is Friday (`institutionSettings.weekendDays`).

---

## 3. Module reference

Paths below are relative to `/api/v1`. Every tenant endpoint needs `Authorization: Bearer <token>` and the tenant host (`<slug>.campusbaba.com`, or the `x-tenant-id` header in development).

### 3.1 Academics: sessions, structure, promotion

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/academics/academic-years` | read `ACADEMICS_READ` / write `SESSIONS_MANAGE` | Sessions; only one can be `isCurrent` |
| POST | `/academics/academic-years/:id/activate` | `SESSIONS_MANAGE` | Make a session current |
| CRUD | `/academics/class-levels`, `/shifts`, `/subjects`, `/subject-allocations` | `ACADEMICS_READ` / `ACADEMICS_WRITE` | Structure. Subject codes are unique and upper-cased; pass marks ≤ full marks |
| GET | `/academics/promotions/preview` | `STUDENTS_PROMOTE` | Who would move, and seat availability |
| POST | `/academics/promotions` | `STUDENTS_PROMOTE` | `{ fromClassRoomId, toClassRoomId, toAcademicYearId, retainStudentIds?, dryRun? }` |
| GET | `/academics/students/:id/history` | `STUDENTS_READ` (scoped) | Enrollment history per session |

**Rules**

- A promotion is refused with 409 when the target class lacks seats or a student is already enrolled in the target session.
- Retained students stay in their class.
- Each move writes a `student_enrollments` row with status `promoted` or `retained`.

**UI:** `/admin/academics` has tabs for Sessions, Class levels, Shifts, Subjects, Allocations and the Promotion wizard.

### 3.2 Fee engine

```mermaid
flowchart LR
  H[Fee heads] --> S[Fee structures<br/>class / level / batch]
  S -->|monthly job or manual| I[Invoices]
  A[Ad-hoc invoice<br/>admission, exam] --> I
  I -->|waiver| I
  I -->|collect counter| R[Receipt + allocation]
  I -->|pay online| O[Online payment] -->|verified| R
  R -->|SMS| G[Guardian]
  I -->|overdue| F[Fine rules] --> I
  I --> D[Dues aging / reminders]
```

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/fees/heads` | `PAYMENTS_READ` / `FEES_STRUCTURE_MANAGE` | Codes unique; a head used by a structure can't be deleted |
| CRUD | `/fees/structures` | same | Needs `classRoomId`, `classLevelId` or `batchId`; `items[{feeHeadId, amount}]`, `frequency`, `dueDay` |
| CRUD | `/fees/fine-rules` | same | `flat` or `per_day`, `graceDays`, `maxAmount` |
| POST | `/fees/invoices/generate` | `FEES_STRUCTURE_MANAGE` | `{ period: "YYYY-MM", structureId?, dryRun? }`. **Idempotent** per student, structure and period |
| POST | `/fees/invoices` | `FEES_STRUCTURE_MANAGE` | Ad-hoc invoice |
| GET | `/fees/invoices`, `/fees/invoices/:id` | `PAYMENTS_READ` (**scoped**: guardians and students see only their own) | With receipts and waivers |
| POST | `/fees/invoices/:id/waivers` | `FEES_WAIVE` | `flat` or `percent` (≤ 100), optional per head, reason required |
| POST | `/fees/invoices/:id/collect` | `FEES_COLLECT` | `{ amount, method, reference?, note? }`. Overpayment refused. A reused MFS or bank reference is refused (409) |
| POST | `/fees/invoices/:id/void` | `FEES_VOID` | Only when nothing has been paid |
| GET | `/fees/receipts`, `/fees/receipts/:id/pdf` | `PAYMENTS_READ` | 80 mm thermal receipt PDF |
| POST | `/fees/receipts/:id/void` | `FEES_VOID` | Reverses the allocation and recomputes the invoice |
| GET | `/fees/dues` | `PAYMENTS_READ` + staff | Aging buckets 0–30 / 31–60 / 61–90 / 90+ |
| POST | `/fees/fines/apply` | `FEES_STRUCTURE_MANAGE` | `{ asOf }`. Each invoice gets at most one fine line |
| POST | `/fees/reminders` | `SMS_SEND` | Due reminders; `dryRun` defaults to **true** |
| GET | `/fees/summary` | `PAYMENTS_READ` | Billed, collected, outstanding |

**Payment methods:** `cash`, `bkash`, `nagad`, `rocket`, `bank`, `card`, `sslcommerz`, `cheque`.

**UI:** `/admin/fees` has tabs for Collect (student search, then open invoices, then receipt print), Invoices, Dues & reminders, Online payments, Receipts, Structures, Heads and Fines.

### 3.3 Online fee payment

Guardians and students pay an invoice through bKash or SSLCommerz (which covers card, Nagad, Rocket and internet banking). Settlement uses the same `collect()` path as the counter, so receipts, allocations, receipt SMS and audit behave the same.

```mermaid
sequenceDiagram
  participant P as Guardian (UI)
  participant API as CampusBaba API
  participant GW as bKash / SSLCommerz
  P->>API: POST /fees/invoices/:id/pay-online {gateway}
  API->>API: scope check, balance check, pending online_payments row
  API->>GW: createCheckout(callback = /public/payments/:gw/callback?tenant&ref)
  API-->>P: { redirectUrl, ref }
  P->>GW: pays
  GW->>API: callback (browser) and/or IPN (server)
  API->>GW: verify (bKash execute/query, SSLCommerz validation API)
  API->>API: match invoice + amount + session + tenant → fees.collect()
  API-->>P: 303 → /payment-result?status=paid|needs_review|failed|cancelled
```

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/fees/invoices/:id/pay-online` | `PAYMENTS_READ` + `assertStudentAccess` | `{ gateway: bkash\|sslcommerz\|nagad\|aamarpay, amount? }`. Amount defaults to the balance. Returns `redirectUrl` |
| GET | `/fees/online-payments` | `PAYMENTS_READ` (scoped) | Checkout history; `?status=needs_review` for the accounts office |
| GET/POST | `/public/payments/:gateway/callback` | public | Gateway return; redirects to the UI `/payment-result` |
| POST | `/public/payments/:gateway/ipn` | public | Server-to-server notification; JSON |

**Safety rules**

- **Callback data is never trusted.** The gateway is asked to verify every callback: bKash execute/query, SSLCommerz `validationserverAPI`, or an HMAC signature for the simulated gateway.
- **The verified result must match the pending checkout** on invoice, amount (to the paisa), session id (bKash `paymentID`, SSLCommerz `tran_id`) and tenant (SSLCommerz `value_b`). A verified payment that does not match is not posted. It is set to `needs_review`, and the accounts office handles it by hand.
- **No double posting.** The gateway transaction id becomes the receipt reference, and `collect()` refuses a reused reference. A replayed callback returns `already_paid` and creates no second receipt.
- **Forged requests can't change state.** An invalid callback leaves the checkout `pending`, so it cannot cancel a payment that is still in progress.
- **Counter payment in the meantime.** If the balance was settled at the counter while the payer was at the gateway, the row goes to `needs_review`, which means a refund is due.
- **Gateway choice.** Tenant gateway credentials (encrypted with AES-256-GCM in `ProviderResolver`) take precedence over platform defaults. Simulated gateways are never registered in production.
- **The SSLCommerz IPN URL** is now `/api/v1/public/payments/sslcommerz/ipn`. Before this change it pointed at a route that did not exist.

**Checkout states:** `pending` → `paid` | `failed` | `cancelled` | `needs_review`.

**UI**

- **Parent and student Payments pages:** the new **Fee invoices** card has *Pay ৳X · bKash* and *Card / Nagad / Rocket* buttons. Before redirecting, it checks that the redirect URL is https.
- **Return page:** `/payment-result` is public and shows a message for each state.
- **Admin:** `/admin/fees` → **Online payments** lists checkouts and highlights `needs_review`.

### 3.4 Admissions CRM and public admission form

```mermaid
stateDiagram-v2
  [*] --> new: lead (walk-in / phone / website / referral)
  new --> contacted: call or SMS activity
  contacted --> visited: visit activity
  visited --> applied
  new --> lost: reason required
  contacted --> lost
  applied --> admitted: convert (creates student)
```

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/admissions/leads` | `ADMISSIONS_READ` / `ADMISSIONS_MANAGE` | A second open lead for the same mobile number is refused (409). New leads always start at `new` |
| POST/GET | `/admissions/leads/:id/activities` | manage / read | `call`, `sms`, `visit`, `test`, `note` (optional `followUpAt`). Call or SMS moves the lead to `contacted`; a visit moves it to `visited` |
| POST | `/admissions/leads/:id/stage` | `ADMISSIONS_MANAGE` | `admitted` only through convert; `lost` needs a reason |
| POST | `/admissions/leads/:id/convert` | `ADMISSIONS_MANAGE` | Runs `admitStudent()` and can also create an admission-fee invoice |
| GET | `/admissions/funnel` | `ADMISSIONS_READ` | Counts per stage and source, conversion rate |
| GET | `/admissions/applications[/:id]` | `ADMISSIONS_READ` | Online applications |
| POST | `/admissions/applications/:id/decision` | `ADMISSIONS_MANAGE` | `shortlisted`, `waitlisted` or `rejected` |

`admitStudent(tenant, input)` in `application/modules/students.ts` is the single admission path, used by lead convert and by import commit. It does the following:

1. Checks the plan quota (`tenant.maxStudents`) and class or batch capacity.
2. Finds or creates the guardian by normalised Bangladeshi mobile number.
3. Issues a `STU-` serial.
4. Links `student_guardians` and updates the class counter.
5. Optionally writes `student_enrollments` and `batch_enrollments`.

**Public form**

- `GET /public/admissions/:slug` returns the institution name, class levels and open batches.
- `POST /public/admissions/:slug` needs Turnstile when it is configured and is limited to 10 per hour per IP. It creates an application plus a `website` lead, or reuses the open lead for that number.
- It is only available for tenants in `trialing`, `active` or `past_due`, and is off when `featureFlags.publicAdmissions === false`.

**UI:** `/admin/admissions` has a Kanban-style funnel, a lead list, activities, a convert dialog and applications. The public form is at `/admission?school=<slug>`.

### 3.5 Coaching and batch management

The whole router is behind the feature flag `coachingBatches`.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/coaching/batches` | `BATCHES_READ` / `BATCHES_WRITE` | Batch codes unique; capacity; monthly fee; teacher. The list includes `activeCount` |
| GET | `/coaching/batches/:id/students` | `BATCHES_READ` (scoped) | Active and waitlisted enrollments |
| POST | `/coaching/batches/:id/enroll` | `BATCHES_WRITE` | When the batch is full, the student goes on the **waitlist** |
| POST | `/coaching/batches/:id/withdraw`, `/transfer` | `BATCHES_WRITE` | Both promote the first waitlisted student |
| CRUD | `/coaching/schedules` | `BATCHES_*` | Weekly slots. A **teacher or room clash** is refused with 409. The teacher defaults to the batch teacher |
| GET | `/coaching/timetable` | `BATCHES_READ` | Week grid |
| CRUD | `/coaching/packages` | `BATCHES_*` | Course packages (bundles of batches) |
| CRUD | `/coaching/remuneration-rules` | `PAYROLL_READ` / `PAYROLL_RUN` | `fixed_monthly`, `per_class`, `per_student`, `percent_of_collection` |
| POST | `/coaching/payables/generate` | `PAYROLL_RUN` | `{ period }`. Idempotent per rule and period |
| GET | `/coaching/payables` | `PAYROLL_READ` | |
| POST | `/coaching/payables/:id/(approve\|pay\|cancel)` | `PAYROLL_RUN` | Maker-checker: the person who generated it can't approve it, unless they are an admin |
| GET | `/coaching/batches/:id/leaderboard` | `MARKS_READ` | Published exams only, competition ranking (1, 2, 2, 4) |

**UI:** `/admin/coaching` has tabs for Batches, Enrollment, Schedules and timetable, Packages, Remuneration and Payables.

### 3.6 HR: staff attendance, leave, payroll

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/hr/staff-attendance/bulk` | `STAFF_ATTENDANCE_MANAGE` | Upserts by staff member and date. Future dates refused |
| GET | `/hr/staff-attendance` | same | |
| CRUD | `/hr/leave-types` | `LEAVE_REQUEST` / `LEAVE_APPROVE` | Days per year, paid or unpaid |
| POST/GET | `/hr/leave-requests` | `LEAVE_REQUEST` | Checks balance, overlaps and the year boundary. Approvers see every request; others see their own |
| POST | `/hr/leave-requests/:id/decide` | `LEAVE_APPROVE` | Nobody can decide their own request |
| POST | `/hr/leave-requests/:id/cancel` | `LEAVE_REQUEST` | |
| GET | `/hr/leave-balance` | `LEAVE_REQUEST` | |
| CRUD | `/hr/salary-structures` | `PAYROLL_READ` / `PAYROLL_RUN` | One active structure per staff member |
| POST | `/hr/payroll/run` | `PAYROLL_RUN` | `{ period, workingDays?, dryRun }` |
| GET | `/hr/payroll/runs[/:id]` | `PAYROLL_READ` | |
| POST | `/hr/payroll/runs/:id/approve` | `PAYROLL_RUN` | Maker-checker, unless the approver is an admin |
| POST | `/hr/payroll/runs/:id/pay` | `PAYROLL_RUN` | Posts an `expense` with category `salary` |
| POST | `/hr/payroll/runs/:id/cancel` | `PAYROLL_RUN` | |
| GET | `/hr/payslips/:id/pdf` | `PAYROLL_READ` | |
| GET | `/hr/me/attendance`, `/hr/me/payslips[/:id/pdf]` | `LEAVE_REQUEST` | Staff self-service |

**How payroll is computed**

- Working days are the days in the month minus weekend days. Weekend days come from governance `institutionSettings.weekendDays` or the tenant profile, and default to Friday.
- Deductions cover absences (a half day counts as 0.5) and approved unpaid leave days.
- `computePayslip()` in `domain/hr/Payroll.ts` then works out gross pay, allowances, deductions and net pay.

**UI**

- `/admin/hr` has tabs for Leave requests, Staff attendance, Leave types, Salary structures and Payroll.
- Teachers and staff use `/teacher/hr` for "My leave & payslips".

### 3.7 Communication hub (SMS)

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/comms/templates` | `SMS_SEND` | The response includes `segments` and `encoding` (GSM_7 or UCS_2 for Bangla) |
| POST | `/comms/send` | `SMS_SEND` | `{ audience, templateId \| message, vars?, category, dryRun }`. `dryRun` defaults to **true** and returns recipients, segments and cost |
| POST/GET | `/comms/scheduled`, POST `/comms/scheduled/:id/cancel` | `SMS_SEND` | Sent by the `scheduled-messages` job |
| GET | `/comms/credits`, `/comms/logs`, `/comms/placeholders` | `SMS_SEND` | Wallet balance and ledger, delivery log, template variables |

- **Audiences:** `all_guardians`, `class`, `batch`, `staff`, `teachers`, `students_with_dues`, `custom`. Phone numbers are normalised to 8801XXXXXXXXX and de-duplicated.
- **BTRC policy:** promotional messages outside the allowed window are refused with 409. A send that would exceed the SMS credit balance is refused with 409; there is no partial send.
- **Placeholders:** `{student}`, `{guardian}`, `{class}`, `{amount}`, `{institution}`, `{date}`, `{name}` (see `/comms/placeholders`).

**UI:** `/admin/comms` has tabs for Compose (audience builder plus a cost preview), Templates, Scheduled, Credits and Logs.

### 3.8 Documents and certificates

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/documents/templates` | `DOCUMENTS_ISSUE` | Kinds: `testimonial`, `transfer_certificate`, `character_certificate`, `id_card`, `admit_card`, `custom`. `bodyHtml` is **sanitised** |
| GET | `/documents/placeholders` | same | `{{institution}}`, `{{student.name}}`, `{{student.id}}`, `{{student.roll}}`, `{{student.class}}`, `{{student.dob}}`, `{{father}}`, `{{mother}}`, `{{guardian}}`, `{{serial}}`, `{{date}}`, `{{verifyUrl}}`, `{{custom.1}}`–`{{custom.3}}` |
| POST | `/documents/issue` | same | `{ templateId, studentIds[], custom? }` gives serials `TST-`, `TC-`, `CC-`, `IDC-`, `ADM-` or `DOC-YYYY-NNNN` |
| GET | `/documents/issued`, `/documents/issued/:id/pdf` | same | A4 or ID-card PDF |
| POST | `/documents/issued/:id/revoke` | same | Verification then shows "revoked" |

**Verification**

- Each document gets a token of the form `<tenant>.<random>`; only the **SHA-256** of the random part is stored.
- `GET /public/verify/:token` compares the hash in constant time and returns only the institution, kind, serial, student name, issue date and status.
- The QR code and `{{verifyUrl}}` point to `/verify?code=<token>`.

**Template sanitising:** `sanitizeTemplateHtml` removes scripts, iframes, objects, `on*` handlers and `javascript:` links. It also removes remote `src`/`href`, `url()` and `@import`; only `data:image/*` embeds are allowed. This means a template can't be used to make the PDF renderer fetch a URL (SSRF).

**UI:** `/admin/documents` has tabs for Issue, Issued and Templates.

### 3.9 Bulk import

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/imports/students/template` | `IMPORT_RUN` | CSV with a UTF-8 BOM, so Excel shows Bangla correctly |
| POST | `/imports/students/validate` | `IMPORT_RUN` | `{ csv, fileName }`. Checks every row and saves an `import_jobs` row with status `validated` or `invalid` and a per-row error report |
| POST | `/imports/students/commit` | `IMPORT_RUN` | `{ jobId }`. Only a `validated` job, and only once. Status goes `committing` → `committed`, `partial` or `failed` |
| GET | `/imports/jobs` | `IMPORT_RUN` | |

**Validation covers:**

- Required columns (headers are matched without regard to case or spacing).
- Class lookup by name and remaining seats.
- Duplicate roll numbers and duplicate rows.
- Batch code.
- Bangladeshi mobile number format.
- The plan's student quota.

Commit uses `admitStudent()`, so imported students behave exactly like ones admitted from a lead.

**UI:** `/admin/import` is a three-step page: upload, error report, commit.

### 3.10 Operations: transport, hostel, library

Each sub-module sits behind its own feature flag (`transport`, `hostel`, `library`). These tables keep the legacy snake_case fields.

| Area | Endpoints | Key rules |
|---|---|---|
| Transport | CRUD `/operations/transport/routes`, `/stops`, `/vehicles`; `GET/POST /transport/assignments`, `POST /transport/assignments/:id/end` | Vehicle capacity is enforced. A student can have only one active assignment. GET is scoped, so guardians see only their children |
| Hostel | CRUD `/operations/hostel/rooms`, `/meal-plans`; `GET/POST /hostel/allocations`, `POST /hostel/allocations/:id/vacate` | Room gender policy. A bed can't be taken twice, and a student gets one bed. A room with residents can't be deleted |
| Library | CRUD `/operations/library/books`; `GET/POST /library/loans`, `POST /library/loans/:id/return` | At most 3 loans per student. The fine is ৳5 per day overdue, and can be waived or set for a lost book. Copy counts can't drop below the copies on loan |

Permissions are `TRANSPORT_*`, `HOSTEL_*` and `LIBRARY_*`, each with READ and WRITE.

**UI:** `/admin/operations` has tabs for Transport, Hostel and Library.

### 3.11 Organization: branches, setup checklist, support

| Method | Path | Permission | Purpose |
|---|---|---|---|
| CRUD | `/org/branches` | `BRANCHES_MANAGE` | Exactly one main branch, which can't be deleted |
| GET | `/org/setup-checklist` | `SETTINGS_MANAGE` | 9 first-run steps, each with done/total and a link (doc 07 §9.2) |
| POST/GET | `/org/support/tickets[/:id]` | `SUPPORT_TICKETS` | Tenant ↔ platform support. Internal platform notes are never returned to the tenant |
| POST | `/org/support/tickets/:id/reply`, `/close` | `SUPPORT_TICKETS` | |

**UI:** `/admin/setup` has tabs for Checklist, Branches and Support.

### 3.12 Platform (RMS) additions

These routes are mounted under `/api/v1/superadmin`. They need a platform session (httpOnly cookie plus CSRF header) and a `can(...)` permission.

| Method | Path | Platform permission | Purpose |
|---|---|---|---|
| GET | `/revenue` | `BILLING_READ` | Collected, pending and outstanding; MRR, ARR, projection; monthly series |
| GET | `/health` | `TENANTS_READ` | Health score (0–100), band and reasons for each tenant, plus usage |
| GET | `/tenants/:id/onboarding` | `TENANTS_READ` | The tenant's setup checklist |
| GET | `/dunning` | `BILLING_READ` | Renewals due within N days, and past-due tenants |
| POST | `/tenants/:id/dunning` | `BILLING_APPROVE` | Emails a renewal reminder to the tenant's superadmins and admins. At most one per 24 hours |
| POST | `/tenants/:id/sms-credits` | `BILLING_APPROVE` | Adjusts the SMS wallet (with a reason; audited) |
| GET/POST | `/support/tickets…` | `SUPPORT_MANAGE` | Inbox across tenants, replies, internal notes, status changes |

**RMS pages:** Revenue & Dunning, Tenant Health (onboarding drill-down and SMS-credit top-up), Support Inbox.

---

## 4. Cross-module flows

### 4.1 Admission to first payment

```mermaid
sequenceDiagram
  participant W as Public form
  participant C as Counsellor
  participant API
  participant G as Guardian
  W->>API: POST /public/admissions/:slug (Turnstile)
  API-->>C: application + website lead
  C->>API: activities (call → contacted, visit → visited)
  C->>API: POST /admissions/leads/:id/convert {classRoomId, admissionFee}
  API->>API: admitStudent(): quota, capacity, guardian, STU- serial
  API->>API: ad-hoc admission invoice
  G->>API: POST /fees/invoices/:id/pay-online
  API->>API: verified → collect() → receipt → SMS
```

### 4.2 Monthly fee cycle

1. **On the 1st, after 06:00 Dhaka time,** the `monthly-invoices` job creates invoices from every active structure. It is idempotent, so a restart or re-run makes no duplicates.
2. **Collection** happens at the counter (`/fees/invoices/:id/collect`) or online (§3.3). Each payment creates a receipt, recomputes the invoice and sends a receipt SMS when the tenant's SMS flag and receipt notifications are on.
3. **After the due date,** the `daily-fines` job applies fine rules, at most one fine line per invoice.
4. **Accounts** checks **Dues** aging and sends `/fees/reminders`, previewing them first with a dry run. Comms can also target `students_with_dues`.
5. **Corrections:** voiding a receipt reverses its allocation, and an invoice can only be voided when nothing has been paid on it. Both are audited.

### 4.3 Payroll to expenses

The flow runs: staff attendance and approved leave → `/hr/payroll/run` with a dry run, then for real → approval by a second person (maker-checker) → `/pay` → an `expense` with category `salary` → expense reports. Coaching teacher payables follow the same generate → approve → pay pattern.

### 4.4 Attendance to guardian SMS

When a teacher marks attendance, the `absent-sms` job (every 15 minutes, 11:00–20:00) texts each absent student's guardians once per attendance record. It respects the SMS wallet and BTRC policy.

### 4.5 Exam publish to SMS and leaderboard

The exam workflow moves to `published`, which triggers `notifyExamResultsPublished` (SMS to guardians). Published marks then appear on `/coaching/batches/:id/leaderboard`.

### 4.6 Platform revenue loop

The `dunning` job, at 7, 3, 1 and 0 days before renewal and up to 4 times while past due, sends a renewal email. The tenant submits a payment (existing billing flow), and RMS **Revenue** shows collected and pending amounts. **Tenant Health** combines activity, setup progress, dues and status.

---

## 5. Scheduled jobs

Defined in `src/jobs/tenantJobs.ts` and registered at boot when `JOBS_ENABLED=true`. Each job runs **separately for each live tenant** inside that tenant's RLS context, so a failure in one tenant does not stop the others.

| Job | Interval | Window (Asia/Dhaka) | Tenant setting | Idempotency |
|---|---|---|---|---|
| `scheduled-messages` | 60 s | any | — | A message's status changes to `sent` only once |
| `monthly-invoices` | hourly | from 06:00, once a day | `autoGenerateInvoices` (default on) | One invoice per student, structure and period |
| `daily-fines` | hourly | from 01:00, once a day | `autoApplyFines` (default on) | One fine line per invoice |
| `absent-sms` | 15 min | 11:00–20:00 | SMS flag | One message per attendance record |
| `dunning` | 6 h | 09:00–20:00 | — | At most one per tenant per day and one per 24 hours (`lastDunningAt`) |

> **Single instance:** the scheduler runs in-process. If you run more than one API instance, set `JOBS_ENABLED=false` on all but one, or move the jobs to a dedicated worker. The idempotency rules above still prevent duplicate invoices or fines if two instances overlap.

---

## 6. Public (unauthenticated) endpoints

All of them are rate limited and on the authorization guard's explicit allowlist.

| Method | Path | Limit | Protection |
|---|---|---|---|
| GET | `/public/admissions/:slug` | 60/min | Only live tenants; returns minimal fields |
| POST | `/public/admissions/:slug` | 10/h | Turnstile (when configured), zod, mobile number normalised |
| GET | `/public/verify/:token` | 30/min | Hash only; constant-time compare; minimal fields |
| GET/POST | `/public/payments/:gateway/callback` | 60/min | Verified with the gateway; matched to the checkout; redirects only to `APP_PUBLIC_URL` |
| POST | `/public/payments/:gateway/ipn` | 60/min | Same as the callback; JSON response |
| POST | `/public/signup/send-otp`, `/public/signup` | 5/h, 10/h | OTP to the owner's phone and Turnstile (see doc 08) |

---

## 7. Permissions and default roles

New tenant permissions are in `src/domain/rbac/Permissions.ts`. `superadmin` and `admin` hold every permission. The other roles get these by default, and tenants can change them in **Settings → Roles**.

| Permission | Default roles (besides admin) |
|---|---|
| `FEES_COLLECT` | accountant, employee, counsellor |
| `FEES_WAIVE`, `FEES_STRUCTURE_MANAGE` | accountant |
| `FEES_VOID` | admin only |
| `PAYMENTS_READ` | accountant, employee, counsellor; student and parent (**scoped**) |
| `ADMISSIONS_READ` / `ADMISSIONS_MANAGE` | counsellor, employee |
| `PAYROLL_READ` / `PAYROLL_RUN`, `LEAVE_APPROVE`, `STAFF_ATTENDANCE_MANAGE` | hr_manager |
| `LEAVE_REQUEST` | all staff roles |
| `SMS_SEND` | counsellor, exam_controller |
| `DOCUMENTS_ISSUE` | exam_controller |
| `IMPORT_RUN`, `BRANCHES_MANAGE`, `SESSIONS_MANAGE`, `STUDENTS_PROMOTE` | admin only |
| `SUPPORT_TICKETS` | employee |

Several checks are **separation-of-duty rules** that apply whatever the permissions say:

- Payroll runs and teacher payables need a second person to approve them (an admin can approve alone).
- Leave can't be self-approved.
- A paid invoice can't be voided.

---

## 8. Changes to existing modules

| Area | Change | Why |
|---|---|---|
| `middlewares/accessScope.ts` | Reads batch fields through `domain/batches/fields.ts`. A teacher's scope includes batches they teach in `batch_schedules` | Teachers assigned through the coaching timetable could not see their students |
| `BangladeshModulesService.ts` | Enrollments also write camelCase `batchId`/`studentId`, and batches write `teacherId` | The old and new modules read the same rows |
| `controllers/publicController.ts` | `GET /public/plans` returns `signupRequiresOtp` and `humanVerificationRequired` | The onboarding UI shows the OTP and Turnstile steps only when needed |
| `composition/container.ts`, `ProviderResolver.ts` | SSLCommerz IPN URL → `/api/v1/public/payments/sslcommerz/ipn` | The previous URL was not routed |
| `migrations/0003…sql` | `import_jobs.status` CHECK now allows `invalid`, `committing` and `partial`. New `online_payments` table | Matches what the code writes |
| `scripts/check-route-authz.ts` | Reads every `Router()` variable in a file and checks `crud(...)` declarations; allowlist extended | Sub-routers (transport, hostel, library) and the CRUD factory are now covered |
| `jobs/scheduler.ts`, `server.ts` | Per-tenant jobs registered at boot behind `JOBS_ENABLED` | Automation in §5 |
| UI `middleware.ts` | `/admission`, `/verify`, `/payment-result`, `/forgot-password` and `/support-session` are public | These pages were being redirected to login |
| UI `onboarding/page.tsx` | Owner phone OTP step and Turnstile | Signup verification (doc 08) |
| UI sidebars | Links to the new admin pages; teacher link "My leave & payslips" | Navigation |
| UI parent and student Payments | New **Fee invoices** card with Pay online | Guardians could not pay invoices |

---

## 9. Configuration

API (`campusBaba_api/.env`; every key is listed in `.env.example`, and the boundary check fails if they drift):

| Key | Default | Purpose |
|---|---|---|
| `JOBS_ENABLED` | `true` | Runs the per-tenant scheduler in this process. Set `false` on extra replicas |
| `PAYMENT_DRIVERS` | `manual` | Comma list: `manual,bkash,sslcommerz,nagad,aamarpay`. Outside production, a gateway without credentials gets a **simulated** stand-in; in production it is simply not offered |
| `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_BASE_URL` | empty / sandbox URL | Platform-default bKash merchant |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASS`, `SSLCOMMERZ_SANDBOX` | empty | Platform-default SSLCommerz store |
| `FEATURE_ONLINE_PAYMENTS` | `true` | Default for the tenant flag `onlinePayments` |
| `API_PUBLIC_URL` | — | Used to build gateway callback URLs. **Must be reachable by the gateway** |
| `APP_PUBLIC_URL` | — | Payer return page (`/payment-result`) and certificate verification links |
| `TURNSTILE_SECRET_KEY` | empty | Public admission form and signup. Turnstile is skipped when empty (development only) |

UI (`campusBaba_ui`):

| Key | Purpose |
|---|---|
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Shows the Turnstile widget on onboarding and the admission form. Nothing is rendered when it is unset |

**Per-tenant gateway credentials.** Tenants who collect into their own merchant account store credentials through the existing provider-credential settings. They are encrypted with AES-256-GCM and take precedence over the platform defaults. This needs a business decision: with platform-default credentials, the money lands in the **platform's** merchant account and must be settled to the institution.

---

## 10. Data model

All tables below are tenant tables protected by RLS. Most are new, and some legacy tables are now actually used. Runtime storage is the RLS document store (`tenant_records`); `0003_extended_modules_rls.sql` is the relational target model and is checked by `verify:rls`.

| Module | Tables |
|---|---|
| Academics | `academic_years`, `class_levels`, `shifts`, `subjects`, `subject_allocations`, `student_enrollments` |
| Fees | `fee_heads`, `fee_structures`, `fee_invoices`, `waivers`, `fine_rules`, `receipts`, `payment_allocations`, **`online_payments`** |
| Admissions | `leads`, `lead_activities`, `admission_applications`, `guardians`, `student_guardians` |
| Coaching | `batches`, `batch_enrollments`, `batch_schedules`, `course_packages`, `teacher_remuneration_rules`, `teacher_payables` |
| HR | `staff_attendance`, `leave_types`, `leave_requests`, `salary_structures`, `payroll_runs`, `payslips`, `expenses` |
| Comms | `sms_templates`, `sms_credit_ledger`, `scheduled_messages`, `sms_logs` |
| Documents | `document_templates`, `issued_documents` |
| Imports | `import_jobs` |
| Operations | `transport_routes`, `transport_stops`, `transport_vehicles`, `transport_assignments`, `hostel_rooms`, `hostel_allocations`, `hostel_meals`, `library_books`, `library_loans` |
| Organization | `branches`, `support_tickets`, `otp_codes` |

**`online_payments`:** `id`, `invoiceId`, `studentId`, `gateway`, `amount`, `status` (pending / paid / failed / cancelled / needs_review), `sessionId`, `transactionId`, `receiptId`, `receiptNo`, `initiatedBy`, `expiresAt`, `paidAt`, `failureReason`. The relational model also has a unique index on `(tenant_id, gateway, transaction_id)`.

---

## 11. Testing

| Suite | Command | Count | Covers |
|---|---|---|---|
| RLS gate | `npm run verify:rls` | 74 tables | `tenant_id NOT NULL`, ENABLE and FORCE RLS, USING / WITH CHECK |
| Boundaries | `npm run verify:boundaries` | — | No `process.env` outside config; no Express in application, domain or ports; `.env.example` in sync |
| Authorization guard | `npm run verify:authz` | 421 routes | Every route has a permission or is allowlisted; tenant routers are behind `authenticate` |
| Legacy | `ts-node tests/run-all-tests.ts` | 32 | Existing controllers |
| New | `ts-node tests/run-new-tests.ts` | 46 | Persistence 2 + security 20 + **modules 24** |
| Everything | `npm run verify:all` | — | All of the above |

The module tests (`tests/modules.test.ts`) run the real Express app against the RLS store with seeded Bangladeshi tenants:

- **Domain engines:** fees, clash detection, payroll, the template sanitiser, CSV.
- **One HTTP flow per module:** each covers its rules (409/400), scoping (a guardian gets 403 on another child) and permission denials.
- **Online payment:**
  - A forged callback is ignored.
  - A signed callback posts exactly one receipt, and a replay returns `already_paid`.
  - A verified payment that doesn't match the checkout goes to `needs_review`.
  - An unknown tenant gets 404.
- **Platform:** revenue, health, credits (finance or owner only), and the support round-trip.
- **Jobs:** a scheduled SMS is sent once, and the invoice job is idempotent.

---

## 12. Rollout checklist

1. **Database:** point `DATABASE_URL` at Postgres. Runtime migrations create `tenant_records` with FORCE RLS on first boot, so no manual DDL is needed for the document store.
2. **Configuration:**
   - Set `API_PUBLIC_URL` and `APP_PUBLIC_URL` to public https URLs.
   - Set `JOBS_ENABLED=true` on exactly one instance.
   - Set `TURNSTILE_SECRET_KEY` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
3. **Payments:**
   - Start with the **sandbox** credentials and `PAYMENT_DRIVERS=manual,bkash,sslcommerz`.
   - Register `<API_PUBLIC_URL>/api/v1/public/payments/sslcommerz/ipn` as the IPN URL in the SSLCommerz merchant panel.
   - Run one real sandbox payment from the parent portal and confirm the receipt and SMS.
   - Switch to live credentials (`SSLCOMMERZ_SANDBOX=false`, the live bKash URL).
4. **Feature flags:** turn on `coachingBatches`, `transport`, `hostel`, `library` and `onlinePayments` per plan in RMS. Modules that are off return 403 and are hidden in the UI.
5. **Roles:** review the default role grants (§7) with each institution, especially `FEES_COLLECT` for `employee`.
6. **SMS:** top up tenant SMS credits from RMS **Tenant Health**, and check that the BTRC sender ID is approved.
7. **First-run:** have each new tenant complete `/admin/setup` (the checklist leads them through sessions, classes, fee structures, import, staff and SMS).
8. **Monitoring:** watch `needs_review` online payments daily (Fees → Online payments) and the RMS **Support Inbox**.

---

## 13. Known limitations and next steps

| Item | Impact | Suggested next step |
|---|---|---|
| Exam mark components (CQ / MCQ / practical / CA), tabulation sheet, merit list, marksheet PDF | Schools still compile results outside the system | Add a `components[]` field to exam subjects with a pass mark per component; tabulation and merit endpoints; a marksheet template in Documents |
| QR and device (ZKTeco) attendance | Attendance is marked by hand | ID-card QR is already generated by Documents; add a scan endpoint and a teacher PWA screen |
| Push notifications and teacher–guardian messaging | SMS is the only channel | FCM through a PWA; moderated threads |
| Branch scoping | Branches exist, but records are not filtered by branch | Add `branchId` to students, batches, staff and receipts; branch-scoped roles; consolidated reports |
| Import templates for staff, opening dues and marks | Onboarding large institutions takes longer | Reuse the validate/commit pipeline in `importsRoutes.ts` |
| Online refunds | `needs_review` items are refunded by hand in the gateway panel | Wire `PaymentGatewayPort.refund()` to a `FEES_VOID`-protected endpoint |
| Online payment reconciliation | A checkout that is left unfinished stays `pending` until it expires | A small job that calls `queryTransaction()` for pending rows older than 30 minutes and expires the rest |
| In-process scheduler and single writer | Horizontal scaling needs care (§5) | Move jobs to a worker; move hot tables to relational tables in Postgres |
| Nagad and aamarPay real adapters | Simulated outside production only | Implement them like `BkashTokenizedGatewayAdapter` |
