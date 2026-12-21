import { Router, Request } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { hasPermission } from "../controllers/controllerContext";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, isoDate, money, id, period, paginate, tenantKey } from "../http/moduleKit";
import { computePayslip, daysBetweenInclusive } from "../domain/hr/Payroll";
import { round2 } from "../domain/fees/FeeEngine";
import { container } from "../composition/container";
import { escapeHtml } from "../shared/html";

/**
 * HR & payroll: staff attendance, leave (types, balance, request → approve), salary structures,
 * monthly payroll run → payslips → approve (maker-checker) → pay (posts a salary expense),
 * and staff self-service (/me/*) for their own attendance, leave and payslips.
 */
const router = Router();

const staffName = (s: any) => [s?.firstName, s?.lastName].filter(Boolean).join(" ") || s?.name || "Staff";
const selfStaffId = (req: Request) => String(req.user?.referenceId || "");
const can = hasPermission;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

function monthDays(per: string): string[] {
  const [y, m] = per.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${per}-${String(i + 1).padStart(2, "0")}`);
}

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Weekly holidays from tenant settings / signup profile (names or 0–6); default Friday. */
function weekendDays(req: Request): number[] {
  const gov: any = container.governance.getTenantGovernance(tenantKey(req));
  const rec: any = container.platformSaas.getTenant(tenantKey(req));
  const raw = gov?.institutionSettings?.weekendDays ?? rec?.profile?.weekendDays;
  const days = (Array.isArray(raw) ? raw : [])
    .map((d: any) => (typeof d === "number" ? d : DAY_NAMES.indexOf(String(d).toLowerCase())))
    .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6);
  return days.length ? days : [5];
}

// ---------------------------------------------------------------------------
// Staff attendance
// ---------------------------------------------------------------------------
const STAFF_STATUSES = ["present", "absent", "late", "half_day", "leave"] as const;

router.post("/staff-attendance/bulk", authorize(P.STAFF_ATTENDANCE_MANAGE), h(async (req, res) => {
  const body = parse(z.object({
    date: isoDate,
    records: z.array(z.object({ staffId: id, status: z.enum(STAFF_STATUSES), checkIn: z.string().max(5).optional(), checkOut: z.string().max(5).optional(), note: z.string().max(200).optional() })).min(1).max(1000),
  }), req.body);
  if (body.date > ymd(new Date())) throw new AppError(400, "Cannot mark attendance for a future date");
  let created = 0;
  let updated = 0;
  for (const r of body.records) {
    db.must("staff", r.staffId, "Staff");
    const existing = db.all<any>("staff_attendance", (a) => a.staffId === r.staffId && a.date === body.date)[0];
    if (existing) {
      db.update("staff_attendance", existing.id, { ...r, markedBy: req.user?.id || null });
      updated++;
    } else {
      db.insert("staff_attendance", { ...r, date: body.date, markedBy: req.user?.id || null });
      created++;
    }
  }
  await audit(req, "staff_attendance.marked", "StaffAttendance", null, { date: body.date, created, updated });
  res.json({ success: true, data: { created, updated } });
}));

function attendanceFor(staffId: string | null, per?: string, date?: string) {
  return db.all<any>("staff_attendance", (a) => (!staffId || a.staffId === staffId) && (!per || String(a.date).startsWith(per)) && (!date || a.date === date));
}

router.get("/staff-attendance", authorize(P.STAFF_ATTENDANCE_MANAGE), h((req, res) => {
  const { date, staffId, period: per } = req.query as Record<string, string | undefined>;
  if (!date && !per) throw new AppError(400, "Give ?date=YYYY-MM-DD or ?period=YYYY-MM");
  const rows = attendanceFor(staffId || null, per, date).map((a) => ({ ...a, staffName: staffName(db.get<any>("staff", a.staffId)) }));
  res.json({ success: true, data: rows });
}));

// ---------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------
crud(router, "/leave-types", {
  table: "leave_types",
  entity: "LeaveType",
  read: P.LEAVE_REQUEST,
  write: P.LEAVE_APPROVE,
  schema: z.object({
    name: z.string().min(1).max(80),
    code: z.string().min(1).max(10),
    daysPerYear: z.coerce.number().int().min(0).max(365),
    paid: z.boolean().default(true),
    isActive: z.boolean().default(true),
  }),
  beforeDelete: (row) => {
    if (db.all<any>("leave_requests", (r) => r.leaveTypeId === row.id).length) throw new AppError(409, "Leave type is in use; deactivate it instead");
  },
});

function leaveDaysInYear(staffId: string, leaveTypeId: string, year: number, statuses = ["approved", "pending"]) {
  return db
    .all<any>("leave_requests", (r) => r.staffId === staffId && r.leaveTypeId === leaveTypeId && statuses.includes(r.status) && String(r.from).startsWith(String(year)))
    .reduce((s, r) => s + Number(r.days || 0), 0);
}

function balanceFor(staffId: string) {
  const year = new Date().getUTCFullYear();
  return db.all<any>("leave_types", (t) => t.isActive !== false).map((t) => {
    const used = leaveDaysInYear(staffId, t.id, year, ["approved"]);
    const pending = leaveDaysInYear(staffId, t.id, year, ["pending"]);
    return { leaveTypeId: t.id, name: t.name, code: t.code, paid: t.paid !== false, entitled: Number(t.daysPerYear || 0), used, pending, available: Math.max(0, Number(t.daysPerYear || 0) - used - pending) };
  });
}

router.post("/leave-requests", authorize(P.LEAVE_REQUEST), h(async (req, res) => {
  const body = parse(z.object({ leaveTypeId: id, from: isoDate, to: isoDate, reason: z.string().min(3).max(500), staffId: id.optional() }), req.body);
  const staffId = body.staffId && can(req, P.LEAVE_APPROVE) ? body.staffId : selfStaffId(req);
  const staff = db.get<any>("staff", staffId);
  if (!staff) throw new AppError(403, "Only staff members can request leave");
  const type = db.must<any>("leave_types", body.leaveTypeId, "Leave type");
  if (type.isActive === false) throw new AppError(409, "This leave type is inactive");
  let days: number;
  try {
    days = daysBetweenInclusive(body.from, body.to);
  } catch (e: any) {
    throw new AppError(400, e.message);
  }
  if (body.from.slice(0, 4) !== body.to.slice(0, 4)) throw new AppError(400, "Split leave that crosses a year boundary into two requests");
  const overlap = db.all<any>("leave_requests", (r) => r.staffId === staffId && ["approved", "pending"].includes(r.status) && r.from <= body.to && body.from <= r.to);
  if (overlap.length) throw new AppError(409, `Overlaps an existing ${overlap[0].status} request (${overlap[0].from} → ${overlap[0].to})`);
  const used = leaveDaysInYear(staffId, type.id, Number(body.from.slice(0, 4)));
  if (type.paid !== false && used + days > Number(type.daysPerYear || 0)) {
    throw new AppError(409, `Not enough ${type.name} balance: ${Math.max(0, Number(type.daysPerYear) - used)} day(s) left, ${days} requested`);
  }
  const row = db.insert("leave_requests", { staffId, leaveTypeId: type.id, from: body.from, to: body.to, days, reason: body.reason, paid: type.paid !== false, status: "pending", requestedBy: req.user?.id || null });
  res.status(201).json({ success: true, data: row });
}));

router.get("/leave-requests", authorize(P.LEAVE_REQUEST), h((req, res) => {
  const approver = can(req, P.LEAVE_APPROVE);
  let rows = db.all<any>("leave_requests", (r) => approver || r.staffId === selfStaffId(req));
  if (req.query.status) rows = rows.filter((r) => r.status === req.query.status);
  if (req.query.staffId && approver) rows = rows.filter((r) => r.staffId === req.query.staffId);
  rows.sort((a, b) => String(b.from).localeCompare(String(a.from)));
  const p = paginate(rows.map((r) => ({ ...r, staffName: staffName(db.get<any>("staff", r.staffId)), leaveType: db.get<any>("leave_types", r.leaveTypeId)?.name || null })), req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

router.post("/leave-requests/:id/decide", authorize(P.LEAVE_APPROVE), h(async (req, res) => {
  const body = parse(z.object({ decision: z.enum(["approved", "rejected"]), note: z.string().max(300).optional() }), req.body);
  const r = db.must<any>("leave_requests", req.params.id, "Leave request");
  if (r.status !== "pending") throw new AppError(409, `Request is already ${r.status}`);
  if (r.staffId === selfStaffId(req)) throw new AppError(403, "You cannot decide your own leave request");
  const updated = db.update("leave_requests", r.id, { status: body.decision, decisionNote: body.note || null, decidedBy: req.user?.id || null, decidedAt: new Date() });
  await audit(req, `leave.${body.decision}`, "LeaveRequest", r.id, { staffId: r.staffId, days: r.days });
  res.json({ success: true, data: updated });
}));

router.post("/leave-requests/:id/cancel", authorize(P.LEAVE_REQUEST), h(async (req, res) => {
  const r = db.must<any>("leave_requests", req.params.id, "Leave request");
  if (r.staffId !== selfStaffId(req) && !can(req, P.LEAVE_APPROVE)) throw new AppError(403, "You can cancel only your own requests");
  if (r.status !== "pending" && !(r.status === "approved" && r.from > ymd(new Date()))) throw new AppError(409, "Only pending or future approved leave can be cancelled");
  res.json({ success: true, data: db.update("leave_requests", r.id, { status: "cancelled", cancelledAt: new Date(), cancelledBy: req.user?.id || null }) });
}));

router.get("/leave-balance", authorize(P.LEAVE_REQUEST), h((req, res) => {
  const staffId = req.query.staffId && can(req, P.LEAVE_APPROVE) ? String(req.query.staffId) : selfStaffId(req);
  res.json({ success: true, data: balanceFor(staffId) });
}));

// ---------------------------------------------------------------------------
// Salary structures & payroll
// ---------------------------------------------------------------------------
const component = z.object({ name: z.string().min(1).max(60), amount: money, kind: z.enum(["flat", "percent_of_basic"]).default("flat") });

crud(router, "/salary-structures", {
  table: "salary_structures",
  entity: "SalaryStructure",
  read: P.PAYROLL_READ,
  write: P.PAYROLL_RUN,
  filters: ["staffId"],
  schema: z.object({
    staffId: id,
    basic: money,
    allowances: z.array(component).max(20).default([]),
    deductions: z.array(component).max(20).default([]),
    effectiveFrom: isoDate,
    bankAccount: z.string().max(40).optional(),
    mfsNumber: z.string().max(20).optional(),
    isActive: z.boolean().default(true),
  }),
  prepare: (d, _req, existing) => {
    const m = { ...existing, ...d };
    db.must("staff", m.staffId, "Staff");
    if (m.isActive !== false && db.all<any>("salary_structures", (s) => s.staffId === m.staffId && s.isActive !== false && s.id !== existing?.id).length) {
      throw new AppError(409, "This staff member already has an active salary structure; deactivate it first");
    }
    return d;
  },
});

function attendanceSummary(req: Request, staffId: string, per: string, workingDays: number) {
  const weekend = new Set(weekendDays(req));
  const days = monthDays(per).filter((d) => !weekend.has(new Date(`${d}T00:00:00Z`).getUTCDay()));
  const att = new Map(attendanceFor(staffId, per).map((a) => [a.date, a.status]));
  const leaves = db.all<any>("leave_requests", (r) => r.staffId === staffId && r.status === "approved" && r.from <= `${per}-31` && r.to >= `${per}-01`);
  const onLeave = (d: string) => leaves.find((l) => l.from <= d && d <= l.to);
  let absentDays = 0;
  let unpaidLeaveDays = 0;
  for (const d of days) {
    const l = onLeave(d);
    if (l) {
      if (l.paid === false) unpaidLeaveDays++;
      continue;
    }
    const st = att.get(d);
    if (st === "absent") absentDays++;
    else if (st === "half_day") absentDays += 0.5;
  }
  return { workingDays: workingDays || days.length, absentDays, unpaidLeaveDays };
}

router.post("/payroll/run", authorize(P.PAYROLL_RUN), h(async (req, res) => {
  const body = parse(z.object({ period, workingDays: z.coerce.number().int().min(1).max(31).optional(), dryRun: z.boolean().default(false) }), req.body);
  const prior = db.all<any>("payroll_runs", (r) => r.period === body.period && r.status !== "cancelled")[0];
  if (prior && !body.dryRun) throw new AppError(409, `Payroll for ${body.period} already exists (${prior.status}). Cancel it to re-run.`);
  const structures = db.all<any>("salary_structures", (s) => s.isActive !== false && s.effectiveFrom <= `${body.period}-31`);
  if (!structures.length) throw new AppError(400, "No active salary structures. Add salary structures first.");
  const slips = structures.map((st) => {
    const staff = db.get<any>("staff", st.staffId);
    const att = attendanceSummary(req, st.staffId, body.period, body.workingDays || 0);
    return { staffId: st.staffId, staffName: staffName(staff), structureId: st.id, attendance: att, ...computePayslip(st, att) };
  });
  const totals = { gross: round2(slips.reduce((s, x) => s + x.gross, 0)), deductions: round2(slips.reduce((s, x) => s + x.totalDeductions, 0)), net: round2(slips.reduce((s, x) => s + x.net, 0)), staff: slips.length };
  if (body.dryRun) return res.json({ success: true, dryRun: true, data: { totals, payslips: slips } });
  const run = db.insert("payroll_runs", { period: body.period, status: "draft", ...totals, runBy: req.user?.id || null, runAt: new Date() });
  for (const s of slips) db.insert("payslips", { ...s, runId: run.id, period: body.period, status: "draft" });
  await audit(req, "payroll.run", "PayrollRun", run.id, { period: body.period, ...totals });
  res.status(201).json({ success: true, data: { run, totals } });
}));

router.get("/payroll/runs", authorize(P.PAYROLL_READ), h((req, res) => {
  const rows = db.all<any>("payroll_runs").sort((a, b) => String(b.period).localeCompare(String(a.period)));
  res.json({ success: true, data: rows });
}));

router.get("/payroll/runs/:id", authorize(P.PAYROLL_READ), h((req, res) => {
  const run = db.must<any>("payroll_runs", req.params.id, "Payroll run");
  res.json({ success: true, data: { ...run, payslips: db.all<any>("payslips", (p) => p.runId === run.id) } });
}));

router.post("/payroll/runs/:id/approve", authorize(P.PAYROLL_RUN), h(async (req, res) => {
  const run = db.must<any>("payroll_runs", req.params.id, "Payroll run");
  if (run.status !== "draft") throw new AppError(409, `Run is ${run.status}`);
  if (run.runBy && run.runBy === req.user?.id && req.user?.role !== "admin") throw new AppError(403, "Maker-checker: a different person must approve this payroll");
  const updated = db.update("payroll_runs", run.id, { status: "approved", approvedBy: req.user?.id || null, approvedAt: new Date() });
  for (const p of db.all<any>("payslips", (p) => p.runId === run.id)) db.update("payslips", p.id, { status: "approved" });
  await audit(req, "payroll.approved", "PayrollRun", run.id, { period: run.period, net: run.net });
  res.json({ success: true, data: updated });
}));

router.post("/payroll/runs/:id/pay", authorize(P.PAYROLL_RUN), h(async (req, res) => {
  const body = parse(z.object({ method: z.enum(["cash", "bank-transfer", "cheque"]).default("bank-transfer"), reference: z.string().max(80).optional() }), req.body || {});
  const run = db.must<any>("payroll_runs", req.params.id, "Payroll run");
  if (run.status !== "approved") throw new AppError(409, "Approve the payroll before paying it");
  for (const p of db.all<any>("payslips", (p) => p.runId === run.id)) db.update("payslips", p.id, { status: "paid", paidAt: new Date() });
  const expense = db.insert("expenses", {
    category: "salary",
    subcategory: "payroll",
    amount: run.net,
    description: `Payroll ${run.period} (${run.staff} staff)`,
    date: new Date(),
    paymentMethod: body.method,
    transactionId: body.reference || null,
    status: "paid",
    approvedBy: run.approvedBy || null,
    payrollRunId: run.id,
  });
  const updated = db.update("payroll_runs", run.id, { status: "paid", paidAt: new Date(), paidBy: req.user?.id || null, expenseId: expense.id });
  await audit(req, "payroll.paid", "PayrollRun", run.id, { period: run.period, net: run.net, expenseId: expense.id });
  res.json({ success: true, data: updated });
}));

router.post("/payroll/runs/:id/cancel", authorize(P.PAYROLL_RUN), h(async (req, res) => {
  const run = db.must<any>("payroll_runs", req.params.id, "Payroll run");
  if (run.status === "paid") throw new AppError(409, "A paid payroll cannot be cancelled");
  for (const p of db.all<any>("payslips", (p) => p.runId === run.id)) db.update("payslips", p.id, { status: "cancelled" });
  const updated = db.update("payroll_runs", run.id, { status: "cancelled", cancelledBy: req.user?.id || null, cancelledAt: new Date() });
  await audit(req, "payroll.cancelled", "PayrollRun", run.id, { period: run.period });
  res.json({ success: true, data: updated });
}));

async function payslipPdf(req: Request, slip: any) {
  const org: any = container.platformSaas.getTenant(tenantKey(req)) || {};
  const row = (k: string, v: number) => `<tr><td>${escapeHtml(k)}</td><td>BDT ${v}</td></tr>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<h3>${escapeHtml(org.name || "Institution")}</h3><p>PAYSLIP ${escapeHtml(slip.period)}</p>
<p>${escapeHtml(slip.staffName)}</p>
<table>${row("Basic", slip.basic)}${(slip.allowances || []).map((a: any) => row(a.name, a.amount)).join("")}
${row("Gross", slip.gross)}${(slip.deductions || []).map((d: any) => row(`- ${d.name}`, d.amount)).join("")}
${row("Net pay", slip.net)}</table>
<p>Working days: ${slip.attendance?.workingDays ?? ""}, absent: ${slip.attendance?.absentDays ?? 0}, unpaid leave: ${slip.attendance?.unpaidLeaveDays ?? 0}</p>
<p>Status: ${escapeHtml(slip.status)}</p></body></html>`;
  return container.pdf.renderHtmlToPdf(html, { format: "A4" });
}

router.get("/payslips/:id/pdf", authorize(P.PAYROLL_READ), h(async (req, res) => {
  const slip = db.must<any>("payslips", req.params.id, "Payslip");
  res.setHeader("Content-Type", "application/pdf");
  res.send(await payslipPdf(req, slip));
}));

// ---------------------------------------------------------------------------
// Staff self-service
// ---------------------------------------------------------------------------
router.get("/me/attendance", authorize(P.LEAVE_REQUEST), h((req, res) => {
  const per = String(req.query.period || ymd(new Date()).slice(0, 7));
  res.json({ success: true, data: attendanceFor(selfStaffId(req), per) });
}));

router.get("/me/payslips", authorize(P.LEAVE_REQUEST), h((req, res) => {
  const rows = db.all<any>("payslips", (p) => p.staffId === selfStaffId(req) && ["approved", "paid"].includes(p.status)).sort((a, b) => String(b.period).localeCompare(String(a.period)));
  res.json({ success: true, data: rows });
}));

router.get("/me/payslips/:id/pdf", authorize(P.LEAVE_REQUEST), h(async (req, res) => {
  const slip = db.must<any>("payslips", req.params.id, "Payslip");
  if (slip.staffId !== selfStaffId(req) || !["approved", "paid"].includes(slip.status)) throw new AppError(404, "Payslip not found");
  res.setHeader("Content-Type", "application/pdf");
  res.send(await payslipPdf(req, slip));
}));

export default router;
