# 02 — Authentication, Authorization & RBAC

## 1. Tenant Authentication (`/api/v1/auth/*`)

- **Login (`POST /api/v1/auth/login`):** Sets `httpOnly` cookies (`access_token` 15m, `refresh_token` 30d) and returns `data.token` and `data.refreshToken` in JSON.
- **Sending tokens:** Pass `Authorization: Bearer <accessToken>` (preferred in Postman; checked before cookies when switching users).
- **Cross-tenant isolation:** JWTs carry `tenantId`. Using a token against another tenant returns `403`.
- **Lockout:** 10 failed sign-ins lock the account for 15 minutes (`423`).
- **Refresh rotation (`POST /api/v1/auth/refresh`):** Rotates `refreshToken` (body or `refresh_token` cookie).
- **Invitation-only registration:** `POST /api/v1/auth/register` requires a signed, single-use `invitationToken` from `POST /api/v1/auth/invitations`.
- **Impersonation:** `POST /api/v1/superadmin/tenants/:id/impersonate` mints a 15-minute audited tenant admin JWT. Default `mode: "read"` blocks writes with `403 IMPERSONATION_READ_ONLY`.

## 2. Platform / RMS Authentication (`/api/v1/superadmin/*`)

- **Separate secret & audience** (`PLATFORM_JWT_SECRET`). Tenant tokens are rejected on `/superadmin/*`.
- **Cookie-first login (`POST /api/v1/superadmin/login`):** Sets an `httpOnly` `superadmin_token` cookie (8h normal, 15m restricted). The token is **never returned** in JSON.
- **CSRF header:** Every cookie-authenticated `POST`, `PUT`, `PATCH`, or `DELETE` request to `/superadmin/*` **must** send `x-campusbaba-csrf: 1` (otherwise `403 CSRF`). Bearer-authenticated calls skip the CSRF check.
- **Bootstrap owner:** `SUPERADMIN_BOOTSTRAP_EMAIL` and `SUPERADMIN_BOOTSTRAP_TOKEN` (12+ chars) in `.env.local` seed the first `owner` with `mustChangePassword: true` when no platform admin exists.
- **Restricted sessions:**
  - `password_change`: Only `GET /me`, `POST /me/password`, `POST /logout` (`403 PASSWORD_CHANGE_REQUIRED`).
  - `mfa_enrollment`: Only `GET /me`, `POST /mfa/enroll`, `POST /mfa/verify`, `POST /logout` (`403 MFA_ENROLLMENT_REQUIRED`). Always enforced in production.
- **Four-eyes approvals:** `DELETE /superadmin/tenants/:id` returns `202` and requires a second platform admin to approve via `POST /superadmin/approvals/:id/decision`.

## 3. ABAC Scoping & Feature Flags

- **ABAC (`resolveScope`):**
  - Staff roles (`admin`, `superadmin`, `employee`, `accountant`, `exam_controller`, `counsellor`, `librarian`, `hr_manager`) see all tenant rows (`scope.all`).
  - `teacher` sees only assigned classrooms, allocated subjects, and batches.
  - `student` sees only their own rows.
  - `parent` sees only their linked children's rows.
- **Feature flags:** `library`, `transport`, `hostel`, `sms`, `onlinePayments`, `coachingBatches`, `gpa5Grading`, `madrasaTrack`. Disabled modules return `403`.
- **Tenant `superadmin` (Organization Master):** Holds all tenant permissions plus exclusive write access to `/api/v1/governance/admins`.

## 4. Default Tenant Roles (`src/domain/rbac/Permissions.ts`)

| Role | Default Permissions |
| :--- | :--- |
| `admin` | All 67 tenant permissions (everything except `platform:*`) |
| `employee` | Students/parents read+write, teachers/employees/academics/attendance/exams/marks read, batches, payments, `fees:collect`, `payments:verify_trx`, expenses read+write, dashboard, admissions, notices, library/transport/hostel, files, `hr:leave:request`, `support:tickets` |
| `accountant` | Students/parents/academics/batches read, payments read+write, `payments:verify_trx`, `fees:structure:manage`, `fees:collect`, `fees:waive`, expenses read+write, `reports:financial:read`, dashboard, `payroll:read`, notices/files read, `hr:leave:request` |
| `exam_controller` | Students/teachers/attendance/batches read, academics read+write, exams read+write, marks read/evaluate/publish/edit_published, `documents:issue`, notices read+write, `sms:send`, files, `hr:leave:request` |
| `counsellor` | Students/parents read+write, academics read, batches, admissions, `payments:read`, `fees:collect`, notices read+write, `sms:send`, `files:read`, `hr:leave:request` |
| `librarian` | Students/teachers read, library read+write, notices/files read, `hr:leave:request` |
| `hr_manager` | Teachers/employees read+write, `attendance:staff:manage`, `payroll:read`, `payroll:run`, `hr:leave:request`, `hr:leave:approve`, notices/files read |
| `teacher` | Students/teachers/academics/library read, attendance read+mark, `batches:read`, exams read+write, marks read+evaluate, notices read+write, files, `hr:leave:request` |
| `student` | Read-only (ABAC-scoped): students, teachers, academics, attendance, batches, exams, marks, payments, notices, library, transport, hostel, files |
| `parent` | Same as `student` plus `parents:read` (ABAC-scoped to linked children) |

## 5. Platform (RMS) Roles (`src/domain/rbac/PlatformPermissions.ts`)

| Role | Permissions |
| :--- | :--- |
| `owner` | All 20 platform permissions |
| `ops` | `dashboard:read`, `tenants:read/provision/update/lifecycle/purge:request`, `tenant_admins:manage`, `impersonate:read`, `notices:manage`, `audit:read`, `support:manage`, `billing:read` |
| `finance` | `dashboard:read`, `tenants:read`, `billing:read/settings/approve`, `plans:manage`, `approvals:decide`, `audit:read` |
| `support` | `dashboard:read`, `tenants:read`, `impersonate:read`, `support:manage`, `billing:read` |
| `sales` | `dashboard:read`, `tenants:read/provision`, `billing:read` |
| `readonly` | `dashboard:read`, `tenants:read`, `billing:read`, `audit:read` |
