import { Router } from "express";
import { z } from "zod";
import { authorize, requireFeatureFlag } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, hhmm, money, id, period, paginate, isoDate } from "../http/moduleKit";
import { findClashes, ScheduleSlot, weekdayCountInMonth } from "../domain/scheduling/Clash";
import { round2 } from "../domain/fees/FeeEngine";
import { resultStatusOf } from "../domain/academics/ExamResultWorkflow";
import { resolveScope, assertStaff } from "../middlewares/accessScope";
import { batchCode, batchTeacherId, enrollmentBatchId, enrollmentStudentId, isActiveEnrollment } from "../domain/batches/fields";
import { studentName } from "../application/modules/notifications";

/**
 * Coaching centre operations: batches, weekly schedules (clash-checked), enrollment / transfer /
 * waitlist, course packages, teacher remuneration rules → monthly payables, batch leaderboard.
 */
const router = Router();
router.use(requireFeatureFlag("coachingBatches"));

const activeIn = (batchId: string) => db.all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === batchId && isActiveEnrollment(e));
const enrollmentOf = (batchId: string, studentId: string) =>
  db.all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === batchId && enrollmentStudentId(e) === studentId && ["active", "waitlisted"].includes(e.status || "active"))[0];

function assertTeacher(teacherId?: string | null) {
  if (!teacherId) return;
  const t = db.get<any>("staff", teacherId);
  if (!t || (t.staffKind && t.staffKind !== "teacher")) throw new AppError(400, "teacherId must be a teacher");
}

crud(router, "/batches", {
  table: "coaching_batches",
  entity: "Batch",
  read: P.BATCHES_READ,
  write: P.BATCHES_WRITE,
  filters: ["status", "courseId", "teacherId"],
  search: ["name", "batchCode", "batch_code"],
  schema: z.object({
    name: z.string().min(1).max(150),
    nameBn: z.string().max(150).optional(),
    batchCode: z.string().min(1).max(30),
    courseId: id.optional(),
    subjectIds: z.array(id).max(20).optional(),
    teacherId: id.optional(),
    capacity: z.coerce.number().int().min(1).max(5000),
    monthlyFee: money.default(0),
    feeModel: z.enum(["monthly", "package", "per_subject"]).default("monthly"),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    room: z.string().max(50).optional(),
    admissionOpen: z.boolean().default(true),
    status: z.enum(["active", "completed", "archived"]).default("active"),
  }),
  prepare: (d, _req, existing) => {
    const out: any = { ...d };
    if (d.batchCode) {
      const code = d.batchCode.toUpperCase();
      if (db.all<any>("coaching_batches", (b) => batchCode(b).toUpperCase() === code && b.id !== existing?.id).length) throw new AppError(409, `Batch code '${code}' already exists`);
      out.batchCode = code;
      out.batch_code = code; // legacy readers
    }
    if (d.teacherId) {
      assertTeacher(d.teacherId);
      out.teacher_staff_id = d.teacherId;
    }
    if (d.monthlyFee !== undefined) out.monthly_fee = d.monthlyFee;
    if (d.capacity !== undefined && existing && d.capacity < activeIn(existing.id).length) {
      throw new AppError(409, `Capacity cannot be below the ${activeIn(existing.id).length} active students`);
    }
    return out;
  },
  beforeDelete: (row) => {
    if (activeIn(row.id).length) throw new AppError(409, "Withdraw or transfer the batch's students first (or archive it)");
  },
  serialize: (b) => ({ ...b, batchCode: batchCode(b), teacherId: batchTeacherId(b) || null, activeCount: activeIn(b.id).length }),
});

router.get("/batches/:id/students", authorize(P.BATCHES_READ), h((req, res) => {
  const b = db.must<any>("coaching_batches", req.params.id, "Batch");
  const scope = resolveScope(req);
  if (!scope.all && !scope.batchIds.has(String(b.id))) throw new AppError(403, "You do not have access to this batch");
  const rows = db
    .all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === b.id && ["active", "waitlisted"].includes(e.status || "active"))
    .map((e) => {
      const s = db.get<any>("students", enrollmentStudentId(e));
      return { enrollmentId: e.id, status: e.status || "active", studentId: s?.id, code: s?.studentId, name: studentName(s), joinedAt: e.enrolledAt || e.joined_date || e.createdAt };
    })
    .filter((r) => scope.all || scope.role === "teacher" || scope.studentIds.has(String(r.studentId)));
  res.json({ success: true, data: rows });
}));

router.post("/batches/:id/enroll", authorize(P.BATCHES_WRITE), h(async (req, res) => {
  const body = parse(z.object({ studentId: id, discountPct: z.coerce.number().min(0).max(100).default(0), allowWaitlist: z.boolean().default(true) }), req.body);
  const b = db.must<any>("coaching_batches", req.params.id, "Batch");
  if (b.status && b.status !== "active") throw new AppError(409, "Batch is not active");
  db.must("students", body.studentId, "Student");
  if (enrollmentOf(b.id, body.studentId)) throw new AppError(409, "Student is already in this batch (or its waitlist)");
  const full = Number(b.capacity || 0) > 0 && activeIn(b.id).length >= Number(b.capacity);
  if (full && !body.allowWaitlist) throw new AppError(409, "Batch is full");
  const e = db.insert("batch_enrollments", {
    batchId: b.id, studentId: body.studentId, batch_id: b.id, student_id: body.studentId,
    status: full ? "waitlisted" : "active", is_waitlisted: full, discountPct: body.discountPct, enrolledAt: new Date(),
  });
  await audit(req, full ? "batch.waitlisted" : "batch.enrolled", "Batch", b.id, { studentId: body.studentId });
  res.status(201).json({ success: true, data: e, waitlisted: full });
}));

function promoteWaitlist(batchId: string) {
  const b = db.get<any>("coaching_batches", batchId);
  if (!b) return null;
  if (Number(b.capacity || 0) > 0 && activeIn(batchId).length >= Number(b.capacity)) return null;
  const next = db
    .all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === batchId && e.status === "waitlisted")
    .sort((a, c) => new Date(a.createdAt).getTime() - new Date(c.createdAt).getTime())[0];
  if (!next) return null;
  db.update("batch_enrollments", next.id, { status: "active", is_waitlisted: false, promotedFromWaitlistAt: new Date() });
  return enrollmentStudentId(next);
}

router.post("/batches/:id/withdraw", authorize(P.BATCHES_WRITE), h(async (req, res) => {
  const body = parse(z.object({ studentId: id, reason: z.string().min(3).max(300) }), req.body);
  const e = enrollmentOf(req.params.id, body.studentId);
  if (!e) throw new AppError(404, "Student is not in this batch");
  db.update("batch_enrollments", e.id, { status: "withdrawn", withdrawnAt: new Date(), withdrawReason: body.reason });
  const promoted = promoteWaitlist(req.params.id);
  await audit(req, "batch.withdrawn", "Batch", req.params.id, { studentId: body.studentId, reason: body.reason, promotedFromWaitlist: promoted });
  res.json({ success: true, promotedFromWaitlist: promoted });
}));

router.post("/batches/:id/transfer", authorize(P.BATCHES_WRITE), h(async (req, res) => {
  const body = parse(z.object({ studentId: id, toBatchId: id, reason: z.string().min(3).max(300) }), req.body);
  if (body.toBatchId === req.params.id) throw new AppError(400, "Choose a different batch");
  const e = enrollmentOf(req.params.id, body.studentId);
  if (!e || e.status === "waitlisted") throw new AppError(404, "Student is not active in this batch");
  const to = db.must<any>("coaching_batches", body.toBatchId, "Target batch");
  if (enrollmentOf(to.id, body.studentId)) throw new AppError(409, "Student is already in the target batch");
  if (Number(to.capacity || 0) > 0 && activeIn(to.id).length >= Number(to.capacity)) throw new AppError(409, `Batch '${to.name}' is full`);
  db.update("batch_enrollments", e.id, { status: "transferred", transferredAt: new Date(), transferredTo: to.id, transferReason: body.reason });
  const ne = db.insert("batch_enrollments", {
    batchId: to.id, studentId: body.studentId, batch_id: to.id, student_id: body.studentId,
    status: "active", is_waitlisted: false, discountPct: e.discountPct || e.discount_pct || 0, enrolledAt: new Date(), transferredFrom: req.params.id,
  });
  const promoted = promoteWaitlist(req.params.id);
  await audit(req, "batch.transferred", "Batch", req.params.id, { studentId: body.studentId, toBatchId: to.id, reason: body.reason });
  res.json({ success: true, data: ne, promotedFromWaitlist: promoted });
}));

// ---------------------------------------------------------------------------
// Weekly schedules (clash-checked against teacher, room and batch)
// ---------------------------------------------------------------------------
const toSlot = (s: any): ScheduleSlot => ({ id: s.id, dayOfWeek: Number(s.dayOfWeek), startsAt: s.startsAt, endsAt: s.endsAt, teacherId: s.teacherId, room: s.room, batchId: s.batchId });

crud(router, "/schedules", {
  table: "batch_schedules",
  entity: "BatchSchedule",
  read: P.BATCHES_READ,
  write: P.BATCHES_WRITE,
  filters: ["batchId", "teacherId", "dayOfWeek"],
  sort: (a, b) => Number(a.dayOfWeek) - Number(b.dayOfWeek) || String(a.startsAt).localeCompare(String(b.startsAt)),
  schema: z.object({
    batchId: id,
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startsAt: hhmm,
    endsAt: hhmm,
    teacherId: id.optional(),
    subjectId: id.optional(),
    room: z.string().max(50).optional(),
  }),
  prepare: (d, _req, existing) => {
    const merged = { ...existing, ...d };
    const b = db.must<any>("coaching_batches", merged.batchId, "Batch");
    if (!merged.teacherId && batchTeacherId(b)) d = { ...d, teacherId: batchTeacherId(b) } as any;
    assertTeacher(d.teacherId);
    const candidate = toSlot({ ...merged, ...d, id: existing?.id });
    let clashes;
    try {
      clashes = findClashes(candidate, db.all<any>("batch_schedules").map(toSlot));
    } catch (e: any) {
      throw new AppError(400, e.message);
    }
    if (clashes.length) {
      const desc = clashes.map((c) => {
        const o = db.get<any>("batch_schedules", String(c.with));
        const ob = o ? db.get<any>("coaching_batches", o.batchId) : null;
        return `${c.reason} busy with ${ob?.name || "another batch"} ${o?.startsAt}-${o?.endsAt}`;
      });
      throw new AppError(409, `Schedule clash: ${desc.join("; ")}`);
    }
    return d;
  },
});

router.get("/timetable", authorize(P.BATCHES_READ), h((req, res) => {
  const scope = resolveScope(req);
  let slots = db.all<any>("batch_schedules");
  if (req.query.teacherId) slots = slots.filter((s) => s.teacherId === req.query.teacherId);
  if (req.query.batchId) slots = slots.filter((s) => s.batchId === req.query.batchId);
  if (!scope.all) slots = slots.filter((s) => scope.batchIds.has(String(s.batchId)) || (scope.role === "teacher" && s.teacherId === scope.referenceId));
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    dayOfWeek: d,
    slots: slots
      .filter((s) => Number(s.dayOfWeek) === d)
      .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))
      .map((s) => ({ ...s, batchName: db.get<any>("coaching_batches", s.batchId)?.name || null })),
  }));
  res.json({ success: true, data: days });
}));

// ---------------------------------------------------------------------------
// Course packages
// ---------------------------------------------------------------------------
crud(router, "/packages", {
  table: "course_packages",
  entity: "CoursePackage",
  read: P.BATCHES_READ,
  write: P.BATCHES_WRITE,
  schema: z.object({
    name: z.string().min(1).max(150),
    batchIds: z.array(id).min(1).max(20),
    price: money,
    durationMonths: z.coerce.number().int().min(1).max(60),
    installments: z.coerce.number().int().min(1).max(24).default(1),
    isActive: z.boolean().default(true),
  }),
  prepare: (d) => {
    for (const b of d.batchIds || []) db.must("coaching_batches", b, "Batch");
    return d;
  },
});

// ---------------------------------------------------------------------------
// Teacher remuneration → monthly payables
// ---------------------------------------------------------------------------
crud(router, "/remuneration-rules", {
  table: "teacher_remuneration_rules",
  entity: "RemunerationRule",
  read: P.PAYROLL_READ,
  write: P.PAYROLL_RUN,
  filters: ["teacherId", "batchId"],
  schema: z.object({
    teacherId: id,
    batchId: id.optional(),
    kind: z.enum(["per_class", "per_student", "percent_of_collection", "fixed_monthly"]),
    amount: money,
    isActive: z.boolean().default(true),
  }),
  prepare: (d, _req, existing) => {
    const m = { ...existing, ...d };
    assertTeacher(m.teacherId);
    if (m.kind !== "fixed_monthly" && !m.batchId) throw new AppError(400, "batchId is required for this kind of rule");
    if (m.kind === "percent_of_collection" && Number(m.amount) > 100) throw new AppError(400, "Percent cannot exceed 100");
    if (m.batchId) db.must("coaching_batches", m.batchId, "Batch");
    return d;
  },
});

/** Computes one rule's amount for a period (YYYY-MM). Pure apart from reads. */
export function computeRemuneration(rule: any, per: string) {
  const amt = Number(rule.amount || 0);
  switch (rule.kind) {
    case "fixed_monthly":
      return { units: 1, amount: round2(amt), basis: "fixed monthly" };
    case "per_student": {
      const n = activeIn(rule.batchId).length;
      return { units: n, amount: round2(n * amt), basis: `${n} active students` };
    }
    case "per_class": {
      const slots = db.all<any>("batch_schedules", (s) => s.batchId === rule.batchId && (!s.teacherId || s.teacherId === rule.teacherId));
      const n = slots.reduce((sum, s) => sum + weekdayCountInMonth(per, Number(s.dayOfWeek)), 0);
      return { units: n, amount: round2(n * amt), basis: `${n} scheduled classes` };
    }
    case "percent_of_collection": {
      const structures = new Set(db.all<any>("fee_structures", (s) => s.batchId === rule.batchId).map((s) => s.id));
      const invoices = new Set(db.all<any>("fee_invoices", (i) => structures.has(i.structureId)).map((i) => i.id));
      const collected = db
        .all<any>("receipts", (r) => !r.voidedAt && invoices.has(r.invoiceId) && new Date(r.receivedAt).toISOString().slice(0, 7) === per)
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      return { units: round2(collected), amount: round2((collected * amt) / 100), basis: `${amt}% of ৳${round2(collected)} collected` };
    }
    default:
      return { units: 0, amount: 0, basis: "unknown rule" };
  }
}

router.post("/payables/generate", authorize(P.PAYROLL_RUN), h(async (req, res) => {
  const body = parse(z.object({ period, dryRun: z.boolean().default(false) }), req.body);
  const existing = new Set(db.all<any>("teacher_payables", (p) => p.period === body.period).map((p) => p.ruleId));
  const out = { created: 0, skipped: 0, total: 0, lines: [] as any[] };
  for (const rule of db.all<any>("teacher_remuneration_rules", (r) => r.isActive !== false)) {
    if (existing.has(rule.id)) {
      out.skipped++;
      continue;
    }
    const c = computeRemuneration(rule, body.period);
    out.lines.push({ teacherId: rule.teacherId, ruleId: rule.id, ...c });
    out.total = round2(out.total + c.amount);
    if (!body.dryRun) {
      db.insert("teacher_payables", { teacherId: rule.teacherId, ruleId: rule.id, batchId: rule.batchId || null, period: body.period, ...c, status: "pending", generatedBy: req.user?.id || null });
      out.created++;
    }
  }
  if (!body.dryRun) await audit(req, "payables.generated", "TeacherPayable", null, { period: body.period, created: out.created, total: out.total });
  res.json({ success: true, data: out });
}));

router.get("/payables", authorize(P.PAYROLL_READ), h((req, res) => {
  let rows = db.all<any>("teacher_payables");
  if (req.query.period) rows = rows.filter((r) => r.period === req.query.period);
  if (req.query.teacherId) rows = rows.filter((r) => r.teacherId === req.query.teacherId);
  if (req.query.status) rows = rows.filter((r) => r.status === req.query.status);
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

const PAYABLE_FLOW: Record<string, string[]> = { approve: ["pending"], pay: ["approved"], cancel: ["pending", "approved"] };
router.post("/payables/:id/:action(approve|pay|cancel)", authorize(P.PAYROLL_RUN), h(async (req, res) => {
  const action = req.params.action;
  const body = parse(z.object({ method: z.enum(["cash", "bank", "bkash", "nagad"]).optional(), reference: z.string().max(80).optional(), reason: z.string().max(300).optional() }), req.body || {});
  const p = db.must<any>("teacher_payables", req.params.id, "Payable");
  if (!PAYABLE_FLOW[action].includes(p.status)) throw new AppError(409, `Cannot ${action} a payable that is ${p.status}`);
  if (action === "approve" && p.generatedBy && p.generatedBy === req.user?.id && (req.user as any)?.role !== "admin") {
    throw new AppError(403, "Maker-checker: someone other than the generator must approve");
  }
  const status = action === "approve" ? "approved" : action === "pay" ? "paid" : "cancelled";
  const updated = db.update("teacher_payables", p.id, { status, [`${status}At`]: new Date(), [`${status}By`]: req.user?.id || null, ...body });
  await audit(req, `payable.${status}`, "TeacherPayable", p.id, { amount: p.amount, ...body });
  res.json({ success: true, data: updated });
}));

// ---------------------------------------------------------------------------
// Leaderboard (published results only)
// ---------------------------------------------------------------------------
router.get("/batches/:id/leaderboard", authorize(P.MARKS_READ), h((req, res) => {
  const b = db.must<any>("coaching_batches", req.params.id, "Batch");
  const scope = resolveScope(req);
  if (!scope.all && !scope.batchIds.has(String(b.id))) throw new AppError(403, "You do not have access to this batch");
  const studentIds = new Set(activeIn(b.id).map(enrollmentStudentId));
  const exams = db.all<any>("exams", (e) => resultStatusOf(e) === "published" && (!req.query.examId || e.id === req.query.examId));
  const examIds = new Set(exams.map((e) => String(e.id)));
  const totals = new Map<string, { obtained: number; full: number; exams: number }>();
  for (const m of db.all<any>("exam_marks", (m) => studentIds.has(String(m.studentId)) && examIds.has(String(m.examId)))) {
    const exam = exams.find((e) => String(e.id) === String(m.examId));
    const t = totals.get(String(m.studentId)) || { obtained: 0, full: 0, exams: 0 };
    t.obtained += Number(m.marksObtained || 0);
    t.full += Number(exam?.totalMarks || m.totalMarks || 100);
    t.exams++;
    totals.set(String(m.studentId), t);
  }
  const sorted = Array.from(totals.entries())
    .map(([sid, t]) => ({ studentId: sid, name: studentName(db.get<any>("students", sid)), percent: t.full ? round2((t.obtained / t.full) * 100) : 0, exams: t.exams }))
    .sort((a, c) => c.percent - a.percent);
  // Competition ranking: equal percentages share a rank (1, 2, 2, 4).
  const ranked = sorted.map((r, i) => ({ ...r, rank: sorted.findIndex((x) => x.percent === r.percent) + 1 }));
  const top = Number(req.query.top || 20);
  res.json({ success: true, data: ranked.slice(0, Math.min(200, Math.max(1, top))) });
}));

export default router;
