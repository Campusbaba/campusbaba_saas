/**
 * Pure Domain: Fine-Grained RBAC Permissions & Default Role Matrix
 */

export const PERMISSIONS = {
  PLATFORM_TENANTS_MANAGE: "platform:tenants:manage",
  PLATFORM_PLANS_MANAGE: "platform:plans:manage",
  PLATFORM_NOTICES_MANAGE: "platform:notices:manage",
  PLATFORM_AUDIT_READ: "platform:audit:read",
  PLATFORM_IMPERSONATE: "platform:impersonate",

  USERS_INVITE: "users:invite",
  USERS_MANAGE: "users:manage",
  STUDENTS_READ: "students:read",
  STUDENTS_WRITE: "students:write",
  STUDENTS_DELETE: "students:delete",
  TEACHERS_READ: "teachers:read",
  TEACHERS_WRITE: "teachers:write",
  TEACHERS_DELETE: "teachers:delete",
  EMPLOYEES_READ: "employees:read",
  EMPLOYEES_WRITE: "employees:write",
  EMPLOYEES_DELETE: "employees:delete",
  PARENTS_READ: "parents:read",
  PARENTS_WRITE: "parents:write",
  PARENTS_DELETE: "parents:delete",

  ACADEMICS_READ: "academics:read",
  ACADEMICS_WRITE: "academics:write",
  SESSIONS_MANAGE: "academics:sessions:manage",
  STUDENTS_PROMOTE: "academics:promote",
  ATTENDANCE_READ: "attendance:read",
  ATTENDANCE_MARK: "attendance:mark",
  ATTENDANCE_EDIT: "attendance:edit",
  STAFF_ATTENDANCE_MANAGE: "attendance:staff:manage",
  BATCHES_READ: "batches:read",
  BATCHES_WRITE: "batches:write",

  EXAMS_READ: "exams:read",
  EXAMS_WRITE: "exams:write",
  MARKS_READ: "marks:read",
  MARKS_EVALUATE: "marks:evaluate",
  MARKS_PUBLISH: "marks:publish",
  MARKS_EDIT_PUBLISHED: "marks:edit_published",

  PAYMENTS_READ: "payments:read",
  PAYMENTS_WRITE: "payments:write",
  PAYMENTS_VERIFY_TRX: "payments:verify_trx",
  FEES_STRUCTURE_MANAGE: "fees:structure:manage",
  FEES_COLLECT: "fees:collect",
  FEES_WAIVE: "fees:waive",
  FEES_VOID: "fees:void",
  EXPENSES_READ: "expenses:read",
  EXPENSES_WRITE: "expenses:write",
  EXPENSES_APPROVE: "expenses:approve",
  REPORTS_FINANCIAL_READ: "reports:financial:read",
  DASHBOARD_ADMIN_READ: "dashboard:admin:read",
  PAYROLL_READ: "payroll:read",
  PAYROLL_RUN: "payroll:run",
  LEAVE_REQUEST: "hr:leave:request",
  LEAVE_APPROVE: "hr:leave:approve",

  ADMISSIONS_READ: "admissions:read",
  ADMISSIONS_MANAGE: "admissions:manage",
  IMPORT_RUN: "data:import",
  DOCUMENTS_ISSUE: "documents:issue",
  BRANCHES_MANAGE: "branches:manage",
  SETTINGS_MANAGE: "settings:manage",
  BILLING_SUBSCRIPTION_MANAGE: "billing:subscription:manage",
  AUDIT_READ: "audit:read",
  SUPPORT_TICKETS: "support:tickets",

  NOTICES_READ: "notices:read",
  NOTICES_WRITE: "notices:write",
  SMS_SEND: "sms:send",

  LIBRARY_READ: "library:read",
  LIBRARY_WRITE: "library:write",
  TRANSPORT_READ: "transport:read",
  TRANSPORT_WRITE: "transport:write",
  HOSTEL_READ: "hostel:read",
  HOSTEL_WRITE: "hostel:write",
  FILES_UPLOAD: "files:upload",
  FILES_READ: "files:read",
  FILES_SENSITIVE_READ: "files:sensitive:read",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export type TenantRoleCode =
  | "admin"
  | "employee"
  | "teacher"
  | "student"
  | "parent"
  | "accountant"
  | "exam_controller"
  | "counsellor"
  | "librarian"
  | "hr_manager";

export const ALL_TENANT_PERMISSIONS: PermissionCode[] = Object.values(PERMISSIONS).filter(
  (p) => !p.startsWith("platform:")
) as PermissionCode[];

/** Staff roles that log in through the Employee profile. */
export const STAFF_ROLES: TenantRoleCode[] = [
  "admin",
  "employee",
  "accountant",
  "exam_controller",
  "counsellor",
  "librarian",
  "hr_manager",
];

const P = PERMISSIONS;

export const DEFAULT_ROLE_PERMISSIONS: Record<TenantRoleCode, PermissionCode[]> = {
  admin: ALL_TENANT_PERMISSIONS,
  employee: [
    P.STUDENTS_READ, P.STUDENTS_WRITE, P.TEACHERS_READ, P.EMPLOYEES_READ, P.PARENTS_READ, P.PARENTS_WRITE,
    P.ACADEMICS_READ, P.ATTENDANCE_READ, P.BATCHES_READ, P.BATCHES_WRITE, P.EXAMS_READ, P.MARKS_READ,
    P.PAYMENTS_READ, P.PAYMENTS_WRITE, P.PAYMENTS_VERIFY_TRX, P.FEES_COLLECT, P.EXPENSES_READ, P.EXPENSES_WRITE,
    P.DASHBOARD_ADMIN_READ, P.ADMISSIONS_READ, P.ADMISSIONS_MANAGE, P.NOTICES_READ, P.NOTICES_WRITE,
    P.LIBRARY_READ, P.LIBRARY_WRITE, P.TRANSPORT_READ, P.TRANSPORT_WRITE, P.HOSTEL_READ, P.HOSTEL_WRITE,
    P.FILES_UPLOAD, P.FILES_READ, P.LEAVE_REQUEST, P.SUPPORT_TICKETS,
  ],
  accountant: [
    P.STUDENTS_READ, P.PARENTS_READ, P.ACADEMICS_READ, P.BATCHES_READ, P.PAYMENTS_READ, P.PAYMENTS_WRITE,
    P.PAYMENTS_VERIFY_TRX, P.FEES_STRUCTURE_MANAGE, P.FEES_COLLECT, P.FEES_WAIVE, P.EXPENSES_READ, P.EXPENSES_WRITE,
    P.REPORTS_FINANCIAL_READ, P.DASHBOARD_ADMIN_READ, P.PAYROLL_READ, P.NOTICES_READ, P.FILES_READ, P.LEAVE_REQUEST,
  ],
  exam_controller: [
    P.STUDENTS_READ, P.TEACHERS_READ, P.ACADEMICS_READ, P.ACADEMICS_WRITE, P.ATTENDANCE_READ, P.BATCHES_READ,
    P.EXAMS_READ, P.EXAMS_WRITE, P.MARKS_READ, P.MARKS_EVALUATE, P.MARKS_PUBLISH, P.MARKS_EDIT_PUBLISHED,
    P.DOCUMENTS_ISSUE, P.NOTICES_READ, P.NOTICES_WRITE, P.SMS_SEND, P.FILES_UPLOAD, P.FILES_READ, P.LEAVE_REQUEST,
  ],
  counsellor: [
    P.STUDENTS_READ, P.STUDENTS_WRITE, P.PARENTS_READ, P.PARENTS_WRITE, P.ACADEMICS_READ, P.BATCHES_READ,
    P.BATCHES_WRITE, P.ADMISSIONS_READ, P.ADMISSIONS_MANAGE, P.PAYMENTS_READ, P.FEES_COLLECT, P.NOTICES_READ,
    P.SMS_SEND, P.FILES_READ, P.LEAVE_REQUEST,
  ],
  librarian: [P.STUDENTS_READ, P.TEACHERS_READ, P.LIBRARY_READ, P.LIBRARY_WRITE, P.NOTICES_READ, P.FILES_READ, P.LEAVE_REQUEST],
  hr_manager: [
    P.TEACHERS_READ, P.TEACHERS_WRITE, P.EMPLOYEES_READ, P.EMPLOYEES_WRITE, P.STAFF_ATTENDANCE_MANAGE,
    P.PAYROLL_READ, P.PAYROLL_RUN, P.LEAVE_REQUEST, P.LEAVE_APPROVE, P.NOTICES_READ, P.FILES_READ,
  ],
  teacher: [
    P.STUDENTS_READ, P.TEACHERS_READ, P.ACADEMICS_READ, P.ATTENDANCE_READ, P.ATTENDANCE_MARK, P.BATCHES_READ,
    P.EXAMS_READ, P.EXAMS_WRITE, P.MARKS_READ, P.MARKS_EVALUATE, P.NOTICES_READ, P.NOTICES_WRITE, P.LIBRARY_READ,
    P.FILES_UPLOAD, P.FILES_READ, P.LEAVE_REQUEST,
  ],
  student: [
    P.STUDENTS_READ, P.TEACHERS_READ, P.ACADEMICS_READ, P.ATTENDANCE_READ, P.BATCHES_READ, P.EXAMS_READ,
    P.MARKS_READ, P.PAYMENTS_READ, P.NOTICES_READ, P.LIBRARY_READ, P.TRANSPORT_READ, P.HOSTEL_READ, P.FILES_READ,
  ],
  parent: [
    P.STUDENTS_READ, P.PARENTS_READ, P.TEACHERS_READ, P.ACADEMICS_READ, P.ATTENDANCE_READ, P.BATCHES_READ,
    P.EXAMS_READ, P.MARKS_READ, P.PAYMENTS_READ, P.NOTICES_READ, P.LIBRARY_READ, P.TRANSPORT_READ,
    P.HOSTEL_READ, P.FILES_READ,
  ],
};

export function roleHasPermission(
  role: string,
  permission: PermissionCode,
  customPermissions?: string[]
): boolean {
  if (role === "superadmin") return true;
  if (customPermissions && customPermissions.includes(permission)) return true;
  const defaults = DEFAULT_ROLE_PERMISSIONS[role as TenantRoleCode];
  return defaults ? defaults.includes(permission) : false;
}
