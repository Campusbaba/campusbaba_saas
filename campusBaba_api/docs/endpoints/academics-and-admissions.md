# Academic Structure, Promotion & Admissions CRM

> 42 endpoints · Tenant auth (`x-tenant-id` + Bearer `accessToken`). CRUD resources expose `GET /` (paginated `page`, `limit` up to 200), `GET /:id`, `POST /`, `PUT /:id` (partial), and `DELETE /:id`.

## 09 - Academics Structure & Promotion (`/api/v1/academics`, 29 endpoints)

| Resource / Endpoint | Permissions | Filters / Search | Body / Notes |
| :--- | :--- | :--- | :--- |
| CRUD `/academic-years` (5) | read: `academics:read`, write: `academics:sessions:manage` | — | `{ name, startDate, endDate, isCurrent? }`. `409` on delete if enrollments exist. |
| `POST /academic-years/:id/activate` | `academics:sessions:manage` | — | Marks year as current and clears others. |
| CRUD `/class-levels` (5) | `academics:read` / `academics:write` | — | `{ name, numericLevel?, sortOrder? }`. |
| CRUD `/shifts` (5) | `academics:read` / `academics:write` | — | `{ name, startsAt, endsAt }` (`HH:MM`). |
| CRUD `/subjects` (5) | `academics:read` / `academics:write` | `classLevelId`; search `name, code` | `{ name, code, classLevelId?, fullMarks?, passMarks?, isOptional? }`. `code` unique per tenant. |
| CRUD `/subject-allocations` (5) | `academics:read` / `academics:write` | `classRoomId, teacherId, subjectId, academicYearId` | `{ classRoomId, subjectId, teacherId, academicYearId? }`. Drives teacher ABAC scoping. |
| `GET /promotions/preview` | `academics:promote` | `fromClassRoomId` *(required)*, `passPercent?` | Suggests `promote`, `retain`, or `review` per student. |
| `POST /promotions` | `academics:promote` | — | `{ fromClassRoomId, toClassRoomId?, toAcademicYearId, promoteStudentIds?, retainStudentIds?, graduate?, dryRun? }`. `toClassRoomId` required unless `graduate: true`. |
| `GET /students/:id/history` | `students:read` (ABAC) | — | Chronological `student_enrollments` for student. |

## 11 - Admissions CRM (`/api/v1/admissions`, 13 endpoints)

| Method / Path | Permission | Body / Query / Notes |
| :--- | :--- | :--- |
| CRUD `/leads` (5) | `admissions:read` / `admissions:manage` | Filters: `stage, source, assignedTo, batchId, classLevelId`; search: `studentName, guardianName, phone`. Body: `{ studentName, phone, guardianName?, email?, source?, classLevelId?, classRoomId?, batchId?, courseId?, assignedTo?, followUpAt?, notes? }`. Valid BD phone; `409` on duplicate open lead. |
| `POST /leads/:id/activities` | `admissions:manage` | `{ type: "call"\|"sms"\|"visit"\|"test"\|"note", note, followUpAt?, outcome? }` (`201`). Auto-promotes `new` → `contacted`/`visited`. |
| `GET /leads/:id/activities` | `admissions:read` | Lists lead activities newest-first. |
| `POST /leads/:id/stage` | `admissions:manage` | `{ stage: "new"\|"contacted"\|"visited"\|"test_scheduled"\|"lost", lostReason? }`. `lostReason` required when `lost`. |
| `POST /leads/:id/convert` | `admissions:manage` | `{ firstName, lastName?, gender?, dateOfBirth?, classRoomId?, batchId?, academicYearId?, rollNumber?, guardian: { firstName, lastName?, phone, relation?, email? }, admissionFee?: { feeHeadId, amount, dueDate } }` (`201`). Needs `classRoomId` or `batchId`. |
| `GET /funnel` | `admissions:read` | Query: `from?` (`YYYY-MM-DD`, default 90 days ago). |
| `GET /applications` | `admissions:read` | Query: `page, limit, status?`. |
| `GET /applications/:id` | `admissions:read` | Fetches one public application. |
| `POST /applications/:id/decision` | `admissions:manage` | `{ decision: "shortlisted"\|"waitlisted"\|"rejected", note? }`. Rejecting marks linked open lead `lost`. |
