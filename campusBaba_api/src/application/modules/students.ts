import { db, serial } from "./store";
import { AppError } from "../../middlewares/errorHandler";
import { container } from "../../composition/container";
import { normalizeBdMsisdn } from "../../domain/sms/BtrcSmsPolicy";
import { enrollmentBatchId, isActiveEnrollment } from "../../domain/batches/fields";

/**
 * Shared student onboarding used by admissions conversion and CSV import, so both paths apply the
 * same rules as POST /students: plan quota, class capacity, guardian de-duplication by phone,
 * STU- serial and enrollment counters.
 */
export interface NewStudentInput {
  firstName: string;
  lastName?: string;
  gender?: string;
  dateOfBirth?: string;
  phone?: string;
  email?: string;
  address?: string;
  classRoomId?: string;
  rollNumber?: string;
  batchId?: string;
  academicYearId?: string;
  guardian?: { firstName: string; lastName?: string; phone: string; relation?: string; email?: string };
  extra?: Record<string, unknown>;
}

export function activeStudentCount(): number {
  return db.all<any>("students", (s) => (s.status || "active") === "active").length;
}

/** Throws a 4xx explaining why the student cannot be admitted, without changing anything. */
export function assertCanAdmit(tenantKey: string, input: Pick<NewStudentInput, "classRoomId" | "batchId">, count = 1) {
  const tenant = container.platformSaas.getTenant(tenantKey);
  const limit = tenant?.maxStudents ?? -1;
  if (limit !== -1 && activeStudentCount() + count > limit) {
    throw new AppError(403, `Plan limit reached: at most ${limit} active students. Upgrade the plan to admit more.`);
  }
  if (input.classRoomId) {
    const c = db.must<any>("class_sections", input.classRoomId, "Class");
    if (c.capacity && Number(c.currentEnrollment || 0) + count > Number(c.capacity)) {
      throw new AppError(409, `Class '${c.name}' is full (${c.currentEnrollment}/${c.capacity})`);
    }
  }
  if (input.batchId) {
    const b = db.must<any>("coaching_batches", input.batchId, "Batch");
    const enrolled = db.all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === String(b.id) && isActiveEnrollment(e)).length;
    if (b.capacity && enrolled + count > Number(b.capacity)) throw new AppError(409, `Batch '${b.name}' is full (${enrolled}/${b.capacity})`);
  }
}

export function findOrCreateGuardian(g: NonNullable<NewStudentInput["guardian"]>) {
  const phone = normalizeBdMsisdn(g.phone);
  if (!phone) throw new AppError(400, `Guardian phone '${g.phone}' is not a valid Bangladeshi mobile number`);
  const existing = db.all<any>("guardians", (x) => normalizeBdMsisdn(x.phone) === phone)[0];
  if (existing) return { guardian: existing, created: false };
  const guardian = db.insert("guardians", {
    firstName: g.firstName,
    lastName: g.lastName || "",
    phone: g.phone,
    email: g.email || null,
    relation: g.relation || "guardian",
    status: "active",
  });
  return { guardian, created: true };
}

export async function admitStudent(tenantKey: string, input: NewStudentInput) {
  assertCanAdmit(tenantKey, input);
  const g = input.guardian ? findOrCreateGuardian(input.guardian) : null;
  const studentId = await serial("student", "STU-", 4);
  const student = db.insert("students", {
    ...(input.extra || {}),
    studentId,
    firstName: input.firstName,
    lastName: input.lastName || "",
    gender: input.gender || null,
    dateOfBirth: input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00Z`) : null,
    phone: input.phone || null,
    email: input.email || null,
    address: input.address || null,
    classRoomId: input.classRoomId || null,
    rollNumber: input.rollNumber || null,
    parentId: g?.guardian.id || null,
    guardianPhone: g?.guardian.phone || null,
    status: "active",
    admissionDate: new Date(),
  });
  if (g) db.insert("student_guardians", { studentId: student.id, guardianId: g.guardian.id, relation: input.guardian?.relation || "guardian", isPrimary: true });
  if (input.classRoomId) {
    const c = db.get<any>("class_sections", input.classRoomId)!;
    db.update("class_sections", c.id, { currentEnrollment: Number(c.currentEnrollment || 0) + 1 });
    if (input.academicYearId) {
      db.insert("student_enrollments", { studentId: student.id, academicYearId: input.academicYearId, classRoomId: input.classRoomId, status: "admitted" });
    }
  }
  if (input.batchId) db.insert("batch_enrollments", { batchId: input.batchId, studentId: student.id, status: "active", enrolledAt: new Date() });
  return { student, guardian: g?.guardian || null, guardianCreated: !!g?.created };
}
