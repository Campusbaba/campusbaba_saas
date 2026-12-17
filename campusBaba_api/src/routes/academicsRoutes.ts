import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, isoDate, hhmm, id } from "../http/moduleKit";
import { resolveScope, assertStudentAccess } from "../middlewares/accessScope";
import { resultStatusOf } from "../domain/academics/ExamResultWorkflow";

/**
 * Academic structure: sessions (academic years), class levels, shifts, subjects,
 * subject-teacher allocation (drives teacher scoping) and year-end promotion.
 */
const router = Router();

crud(router, "/academic-years", {
  table: "academic_years",
  entity: "AcademicYear",
  read: P.ACADEMICS_READ,
  write: P.SESSIONS_MANAGE,
  schema: z.object({ name: z.string().min(2).max(60), startDate: isoDate, endDate: isoDate, isCurrent: z.boolean().optional() }),
  sort: (a, b) => String(b.startDate).localeCompare(String(a.startDate)),
  prepare: (d, _req, existing) => {
    const start = d.startDate ?? existing?.startDate;
    const end = d.endDate ?? existing?.endDate;
    if (start && end && end <= start) throw new AppError(400, "endDate must be after startDate");
    if (d.isCurrent) for (const y of db.all<any>("academic_years", (y) => y.isCurrent)) db.update("academic_years", y.id, { isCurrent: false });
    return d;
  },
  beforeDelete: (row) => {
    if (db.all("student_enrollments", (e: any) => e.academicYearId === row.id).length) {
      throw new AppError(409, "This session has enrollments and cannot be deleted");
    }
  },
});

router.post("/academic-years/:id/activate", authorize(P.SESSIONS_MANAGE), h(async (req, res) => {
  db.must("academic_years", req.params.id, "Academic year");
  for (const y of db.all<any>("academic_years", (y) => y.isCurrent)) db.update("academic_years", y.id, { isCurrent: false });
  const row = db.update("academic_years", req.params.id, { isCurrent: true });
  await audit(req, "academic_year.activated", "AcademicYear", req.params.id);
  res.json({ success: true, data: row });
}));

crud(router, "/class-levels", {
  table: "class_levels",
  entity: "ClassLevel",
  read: P.ACADEMICS_READ,
  write: P.ACADEMICS_WRITE,
  schema: z.object({ name: z.string().min(1).max(60), numericLevel: z.coerce.number().int().min(0).max(20).optional(), sortOrder: z.coerce.number().int().optional() }),
  sort: (a, b) => (a.sortOrder ?? a.numericLevel ?? 0) - (b.sortOrder ?? b.numericLevel ?? 0),
  prepare: (d, _req, existing) => {
    if (d.name && db.all<any>("class_levels", (c) => c.name.toLowerCase() === d.name!.toLowerCase() && c.id !== existing?.id).length) {
      throw new AppError(409, `Class level '${d.name}' already exists`);
    }
    return d;
  },
});

crud(router, "/shifts", {
  table: "shifts",
  entity: "Shift",
  read: P.ACADEMICS_READ,
  write: P.ACADEMICS_WRITE,
  schema: z.object({ name: z.string().min(1).max(60), startsAt: hhmm, endsAt: hhmm }),
});

crud(router, "/subjects", {
  table: "subjects",
  entity: "Subject",
  read: P.ACADEMICS_READ,
  write: P.ACADEMICS_WRITE,
  filters: ["classLevelId"],
  search: ["name", "code"],
  schema: z.object({
    name: z.string().min(1).max(120),
    code: z.string().min(1).max(30),
    classLevelId: id.optional(),
    fullMarks: z.coerce.number().min(1).max(1000).default(100),
    passMarks: z.coerce.number().min(0).max(1000).default(33),
    isOptional: z.boolean().default(false),
  }),
  prepare: (d, _req, existing) => {
    const code = (d.code ?? existing?.code ?? "").toUpperCase();
    if (db.all<any>("subjects", (s) => String(s.code).toUpperCase() === code && s.id !== existing?.id).length) {
      throw new AppError(409, `Subject code '${code}' already exists`);
    }
    const full = d.fullMarks ?? existing?.fullMarks ?? 100;
    const pass = d.passMarks ?? existing?.passMarks ?? 33;
    if (pass > full) throw new AppError(400, "passMarks cannot exceed fullMarks");
    return { ...d, ...(d.code ? { code } : {}) };
  },
});

crud(router, "/subject-allocations", {
  table: "subject_allocations",
  entity: "SubjectAllocation",
  read: P.ACADEMICS_READ,
  write: P.ACADEMICS_WRITE,
  filters: ["classRoomId", "teacherId", "subjectId", "academicYearId"],
  schema: z.object({ classRoomId: id, subjectId: id, teacherId: id, academicYearId: id.optional() }),
  prepare: (d, _req, existing) => {
    const merged = { ...existing, ...d };
    db.must("class_sections", merged.classRoomId, "Class");
    db.must("subjects", merged.subjectId, "Subject");
    const teacher = db.must<any>("staff", merged.teacherId, "Teacher");
    if (teacher.staffKind && teacher.staffKind !== "teacher") throw new AppError(400, "Only teachers can be allocated to subjects");
    const dup = db.all<any>(
      "subject_allocations",
      (a) =>
        a.id !== existing?.id &&
        a.classRoomId === merged.classRoomId &&
        a.subjectId === merged.subjectId &&
        (a.academicYearId || "") === (merged.academicYearId || "")
    );
    if (dup.length) throw new AppError(409, "This subject already has a teacher for this class");
    return d;
  },
});

// ---------------------------------------------------------------------------
// Promotion / year-end rollover
// ---------------------------------------------------------------------------
function latestPublishedAverage(studentId: string): number | null {
  const published = new Set(db.all<any>("exams", (e) => resultStatusOf(e) === "published").map((e) => String(e.id)));
  const marks = db.all<any>("exam_marks", (m) => String(m.studentId) === studentId && published.has(String(m.examId)));
  if (!marks.length) return null;
  const pct = marks.map((m) => {
    const exam = db.get<any>("exams", String(m.examId));
    const total = Number(exam?.totalMarks || m.totalMarks || 100);
    return total > 0 ? (Number(m.marksObtained || 0) / total) * 100 : 0;
  });
  return Math.round((pct.reduce((s, x) => s + x, 0) / pct.length) * 100) / 100;
}

router.get("/promotions/preview", authorize(P.STUDENTS_PROMOTE), h((req, res) => {
  const fromClassRoomId = String(req.query.fromClassRoomId || "");
  const passPercent = Number(req.query.passPercent ?? 33);
  db.must("class_sections", fromClassRoomId, "Class");
  const students = db.all<any>("students", (s) => String(s.classRoomId) === fromClassRoomId && (s.status || "active") === "active");
  const data = students.map((s) => {
    const avg = latestPublishedAverage(String(s.id));
    return {
      studentId: s.id,
      code: s.studentId,
      name: [s.firstName, s.lastName].filter(Boolean).join(" "),
      averagePercent: avg,
      suggestion: avg === null ? "review" : avg >= passPercent ? "promote" : "retain",
    };
  });
  res.json({ success: true, data });
}));

const promotionSchema = z.object({
  fromClassRoomId: id,
  toClassRoomId: id.optional(),
  toAcademicYearId: id,
  promoteStudentIds: z.array(id).max(2000).optional(),
  retainStudentIds: z.array(id).max(2000).default([]),
  graduate: z.boolean().default(false),
  dryRun: z.boolean().default(false),
});

router.post("/promotions", authorize(P.STUDENTS_PROMOTE), h(async (req, res) => {
  const body = parse(promotionSchema, req.body);
  db.must("class_sections", body.fromClassRoomId, "Source class");
  db.must("academic_years", body.toAcademicYearId, "Target academic year");
  if (!body.graduate && !body.toClassRoomId) throw new AppError(400, "toClassRoomId is required unless graduating the class");
  const target = body.toClassRoomId ? db.must<any>("class_sections", body.toClassRoomId, "Target class") : null;

  const inClass = db.all<any>("students", (s) => String(s.classRoomId) === body.fromClassRoomId && (s.status || "active") === "active");
  const ids = new Set(inClass.map((s) => String(s.id)));
  for (const sid of [...(body.promoteStudentIds || []), ...body.retainStudentIds]) {
    if (!ids.has(sid)) throw new AppError(400, `Student ${sid} is not an active student of the source class`);
  }
  const retain = new Set(body.retainStudentIds);
  const promote = inClass.filter((s) => !retain.has(String(s.id)) && (!body.promoteStudentIds || body.promoteStudentIds.includes(String(s.id))));
  const already = db.all<any>("student_enrollments", (e) => e.academicYearId === body.toAcademicYearId);
  const enrolledIds = new Set(already.map((e) => String(e.studentId)));
  const dupes = inClass.filter((s) => enrolledIds.has(String(s.id)));
  if (dupes.length) throw new AppError(409, `${dupes.length} student(s) already have an enrollment in the target session`);

  if (target && !body.graduate) {
    const free = Number(target.capacity || 0) - Number(target.currentEnrollment || 0);
    if (target.capacity && promote.length > free) {
      throw new AppError(409, `Target class has ${free} free seat(s) for ${promote.length} student(s)`);
    }
  }
  const summary = {
    promoted: body.graduate ? 0 : promote.length,
    graduated: body.graduate ? promote.length : 0,
    retained: inClass.filter((s) => retain.has(String(s.id))).length,
    skipped: inClass.length - promote.length - inClass.filter((s) => retain.has(String(s.id))).length,
  };
  if (body.dryRun) return res.json({ success: true, dryRun: true, data: summary });

  for (const s of promote) {
    if (body.graduate) {
      db.update("students", s.id, { status: "graduated", graduatedAt: new Date() });
    } else {
      db.update("students", s.id, { classRoomId: body.toClassRoomId });
    }
    db.insert("student_enrollments", {
      studentId: s.id,
      academicYearId: body.toAcademicYearId,
      classRoomId: body.graduate ? null : body.toClassRoomId,
      fromClassRoomId: body.fromClassRoomId,
      status: body.graduate ? "graduated" : "promoted",
    });
  }
  for (const s of inClass.filter((x) => retain.has(String(x.id)))) {
    db.insert("student_enrollments", {
      studentId: s.id,
      academicYearId: body.toAcademicYearId,
      classRoomId: body.fromClassRoomId,
      fromClassRoomId: body.fromClassRoomId,
      status: "retained",
    });
  }
  const moved = summary.promoted + summary.graduated;
  const src = db.get<any>("class_sections", body.fromClassRoomId);
  if (src) db.update("class_sections", src.id, { currentEnrollment: Math.max(0, Number(src.currentEnrollment || 0) - moved) });
  if (target && !body.graduate) db.update("class_sections", target.id, { currentEnrollment: Number(target.currentEnrollment || 0) + summary.promoted });
  await audit(req, "students.promoted", "ClassRoom", body.fromClassRoomId, { ...summary, toClassRoomId: body.toClassRoomId, toAcademicYearId: body.toAcademicYearId });
  res.json({ success: true, data: summary });
}));

router.get("/students/:id/history", authorize(P.STUDENTS_READ), h((req, res) => {
  assertStudentAccess(resolveScope(req), req.params.id);
  const rows = db
    .all<any>("student_enrollments", (e) => String(e.studentId) === req.params.id)
    .map((e) => ({ ...e, academicYear: db.get<any>("academic_years", e.academicYearId)?.name || null }))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  res.json({ success: true, data: rows });
}));

export default router;
