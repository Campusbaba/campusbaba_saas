# HR & Payroll, Communications (SMS), Documents & Bulk Imports

> 53 endpoints · Tenant auth (`x-tenant-id` + Bearer `accessToken`). CRUD resources expose `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`.

## 13 - HR & Payroll (`/api/v1/hr`, 27 endpoints)

| Endpoint | Permission | Body / Query / Notes |
| :--- | :--- | :--- |
| `POST /staff-attendance/bulk` | `attendance:staff:manage` | `{ date, records: [{ staffId, status: "present"\|"absent"\|"late"\|"half_day"\|"leave", checkIn?, checkOut?, note? }] }`. Future dates rejected. |
| `GET /staff-attendance` | `attendance:staff:manage` | Query: `period` (`YYYY-MM`) **or** `date` (`YYYY-MM-DD`) *(one required)*, `staffId?`. |
| CRUD `/leave-types` (5) | `hr:leave:request` / `hr:leave:approve` | `{ name, code, daysPerYear, paid?, isActive? }`. `409` on delete if in use. |
| `POST /leave-requests` | `hr:leave:request` | `{ leaveTypeId, from, to, reason, staffId? }` (`201`). Approvers may supply `staffId`. Cannot cross a year boundary. |
| `GET /leave-requests` | `hr:leave:request` | Query: `page, limit, status?, staffId?`. Own requests unless `hr:leave:approve`. |
| `POST /leave-requests/:id/decide` | `hr:leave:approve` | `{ decision: "approved"\|"rejected", note? }`. Cannot decide own request. |
| `POST /leave-requests/:id/cancel` | `hr:leave:request` | Pending or future-approved requests only. |
| `GET /leave-balance` | `hr:leave:request` | Query: `staffId?` (approvers only). |
| CRUD `/salary-structures` (5) | `payroll:read` / `payroll:run` | Filter: `staffId`. `{ staffId, basic, allowances: [{ name, amount, kind: "flat"\|"percent_of_basic" }], deductions: [...], effectiveFrom, bankAccount?, mfsNumber?, isActive? }`. One active structure per staff. |
| `POST /payroll/run` | `payroll:run` | `{ period, workingDays?, dryRun? }`. `200` on `dryRun`, `201` on commit. |
| `GET /payroll/runs` | `payroll:read` | Lists payroll runs newest period first. |
| `GET /payroll/runs/:id` | `payroll:read` | Run + generated `payslips`. |
| `POST /payroll/runs/:id/approve` | `payroll:run` | Maker-checker unless `admin`. |
| `POST /payroll/runs/:id/pay` | `payroll:run` | `{ method?: "cash"\|"bank-transfer"\|"cheque", reference? }`. Posts a `salary` expense. |
| `POST /payroll/runs/:id/cancel` | `payroll:run` | Cancels `draft` or `approved` run. |
| `GET /payslips/:id/pdf` | `payroll:read` | Returns `application/pdf`. |
| `GET /me/attendance` | `hr:leave:request` | Query: `period?` (default current month). |
| `GET /me/payslips` | `hr:leave:request` | Caller's `approved` and `paid` payslips. |
| `GET /me/payslips/:id/pdf` | `hr:leave:request` | Returns `application/pdf` for caller's own approved/paid payslip. |

## 14 - Communications (SMS) (`/api/v1/comms`, 12 endpoints)

All routes require `sms:send`.

| Endpoint | Body / Query / Notes |
| :--- | :--- |
| CRUD `/templates` (5) | Filter: `category`. `{ name, body, category?: "transactional"\|"promotional"\|"attendance"\|"fees"\|"exam"\|"general", isActive? }`. Responses include `segments` and `encoding`. |
| `POST /send` | `{ audience: { type, classRoomId?, batchId?, phones?, minDue? }, templateId?, message?, isPromotional?, dryRun? }` (defaults `dryRun: true`). `audience.type`: `all_guardians`\|`class`\|`batch`\|`staff`\|`teachers`\|`students_with_dues`\|`custom`. |
| `POST /scheduled` | Same as `/send` without `dryRun`, plus `sendAt` (ISO-8601 datetime with offset, 1 min – 90 days in future) (`201`). |
| `GET /scheduled` | Query: `page, limit`. |
| `POST /scheduled/:id/cancel` | Cancels a `scheduled` message. |
| `GET /credits` | Returns `balance`, `usedThisMonth`, and last 100 `ledger` entries. |
| `GET /logs` | Query: `page, limit, status?, category?`. |
| `GET /placeholders` | Returns `["student","guardian","class","amount","institution","date","name"]`. |

## 15 - Documents & Certificates (`/api/v1/documents`, 10 endpoints)

All routes require `documents:issue`.

| Endpoint | Body / Query / Notes |
| :--- | :--- |
| CRUD `/templates` (5) | Filter: `kind`. `{ name, kind: "testimonial"\|"transfer_certificate"\|"character_certificate"\|"id_card"\|"admit_card"\|"custom", bodyHtml, paper?: "A4"\|"ID_CARD", landscape?, isActive? }`. HTML sanitized server-side. |
| `GET /placeholders` | Returns supported template placeholders (`institution`, `student.name`, `serial`, `verifyUrl`, `custom.1..3`, etc.). |
| `POST /issue` | `{ templateId, studentIds[], custom? }` (1–500 students, up to 3 custom strings) (`201`). Returns `verifyToken` (`<tenant>.<secret>`). |
| `GET /issued` | Query: `page, limit, studentId?, kind?, q?`. |
| `GET /issued/:id/pdf` | Returns `application/pdf` (stamps `REVOKED` if revoked). |
| `POST /issued/:id/revoke` | `{ reason }` (min 3 chars). |

## 16 - Bulk Imports (`/api/v1/imports`, 4 endpoints)

All routes require `data:import`.

| Endpoint | Body / Notes |
| :--- | :--- |
| `GET /students/template` | Downloads UTF-8 BOM `text/csv` template. |
| `POST /students/validate` | `{ csv, fileName? }` (JSON string, max 5,000 rows / 5 MB). Returns `{ jobId, status, totalRows, errorCount, errors, preview }`. |
| `POST /students/commit` | `{ jobId }`. Commits a `validated` job once (`409` otherwise). |
| `GET /jobs` | Query: `page, limit`. |
