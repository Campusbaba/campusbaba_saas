import { Request } from "express";
import { batchTeacherId, enrollmentBatchId, enrollmentStudentId } from "../domain/batches/fields";
import { container } from "../composition/container";
import { AppError } from "./errorHandler";
import { STAFF_ROLES, TenantRoleCode } from "../domain/rbac/Permissions";

/**
 * Attribute-based access scope (ownership) for the current request.
 *
 * - staff roles (admin, employee, accountant, …): whole tenant
 * - teacher: classes/batches they are assigned to (class teacher, routine, subject allocation, batch)
 * - student: themselves
 * - parent: their linked children
 */
export interface AccessScope {
  role: string;
  userId: string;
  referenceId: string;
  /** True for staff roles that may see every record in the tenant. */
  all: boolean;
  studentIds: Set<string>;
  classRoomIds: Set<string>;
  batchIds: Set<string>;
  /** Teacher has at least one assignment (strict scoping applies). */
  teacherAssigned: boolean;
}

const SCOPE_KEY = Symbol("accessScope");

function rows<T = any>(table: any, predicate?: (r: T) => boolean): T[] {
  return container.rlsStore.findMany<T>(table, predicate);
}

export function isStaffRole(role: string): boolean {
  return role === "superadmin" || STAFF_ROLES.includes(role as TenantRoleCode);
}

/** Student ids linked to a guardian via `students.parentId` or the `student_guardians` join table. */
export function childrenOfGuardian(guardianId: string): string[] {
  const direct = rows<any>("students", (s) => String(s.parentId) === guardianId).map((s) => String(s.id));
  const linked = rows<any>("student_guardians", (l) => String(l.guardianId) === guardianId).map((l) =>
    String(l.studentId)
  );
  return Array.from(new Set([...direct, ...linked]));
}

export function teacherAssignments(teacherId: string): { classRoomIds: Set<string>; batchIds: Set<string> } {
  const classRoomIds = new Set<string>();
  const batchIds = new Set<string>();
  for (const c of rows<any>("class_sections")) {
    if (String(c.classTeacherId || c.classTeacher || "") === teacherId) classRoomIds.add(String(c.id));
  }
  for (const r of rows<any>("timetable_entries", (r) => String(r.teacherId) === teacherId)) {
    if (r.classRoomId) classRoomIds.add(String(r.classRoomId));
    if (r.batchId) batchIds.add(String(r.batchId));
  }
  for (const a of rows<any>("subject_allocations", (a) => String(a.teacherId) === teacherId)) {
    if (a.classRoomId) classRoomIds.add(String(a.classRoomId));
  }
  for (const b of rows<any>("coaching_batches", (b) => batchTeacherId(b) === teacherId)) {
    batchIds.add(String(b.id));
  }
  for (const s of rows<any>("batch_schedules", (s) => String(s.teacherId || "") === teacherId)) {
    if (s.batchId) batchIds.add(String(s.batchId));
  }
  return { classRoomIds, batchIds };
}

export function resolveScope(req: Request): AccessScope {
  const cached = (req as any)[SCOPE_KEY] as AccessScope | undefined;
  if (cached) return cached;
  if (!req.user) throw new AppError(401, "Authentication required");

  const role = req.user.role;
  const ref = String(req.user.referenceId || "");
  const scope: AccessScope = {
    role,
    userId: req.user.id,
    referenceId: ref,
    all: isStaffRole(role),
    studentIds: new Set(),
    classRoomIds: new Set(),
    batchIds: new Set(),
    teacherAssigned: false,
  };

  if (role === "student") {
    scope.studentIds.add(ref);
    const me = container.rlsStore.findById<any>("students", ref);
    if (me?.classRoomId) scope.classRoomIds.add(String(me.classRoomId));
    for (const e of rows<any>("batch_enrollments", (e) => enrollmentStudentId(e) === ref)) {
      scope.batchIds.add(enrollmentBatchId(e));
    }
  } else if (role === "parent") {
    for (const sid of childrenOfGuardian(ref)) {
      scope.studentIds.add(sid);
      const child = container.rlsStore.findById<any>("students", sid);
      if (child?.classRoomId) scope.classRoomIds.add(String(child.classRoomId));
    }
  } else if (role === "teacher") {
    const { classRoomIds, batchIds } = teacherAssignments(ref);
    scope.classRoomIds = classRoomIds;
    scope.batchIds = batchIds;
    scope.teacherAssigned = classRoomIds.size + batchIds.size > 0;
    for (const s of rows<any>("students", (s) => classRoomIds.has(String(s.classRoomId)))) {
      scope.studentIds.add(String(s.id));
    }
    for (const e of rows<any>("batch_enrollments", (e) => batchIds.has(enrollmentBatchId(e)))) {
      scope.studentIds.add(String(e.studentId));
    }
  }

  (req as any)[SCOPE_KEY] = scope;
  return scope;
}

/** Whether the caller may read data about `studentId`. */
export function canAccessStudent(scope: AccessScope, studentId: string | undefined | null): boolean {
  if (scope.all) return true;
  if (!studentId) return false;
  if (scope.role === "teacher" && !scope.teacherAssigned) return true; // unassigned teacher: read-only tenant view
  return scope.studentIds.has(String(studentId));
}

export function assertStudentAccess(scope: AccessScope, studentId: string | undefined | null): void {
  if (!canAccessStudent(scope, studentId)) {
    throw new AppError(403, "You do not have access to this student's records");
  }
}

/** Teachers may only write for classes they are assigned to (when they have assignments). */
export function canTeachClass(scope: AccessScope, classRoomId: string | undefined | null): boolean {
  if (scope.all) return true;
  if (scope.role !== "teacher") return false;
  if (!scope.teacherAssigned) return true;
  return !!classRoomId && scope.classRoomIds.has(String(classRoomId));
}

export function assertCanTeachClass(scope: AccessScope, classRoomId: string | undefined | null): void {
  if (!canTeachClass(scope, classRoomId)) {
    throw new AppError(403, "You are not assigned to this class");
  }
}

/** Mongo-style filter restricting a query on `field` to the scope's student ids. */
export function studentFilterFor(scope: AccessScope, field = "studentId"): Record<string, any> | null {
  if (scope.all) return null;
  if (scope.role === "teacher" && !scope.teacherAssigned) return null;
  return { [field]: { $in: Array.from(scope.studentIds) } };
}

/** Requires a staff role (used for aggregate/financial endpoints). */
export function assertStaff(scope: AccessScope): void {
  if (!scope.all) throw new AppError(403, "This information is only available to staff");
}
