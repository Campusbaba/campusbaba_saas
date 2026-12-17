# Dashboard, Financial Reports & Bangladesh Modules

> 41 endpoints · Tenant auth (`x-tenant-id` + Bearer `accessToken`).

## 19 - Dashboard & Reports (10 endpoints)

### Dashboard (`/api/v1/dashboard`)
- `GET /stats` (`dashboard:admin:read`)
- `GET /student-enrollment-ratio` (`dashboard:admin:read`) — query: `startDate?`, `endDate?`
- `GET /active-student-ratio` (`dashboard:admin:read`)
- `GET /attendance-ratio` (`dashboard:admin:read`) — query: `startDate?`, `endDate?`
- `GET /payment-table` (`dashboard:admin:read`) — query: `page?`, `limit?`, `status?`
- `GET /todays-schedule` (`academics:read`)

### Reports (`/api/v1/reports`) — router guarded by `reports:financial:read`
- `GET /income` — query: `startDate?`, `endDate?`, `groupBy?` (`day`\|`week`\|`month`\|`year`, default `month`)
- `GET /expense` — query: `startDate?`, `endDate?`, `groupBy?`
- `GET /business-projection` — query: `months?` (default 6)
- `GET /profit-loss` — query: `startDate?`, `endDate?`

## 20 - Bangladesh Modules & Storage (`/api/v1/bd`, 31 endpoints)

| Endpoint | Permission | Flag | Body / Query / Notes |
| :--- | :--- | :---: | :--- |
| `POST /files/upload-url` | `files:upload` | — | `{ module, entityType, entityId, originalName, mimeType, sizeBytes, isSensitive? }` (`201`). Returns signed `uploadUrl` & `fileId`. |
| `POST /files/upload-direct` | `files:upload` | — | `{ module, entityType, entityId, originalName, mimeType, base64Content, isSensitive? }` (`201`). JSON base64 (not multipart); magic-byte MIME verified. |
| `GET /files/:id/download-url` | `files:read` | — | Signed download URL (students/parents restricted to own `referenceId`). |
| `GET /materials` | `files:read` | — | Query: `subject?`, `batchName?`, `search?`. |
| `POST /materials` | `files:upload` | — | `{ title, subject, originalName, base64Content, mimeType?, batchName?, courseName?, description? }` (`201`). |
| `GET /materials/:id/view` | `files:read` | — | Streams raw file binary (query `download=1` for attachment). |
| `DELETE /materials/:id` | `files:upload` | — | Deletes study material. |
| `GET /batches` | `batches:read` | `coachingBatches` | Lists batches (shared with `/coaching/batches`). |
| `POST /batches` | `batches:write` | `coachingBatches` | `{ batchCode, name, nameBn?, scheduleSummary, capacity, monthlyFee, feeModel?, courseId?, teacherStaffId? }` (`201`). |
| `POST /batches/:batchId/enroll` | `batches:write` | `coachingBatches` | `{ studentId, joinDate?, siblingDiscountPct?, multiSubjectDiscountPct? }` (`201`). |
| `POST /exams/mcq/evaluate` | `marks:evaluate` | — | `{ questions: [{ id, correctOptionIndex, marks }], answers: { [id]: index\|null }, negativeMarkPerWrong? }`. |
| `POST /academics/gpa-tabulation` | `marks:read` | `gpa5Grading` | `{ enableFourthSubjectBonus?, studentsScores: [{ studentId, studentName, subjects: [{ subjectCode, subjectName, marksObtained, totalMarks, isFourthSubject? }] }] }`. |
| `POST /academics/marksheet-pdf` | `marks:read` | `gpa5Grading` | `{ schoolNameBn?, studentNameBn?, studentCode?, subjects[] }`. Returns JSON `{ marksheet, pdfBase64, mimeType }`. |
| `GET /mfs-payments` | `payments:read` | — | Query: `studentId?`. Teachers receive `403`; students/parents ABAC-scoped. |
| `POST /mfs-payments/submit` | `payments:read` (ABAC) | `onlinePayments` | `{ invoiceId, studentId, amountBdt, gateway: "bkash"\|"nagad"\|"rocket"\|"upay"\|"manual", transactionId, senderPhone, slipFileId? }` (`201`). |
| `POST /mfs-payments/:paymentId/verify` | `payments:verify_trx` | `onlinePayments` | `{ decision: "verified"\|"rejected", openInvoices? }`. |
| `POST /sms/send` | `sms:send` | `sms` | `{ to, message, senderId?, isPromotional?, preferredDriver? }`. Deducts credits. |
| `GET /sms/logs` | `sms:send` | `sms` | Lists SMS logs. |
| `GET /mcq` | `exams:read` | — | Correct answers included only for staff & teachers. |
| `POST /mcq` | `exams:write` | — | `{ title, subject, batchName?, durationMinutes?, negativeMarkPerWrong?, questions: [{ questionId?, questionText, options[], correctOptionIndex, marks? }] }` (`201`). |
| `POST /mcq/:quizId/submit` | `exams:read` | — | `{ answers: [{ questionId, selectedOptionIndex }] }` (`201`). |
| `GET /mcq/submissions` | `exams:read` | — | ABAC-scoped for students/parents. |
| `GET /assignments` | `academics:read` | — | Lists homework assignments. |
| `POST /assignments` | `exams:write` | — | `{ title, subject, dueDate, description, batchName?, maxMarks? }` (`201`). |
| `POST /assignments/:id/submit` | `academics:read` | — | `{ submissionText, attachmentUrl? }` (`201`). |
| `GET /library/books` | `library:read` | `library` | Lists books (shared with `/operations/library/books`). |
| `POST /library/books` | `library:write` | `library` | `camelCase`: `{ barcode, title, titleBn?, author, category, totalCopies, isbn? }` (`201`). |
| `GET /library/loans` | `library:read` | `library` | Lists loans. |
| `POST /library/loans` | `library:write` | `library` | `camelCase`: `{ bookId, studentId, dueDate }` (`201`). |
| `POST /transport/routes` | `transport:write` | `transport` | `camelCase`: `{ routeCode, name, nameBn?, stops: [{ name, feeBdt }], monthlyFee }` (`201`). |
| `POST /hostel/allocations` | `hostel:write` | `hostel` | `camelCase`: `{ buildingName, roomNumber, genderPolicy, bedCapacity, monthlySeatRent, studentId, bedNumber }` (`201`). |
