# CampusBaba API — Master Endpoint Index

> **Total mounted endpoints:** 423 (verified against `src/app.ts` and `src/routes/index.ts`).
> Import [`../postman/CampusBaba_API.postman_collection.json`](../postman/CampusBaba_API.postman_collection.json) to test all 423 endpoints in Postman.

## Summary by Mount Prefix

| Prefix | Count | Auth | Detailed Reference |
| :--- | :---: | :--- | :--- |
| `/health`, `/ready` | 2 | Public | [system-and-public.md](endpoints/system-and-public.md) |
| `/api/v1/public` | 11 | Public | [system-and-public.md](endpoints/system-and-public.md) |
| `/api/v1/superadmin` | 53 | SuperAdmin cookie/Bearer (`login` & `GET /plans` public) | [superadmin-rms.md](endpoints/superadmin-rms.md) |
| `/api/v1/auth` | 11 | Tenant context (public for login/register/reset/refresh/logout; JWT for rest) | [auth-and-governance.md](endpoints/auth-and-governance.md) |
| `/api/v1/billing` | 2 | Tenant JWT (`admin`/`superadmin`) | [auth-and-governance.md](endpoints/auth-and-governance.md) |
| `/api/v1/students` | 6 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/parents` | 6 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/teachers` | 6 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/employees` | 6 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/departments` | 5 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/courses` | 5 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/classrooms` | 7 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/attendance` | 7 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/routines` | 7 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/exams` | 14 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/payments` | 9 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/expenses` | 6 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/notices` | 7 | Tenant JWT | [core-erp.md](endpoints/core-erp.md) |
| `/api/v1/academics` | 29 | Tenant JWT | [academics-and-admissions.md](endpoints/academics-and-admissions.md) |
| `/api/v1/fees` | 31 | Tenant JWT | [fees-and-coaching.md](endpoints/fees-and-coaching.md) |
| `/api/v1/admissions` | 13 | Tenant JWT | [academics-and-admissions.md](endpoints/academics-and-admissions.md) |
| `/api/v1/coaching` | 29 | Tenant JWT (`coachingBatches` flag) | [fees-and-coaching.md](endpoints/fees-and-coaching.md) |
| `/api/v1/hr` | 27 | Tenant JWT | [hr-comms-documents-imports.md](endpoints/hr-comms-documents-imports.md) |
| `/api/v1/comms` | 12 | Tenant JWT | [hr-comms-documents-imports.md](endpoints/hr-comms-documents-imports.md) |
| `/api/v1/documents` | 10 | Tenant JWT | [hr-comms-documents-imports.md](endpoints/hr-comms-documents-imports.md) |
| `/api/v1/imports` | 4 | Tenant JWT | [hr-comms-documents-imports.md](endpoints/hr-comms-documents-imports.md) |
| `/api/v1/operations` | 39 | Tenant JWT (`transport`/`hostel`/`library` flags) | [operations-and-organization.md](endpoints/operations-and-organization.md) |
| `/api/v1/org` | 11 | Tenant JWT | [operations-and-organization.md](endpoints/operations-and-organization.md) |
| `/api/v1/dashboard` | 6 | Tenant JWT | [dashboard-reports-and-bd.md](endpoints/dashboard-reports-and-bd.md) |
| `/api/v1/reports` | 4 | Tenant JWT | [dashboard-reports-and-bd.md](endpoints/dashboard-reports-and-bd.md) |
| `/api/v1/bd` | 31 | Tenant JWT (per-route feature flags) | [dashboard-reports-and-bd.md](endpoints/dashboard-reports-and-bd.md) |
| `/api/v1/governance` | 7 | Tenant JWT | [auth-and-governance.md](endpoints/auth-and-governance.md) |

## All 423 Routes

```text
GET     /health
GET     /ready

POST    /api/v1/superadmin/login
GET     /api/v1/superadmin/plans
POST    /api/v1/superadmin/logout
GET     /api/v1/superadmin/me
POST    /api/v1/superadmin/me/password
POST    /api/v1/superadmin/mfa/enroll
POST    /api/v1/superadmin/mfa/verify
POST    /api/v1/superadmin/mfa/disable
GET     /api/v1/superadmin/staff
POST    /api/v1/superadmin/staff
PUT     /api/v1/superadmin/staff/:id
DELETE  /api/v1/superadmin/staff/:id
GET     /api/v1/superadmin/approvals
POST    /api/v1/superadmin/approvals/:id/decision
GET     /api/v1/superadmin/dashboard-stats
GET     /api/v1/superadmin/audit-logs
GET     /api/v1/superadmin/billing/settings
PUT     /api/v1/superadmin/billing/settings
GET     /api/v1/superadmin/billing/payments
POST    /api/v1/superadmin/billing/payments/:id/approve
POST    /api/v1/superadmin/billing/payments/:id/reject
POST    /api/v1/superadmin/plans
GET     /api/v1/superadmin/governance
PUT     /api/v1/superadmin/governance/policy
PUT     /api/v1/superadmin/governance/rbac
GET     /api/v1/superadmin/governance/tenants/:tenantKey
PUT     /api/v1/superadmin/governance/tenants/:tenantKey
GET     /api/v1/superadmin/tenants
POST    /api/v1/superadmin/tenants
GET     /api/v1/superadmin/tenants/:id/details
PUT     /api/v1/superadmin/tenants/:id
POST    /api/v1/superadmin/tenants/:id/trial
POST    /api/v1/superadmin/tenants/:id/suspend
POST    /api/v1/superadmin/tenants/:id/activate
POST    /api/v1/superadmin/tenants/:id/export
POST    /api/v1/superadmin/tenants/:id/impersonate
DELETE  /api/v1/superadmin/tenants/:id
POST    /api/v1/superadmin/tenants/:id/admins
PUT     /api/v1/superadmin/tenants/:id/admins/:userId
DELETE  /api/v1/superadmin/tenants/:id/admins/:userId
GET     /api/v1/superadmin/revenue
GET     /api/v1/superadmin/health
GET     /api/v1/superadmin/tenants/:id/onboarding
GET     /api/v1/superadmin/dunning
POST    /api/v1/superadmin/tenants/:id/dunning
POST    /api/v1/superadmin/tenants/:id/sms-credits
GET     /api/v1/superadmin/support/tickets
GET     /api/v1/superadmin/support/tickets/:tenant/:ticketId
POST    /api/v1/superadmin/support/tickets/:tenant/:ticketId/reply
GET     /api/v1/superadmin/notices
POST    /api/v1/superadmin/notices
PUT     /api/v1/superadmin/notices/:id
DELETE  /api/v1/superadmin/notices/:id

GET     /api/v1/public/plans
GET     /api/v1/public/tenant/:slug
GET     /api/v1/public/check-subdomain/:slug
POST    /api/v1/public/signup/send-otp
POST    /api/v1/public/signup
GET     /api/v1/public/admissions/:slug
POST    /api/v1/public/admissions/:slug
GET     /api/v1/public/verify/:token
GET     /api/v1/public/payments/:gateway/callback
POST    /api/v1/public/payments/:gateway/callback
POST    /api/v1/public/payments/:gateway/ipn

POST    /api/v1/auth/login
POST    /api/v1/auth/register
POST    /api/v1/auth/forgot-password
POST    /api/v1/auth/reset-password
POST    /api/v1/auth/refresh
POST    /api/v1/auth/logout
GET     /api/v1/auth/me
POST    /api/v1/auth/change-password
PUT     /api/v1/auth/credentials
POST    /api/v1/auth/invitations
DELETE  /api/v1/auth/invitations/:id

GET     /api/v1/billing/overview
POST    /api/v1/billing/payments

POST    /api/v1/students
GET     /api/v1/students
GET     /api/v1/students/stats
GET     /api/v1/students/:id
PUT     /api/v1/students/:id
DELETE  /api/v1/students/:id

POST    /api/v1/parents
GET     /api/v1/parents
GET     /api/v1/parents/:id
GET     /api/v1/parents/:id/children
PUT     /api/v1/parents/:id
DELETE  /api/v1/parents/:id

POST    /api/v1/teachers
GET     /api/v1/teachers
GET     /api/v1/teachers/stats
GET     /api/v1/teachers/:id
PUT     /api/v1/teachers/:id
DELETE  /api/v1/teachers/:id

POST    /api/v1/employees
GET     /api/v1/employees
GET     /api/v1/employees/stats
GET     /api/v1/employees/:id
PUT     /api/v1/employees/:id
DELETE  /api/v1/employees/:id

POST    /api/v1/departments
GET     /api/v1/departments
GET     /api/v1/departments/:id
PUT     /api/v1/departments/:id
DELETE  /api/v1/departments/:id

POST    /api/v1/courses
GET     /api/v1/courses
GET     /api/v1/courses/:id
PUT     /api/v1/courses/:id
DELETE  /api/v1/courses/:id

POST    /api/v1/classrooms
GET     /api/v1/classrooms
GET     /api/v1/classrooms/teacher/:teacherId
GET     /api/v1/classrooms/:id
GET     /api/v1/classrooms/:id/students
PUT     /api/v1/classrooms/:id
DELETE  /api/v1/classrooms/:id

POST    /api/v1/attendance
POST    /api/v1/attendance/bulk
GET     /api/v1/attendance
GET     /api/v1/attendance/stats
GET     /api/v1/attendance/classroom/:classRoomId
PUT     /api/v1/attendance/:id
DELETE  /api/v1/attendance/:id

POST    /api/v1/routines
GET     /api/v1/routines
GET     /api/v1/routines/classroom/:classRoomId
GET     /api/v1/routines/teacher/:teacherId
GET     /api/v1/routines/:id
PUT     /api/v1/routines/:id
DELETE  /api/v1/routines/:id

POST    /api/v1/exams/marks
GET     /api/v1/exams/marks
GET     /api/v1/exams/marks/classroom/:classRoomId
GET     /api/v1/exams/marks/student/:studentId
GET     /api/v1/exams/marks/:id
PUT     /api/v1/exams/marks/:id
DELETE  /api/v1/exams/marks/:id
POST    /api/v1/exams/:id/workflow
POST    /api/v1/exams
GET     /api/v1/exams
GET     /api/v1/exams/classroom/:classRoomId
GET     /api/v1/exams/:id
PUT     /api/v1/exams/:id
DELETE  /api/v1/exams/:id

POST    /api/v1/payments
GET     /api/v1/payments
GET     /api/v1/payments/stats
GET     /api/v1/payments/enrollments
GET     /api/v1/payments/student/:studentId
GET     /api/v1/payments/:id
PUT     /api/v1/payments/:id
PATCH   /api/v1/payments/:id/activate-student
DELETE  /api/v1/payments/:id

POST    /api/v1/expenses
GET     /api/v1/expenses
GET     /api/v1/expenses/stats
GET     /api/v1/expenses/:id
PUT     /api/v1/expenses/:id
DELETE  /api/v1/expenses/:id

POST    /api/v1/notices
GET     /api/v1/notices/teacher/:teacherId
GET     /api/v1/notices
GET     /api/v1/notices/active
GET     /api/v1/notices/:id
PUT     /api/v1/notices/:id
DELETE  /api/v1/notices/:id

GET     /api/v1/academics/academic-years
GET     /api/v1/academics/academic-years/:id
POST    /api/v1/academics/academic-years
PUT     /api/v1/academics/academic-years/:id
DELETE  /api/v1/academics/academic-years/:id
POST    /api/v1/academics/academic-years/:id/activate
GET     /api/v1/academics/class-levels
GET     /api/v1/academics/class-levels/:id
POST    /api/v1/academics/class-levels
PUT     /api/v1/academics/class-levels/:id
DELETE  /api/v1/academics/class-levels/:id
GET     /api/v1/academics/shifts
GET     /api/v1/academics/shifts/:id
POST    /api/v1/academics/shifts
PUT     /api/v1/academics/shifts/:id
DELETE  /api/v1/academics/shifts/:id
GET     /api/v1/academics/subjects
GET     /api/v1/academics/subjects/:id
POST    /api/v1/academics/subjects
PUT     /api/v1/academics/subjects/:id
DELETE  /api/v1/academics/subjects/:id
GET     /api/v1/academics/subject-allocations
GET     /api/v1/academics/subject-allocations/:id
POST    /api/v1/academics/subject-allocations
PUT     /api/v1/academics/subject-allocations/:id
DELETE  /api/v1/academics/subject-allocations/:id
GET     /api/v1/academics/promotions/preview
POST    /api/v1/academics/promotions
GET     /api/v1/academics/students/:id/history

GET     /api/v1/fees/heads
GET     /api/v1/fees/heads/:id
POST    /api/v1/fees/heads
PUT     /api/v1/fees/heads/:id
DELETE  /api/v1/fees/heads/:id
GET     /api/v1/fees/structures
GET     /api/v1/fees/structures/:id
POST    /api/v1/fees/structures
PUT     /api/v1/fees/structures/:id
DELETE  /api/v1/fees/structures/:id
GET     /api/v1/fees/fine-rules
GET     /api/v1/fees/fine-rules/:id
POST    /api/v1/fees/fine-rules
PUT     /api/v1/fees/fine-rules/:id
DELETE  /api/v1/fees/fine-rules/:id
POST    /api/v1/fees/invoices/generate
POST    /api/v1/fees/invoices
GET     /api/v1/fees/invoices
GET     /api/v1/fees/invoices/:id
POST    /api/v1/fees/invoices/:id/waivers
POST    /api/v1/fees/invoices/:id/collect
POST    /api/v1/fees/invoices/:id/pay-online
GET     /api/v1/fees/online-payments
POST    /api/v1/fees/invoices/:id/void
GET     /api/v1/fees/receipts
GET     /api/v1/fees/receipts/:id/pdf
POST    /api/v1/fees/receipts/:id/void
GET     /api/v1/fees/dues
POST    /api/v1/fees/fines/apply
POST    /api/v1/fees/reminders
GET     /api/v1/fees/summary

GET     /api/v1/admissions/leads
GET     /api/v1/admissions/leads/:id
POST    /api/v1/admissions/leads
PUT     /api/v1/admissions/leads/:id
DELETE  /api/v1/admissions/leads/:id
POST    /api/v1/admissions/leads/:id/activities
GET     /api/v1/admissions/leads/:id/activities
POST    /api/v1/admissions/leads/:id/stage
POST    /api/v1/admissions/leads/:id/convert
GET     /api/v1/admissions/funnel
GET     /api/v1/admissions/applications
GET     /api/v1/admissions/applications/:id
POST    /api/v1/admissions/applications/:id/decision

GET     /api/v1/coaching/batches
GET     /api/v1/coaching/batches/:id
POST    /api/v1/coaching/batches
PUT     /api/v1/coaching/batches/:id
DELETE  /api/v1/coaching/batches/:id
GET     /api/v1/coaching/batches/:id/students
POST    /api/v1/coaching/batches/:id/enroll
POST    /api/v1/coaching/batches/:id/withdraw
POST    /api/v1/coaching/batches/:id/transfer
GET     /api/v1/coaching/schedules
GET     /api/v1/coaching/schedules/:id
POST    /api/v1/coaching/schedules
PUT     /api/v1/coaching/schedules/:id
DELETE  /api/v1/coaching/schedules/:id
GET     /api/v1/coaching/timetable
GET     /api/v1/coaching/packages
GET     /api/v1/coaching/packages/:id
POST    /api/v1/coaching/packages
PUT     /api/v1/coaching/packages/:id
DELETE  /api/v1/coaching/packages/:id
GET     /api/v1/coaching/remuneration-rules
GET     /api/v1/coaching/remuneration-rules/:id
POST    /api/v1/coaching/remuneration-rules
PUT     /api/v1/coaching/remuneration-rules/:id
DELETE  /api/v1/coaching/remuneration-rules/:id
POST    /api/v1/coaching/payables/generate
GET     /api/v1/coaching/payables
POST    /api/v1/coaching/payables/:id/:action(approve|pay|cancel)
GET     /api/v1/coaching/batches/:id/leaderboard

POST    /api/v1/hr/staff-attendance/bulk
GET     /api/v1/hr/staff-attendance
GET     /api/v1/hr/leave-types
GET     /api/v1/hr/leave-types/:id
POST    /api/v1/hr/leave-types
PUT     /api/v1/hr/leave-types/:id
DELETE  /api/v1/hr/leave-types/:id
POST    /api/v1/hr/leave-requests
GET     /api/v1/hr/leave-requests
POST    /api/v1/hr/leave-requests/:id/decide
POST    /api/v1/hr/leave-requests/:id/cancel
GET     /api/v1/hr/leave-balance
GET     /api/v1/hr/salary-structures
GET     /api/v1/hr/salary-structures/:id
POST    /api/v1/hr/salary-structures
PUT     /api/v1/hr/salary-structures/:id
DELETE  /api/v1/hr/salary-structures/:id
POST    /api/v1/hr/payroll/run
GET     /api/v1/hr/payroll/runs
GET     /api/v1/hr/payroll/runs/:id
POST    /api/v1/hr/payroll/runs/:id/approve
POST    /api/v1/hr/payroll/runs/:id/pay
POST    /api/v1/hr/payroll/runs/:id/cancel
GET     /api/v1/hr/payslips/:id/pdf
GET     /api/v1/hr/me/attendance
GET     /api/v1/hr/me/payslips
GET     /api/v1/hr/me/payslips/:id/pdf

GET     /api/v1/comms/templates
GET     /api/v1/comms/templates/:id
POST    /api/v1/comms/templates
PUT     /api/v1/comms/templates/:id
DELETE  /api/v1/comms/templates/:id
POST    /api/v1/comms/send
POST    /api/v1/comms/scheduled
GET     /api/v1/comms/scheduled
POST    /api/v1/comms/scheduled/:id/cancel
GET     /api/v1/comms/credits
GET     /api/v1/comms/logs
GET     /api/v1/comms/placeholders

GET     /api/v1/documents/templates
GET     /api/v1/documents/templates/:id
POST    /api/v1/documents/templates
PUT     /api/v1/documents/templates/:id
DELETE  /api/v1/documents/templates/:id
GET     /api/v1/documents/placeholders
POST    /api/v1/documents/issue
GET     /api/v1/documents/issued
GET     /api/v1/documents/issued/:id/pdf
POST    /api/v1/documents/issued/:id/revoke

GET     /api/v1/imports/students/template
POST    /api/v1/imports/students/validate
POST    /api/v1/imports/students/commit
GET     /api/v1/imports/jobs

GET     /api/v1/operations/transport/routes
GET     /api/v1/operations/transport/routes/:id
POST    /api/v1/operations/transport/routes
PUT     /api/v1/operations/transport/routes/:id
DELETE  /api/v1/operations/transport/routes/:id
GET     /api/v1/operations/transport/stops
GET     /api/v1/operations/transport/stops/:id
POST    /api/v1/operations/transport/stops
PUT     /api/v1/operations/transport/stops/:id
DELETE  /api/v1/operations/transport/stops/:id
GET     /api/v1/operations/transport/vehicles
GET     /api/v1/operations/transport/vehicles/:id
POST    /api/v1/operations/transport/vehicles
PUT     /api/v1/operations/transport/vehicles/:id
DELETE  /api/v1/operations/transport/vehicles/:id
GET     /api/v1/operations/transport/assignments
POST    /api/v1/operations/transport/assignments
POST    /api/v1/operations/transport/assignments/:id/end
GET     /api/v1/operations/hostel/rooms
GET     /api/v1/operations/hostel/rooms/:id
POST    /api/v1/operations/hostel/rooms
PUT     /api/v1/operations/hostel/rooms/:id
DELETE  /api/v1/operations/hostel/rooms/:id
GET     /api/v1/operations/hostel/allocations
POST    /api/v1/operations/hostel/allocations
POST    /api/v1/operations/hostel/allocations/:id/vacate
GET     /api/v1/operations/hostel/meal-plans
GET     /api/v1/operations/hostel/meal-plans/:id
POST    /api/v1/operations/hostel/meal-plans
PUT     /api/v1/operations/hostel/meal-plans/:id
DELETE  /api/v1/operations/hostel/meal-plans/:id
GET     /api/v1/operations/library/books
GET     /api/v1/operations/library/books/:id
POST    /api/v1/operations/library/books
PUT     /api/v1/operations/library/books/:id
DELETE  /api/v1/operations/library/books/:id
GET     /api/v1/operations/library/loans
POST    /api/v1/operations/library/loans
POST    /api/v1/operations/library/loans/:id/return

GET     /api/v1/org/branches
GET     /api/v1/org/branches/:id
POST    /api/v1/org/branches
PUT     /api/v1/org/branches/:id
DELETE  /api/v1/org/branches/:id
GET     /api/v1/org/setup-checklist
POST    /api/v1/org/support/tickets
GET     /api/v1/org/support/tickets
GET     /api/v1/org/support/tickets/:id
POST    /api/v1/org/support/tickets/:id/reply
POST    /api/v1/org/support/tickets/:id/close

GET     /api/v1/dashboard/stats
GET     /api/v1/dashboard/student-enrollment-ratio
GET     /api/v1/dashboard/active-student-ratio
GET     /api/v1/dashboard/attendance-ratio
GET     /api/v1/dashboard/payment-table
GET     /api/v1/dashboard/todays-schedule

GET     /api/v1/reports/income
GET     /api/v1/reports/expense
GET     /api/v1/reports/business-projection
GET     /api/v1/reports/profit-loss

POST    /api/v1/bd/files/upload-url
POST    /api/v1/bd/files/upload-direct
GET     /api/v1/bd/files/:id/download-url
POST    /api/v1/bd/batches
POST    /api/v1/bd/batches/:batchId/enroll
POST    /api/v1/bd/exams/mcq/evaluate
POST    /api/v1/bd/academics/gpa-tabulation
POST    /api/v1/bd/academics/marksheet-pdf
POST    /api/v1/bd/mfs-payments/submit
POST    /api/v1/bd/mfs-payments/:paymentId/verify
POST    /api/v1/bd/sms/send
POST    /api/v1/bd/library/books
POST    /api/v1/bd/library/loans
POST    /api/v1/bd/transport/routes
POST    /api/v1/bd/hostel/allocations
GET     /api/v1/bd/batches
GET     /api/v1/bd/materials
POST    /api/v1/bd/materials
GET     /api/v1/bd/materials/:id/view
DELETE  /api/v1/bd/materials/:id
GET     /api/v1/bd/library/books
GET     /api/v1/bd/library/loans
GET     /api/v1/bd/sms/logs
GET     /api/v1/bd/mfs-payments
GET     /api/v1/bd/mcq
POST    /api/v1/bd/mcq
POST    /api/v1/bd/mcq/:quizId/submit
GET     /api/v1/bd/mcq/submissions
GET     /api/v1/bd/assignments
POST    /api/v1/bd/assignments
POST    /api/v1/bd/assignments/:id/submit

GET     /api/v1/governance/my-config
PUT     /api/v1/governance/config
POST    /api/v1/governance/provider-credentials
GET     /api/v1/governance/admins
POST    /api/v1/governance/admins
PUT     /api/v1/governance/admins/:userId
DELETE  /api/v1/governance/admins/:userId
```
