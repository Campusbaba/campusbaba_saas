# Fees Engine, Online Payments & Coaching Batches

> 60 endpoints · Tenant auth (`x-tenant-id` + Bearer `accessToken`). CRUD resources expose `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`.

## 10 - Fees Engine & Online Payments (`/api/v1/fees`, 31 endpoints)

| Endpoint | Permission | Body / Query / Notes |
| :--- | :--- | :--- |
| CRUD `/heads` (5) | `payments:read` / `fees:structure:manage` | Search: `name, code`. `{ name, code, category?: "tuition"\|"admission"\|"exam"\|"transport"\|"hostel"\|"library"\|"session"\|"other", isRefundable? }`. `409` on delete if used. |
| CRUD `/structures` (5) | `payments:read` / `fees:structure:manage` | Filters: `classRoomId, batchId, academicYearId`. `{ name, academicYearId?, classRoomId?, classLevelId?, batchId?, items: [{ feeHeadId, amount }], frequency?: "monthly"\|"termly"\|"yearly"\|"one_time", dueDay?: 1..28, isActive? }`. Needs one of `classRoomId`/`classLevelId`/`batchId`. |
| CRUD `/fine-rules` (5) | `payments:read` / `fees:structure:manage` | `{ name, graceDays?, kind: "flat"\|"per_day"\|"percent", amount, maxAmount?, isActive? }`. |
| `POST /invoices/generate` | `fees:structure:manage` | `{ period?, structureId?, dryRun? }` (`YYYY-MM`, idempotent). |
| `POST /invoices` | `fees:structure:manage` | `{ studentId, lines: [{ feeHeadId, amount }], dueDate, note? }` (`201`). |
| `GET /invoices` | `payments:read` (ABAC) | Query: `page, limit, status, studentId, period, classRoomId`. Teachers receive `[]`. |
| `GET /invoices/:id` | `payments:read` (ABAC) | Includes student, `receipts`, `waivers`. |
| `POST /invoices/:id/waivers` | `fees:waive` | `{ kind: "flat"\|"percent", value, feeHeadId?, reason }`. |
| `POST /invoices/:id/collect` | `fees:collect` | `{ amount, method, reference?, note? }` (`201`). `method`: `cash`\|`bkash`\|`nagad`\|`rocket`\|`bank`\|`card`\|`sslcommerz`\|`cheque`. |
| `POST /invoices/:id/pay-online` | `payments:read` (ABAC, flag `onlinePayments`) | `{ gateway: "bkash"\|"sslcommerz"\|"nagad"\|"aamarpay", amount? }` (`201`). Returns `{ ref, gateway, amount, redirectUrl, expiresAt }`. |
| `GET /online-payments` | `payments:read` (ABAC) | Query: `page, limit, status?`. |
| `POST /invoices/:id/void` | `fees:void` | `{ reason }` (min 3 chars). |
| `GET /receipts` | `payments:read` (ABAC) | Query: `page, limit, from?, to?, method?`. |
| `GET /receipts/:id/pdf` | `payments:read` (ABAC) | Returns `application/pdf` (80mm thermal receipt). |
| `POST /receipts/:id/void` | `fees:void` | `{ reason }` (min 3 chars). |
| `GET /dues` | `payments:read` (staff) | Query: `page, limit, asOf?, classRoomId?`. Buckets: `current`, `1-30`, `31-60`, `61-90`, `90+`. |
| `POST /fines/apply` | `fees:structure:manage` | `{ asOf? }`. |
| `POST /reminders` | `sms:send` | `{ minBalance?, classRoomId?, dryRun? }` (defaults `dryRun: true`). |
| `GET /summary` | `payments:read` (staff) | Today/month totals, outstanding, overdue count, `byMethod`. |

## 12 - Coaching & Batches (`/api/v1/coaching`, 29 endpoints)

Entire router is guarded by feature flag **`coachingBatches`**.

| Endpoint | Permission | Body / Query / Notes |
| :--- | :--- | :--- |
| CRUD `/batches` (5) | `batches:read` / `batches:write` | Filters: `status, courseId, teacherId`; search: `name, batchCode, batch_code`. `{ name, nameBn?, batchCode, courseId?, subjectIds?, teacherId?, capacity, monthlyFee?, feeModel?, startDate?, endDate?, room?, admissionOpen?, status? }`. |
| `GET /batches/:id/students` | `batches:read` (ABAC) | Active & waitlisted enrollments. |
| `POST /batches/:id/enroll` | `batches:write` | `{ studentId, discountPct?, allowWaitlist? }` (`201`). |
| `POST /batches/:id/withdraw` | `batches:write` | `{ studentId, reason }`. Auto-promotes oldest waitlisted student. |
| `POST /batches/:id/transfer` | `batches:write` | `{ studentId, toBatchId, reason }`. Auto-promotes source waitlist. |
| `GET /batches/:id/leaderboard` | `marks:read` (ABAC) | Query: `examId?, top?` (1–200, default 20). Published exams only. |
| CRUD `/schedules` (5) | `batches:read` / `batches:write` | Filters: `batchId, teacherId, dayOfWeek`. `{ batchId, dayOfWeek: 0..6, startsAt, endsAt, teacherId?, subjectId?, room? }`. Clash-checked (`409`). |
| `GET /timetable` | `batches:read` (ABAC) | Query: `teacherId?, batchId?`. Grouped by `dayOfWeek` `0..6`. |
| CRUD `/packages` (5) | `batches:read` / `batches:write` | `{ name, batchIds[], price, durationMonths, installments?, isActive? }`. |
| CRUD `/remuneration-rules` (5) | `payroll:read` / `payroll:run` | Filters: `teacherId, batchId`. `{ teacherId, batchId?, kind: "per_class"\|"per_student"\|"percent_of_collection"\|"fixed_monthly", amount, isActive? }`. |
| `POST /payables/generate` | `payroll:run` | `{ period, dryRun? }` (`YYYY-MM`). |
| `GET /payables` | `payroll:read` | Query: `page, limit, period?, teacherId?, status?`. |
| `POST /payables/:id/:action` | `payroll:run` | `:action` is `approve` \| `pay` \| `cancel`. Body: `{ method?, reference?, reason? }`. Maker-checker on `approve` unless `admin`. |
