import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, isoDate, period, money, id, paginate, tenantKey } from "../http/moduleKit";
import { resolveScope, assertStudentAccess, assertStaff, AccessScope } from "../middlewares/accessScope";
import * as fees from "../application/modules/fees";
import { startCheckout, ONLINE_GATEWAYS } from "../application/modules/onlinePayments";
import { agingBucket, round2 } from "../domain/fees/FeeEngine";
import { container } from "../composition/container";
import { escapeHtml } from "../shared/html";
import { guardianPhonesForStudent, sendTenantSms, studentName, InsufficientSmsCreditsError } from "../application/modules/notifications";

/** Fee engine: heads → structures → invoices → waivers / collection → receipts, dues, fines, reminders. */
const router = Router();

crud(router, "/heads", {
  table: "fee_heads",
  entity: "FeeHead",
  read: P.PAYMENTS_READ,
  write: P.FEES_STRUCTURE_MANAGE,
  search: ["name", "code"],
  schema: z.object({
    name: z.string().min(1).max(120),
    code: z.string().min(1).max(30),
    category: z.enum(["tuition", "admission", "exam", "transport", "hostel", "library", "session", "other"]).default("tuition"),
    isRefundable: z.boolean().default(false),
  }),
  prepare: (d, _req, existing) => {
    const code = (d.code ?? existing?.code ?? "").toUpperCase();
    if (db.all<any>("fee_heads", (f) => String(f.code).toUpperCase() === code && f.id !== existing?.id).length) {
      throw new AppError(409, `Fee head code '${code}' already exists`);
    }
    return { ...d, ...(d.code ? { code } : {}) };
  },
  beforeDelete: (row) => {
    if (db.all<any>("fee_structures", (s) => (s.items || []).some((i: any) => i.feeHeadId === row.id)).length) {
      throw new AppError(409, "This fee head is used by a fee structure");
    }
  },
});

crud(router, "/structures", {
  table: "fee_structures",
  entity: "FeeStructure",
  read: P.PAYMENTS_READ,
  write: P.FEES_STRUCTURE_MANAGE,
  filters: ["classRoomId", "batchId", "academicYearId"],
  schema: z.object({
    name: z.string().min(1).max(150),
    academicYearId: id.optional(),
    classRoomId: id.optional(),
    classLevelId: id.optional(),
    batchId: id.optional(),
    items: z.array(z.object({ feeHeadId: id, amount: money })).min(1).max(30),
    frequency: z.enum(["monthly", "termly", "yearly", "one_time"]).default("monthly"),
    dueDay: z.coerce.number().int().min(1).max(28).default(10),
    isActive: z.boolean().default(true),
  }),
  prepare: (d, _req, existing) => {
    const m = { ...existing, ...d };
    if (![m.classRoomId, m.classLevelId, m.batchId].some(Boolean)) {
      throw new AppError(400, "Choose who the structure applies to: classRoomId, classLevelId or batchId");
    }
    for (const it of d.items || []) db.must("fee_heads", it.feeHeadId, "Fee head");
    return d;
  },
});

crud(router, "/fine-rules", {
  table: "fine_rules",
  entity: "FineRule",
  read: P.PAYMENTS_READ,
  write: P.FEES_STRUCTURE_MANAGE,
  schema: z.object({
    name: z.string().min(1).max(120),
    graceDays: z.coerce.number().int().min(0).max(120).default(0),
    kind: z.enum(["flat", "per_day", "percent"]),
    amount: money,
    maxAmount: money.optional(),
    isActive: z.boolean().default(true),
  }),
});

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------
function scopeInvoices(scope: AccessScope, rows: any[]) {
  if (scope.all) return rows;
  if (scope.role === "teacher") return [];
  return rows.filter((r) => scope.studentIds.has(String(r.studentId)));
}

function withStudent(inv: any) {
  const s = db.get<any>("students", inv.studentId);
  return { ...inv, student: s ? { id: s.id, studentId: s.studentId, name: studentName(s), classRoomId: s.classRoomId } : null };
}

router.post("/invoices/generate", authorize(P.FEES_STRUCTURE_MANAGE), h(async (req, res) => {
  const body = parse(z.object({ period: period.optional(), structureId: id.optional(), dryRun: z.boolean().default(false) }), req.body);
  const periodDate = body.period ? new Date(`${body.period}-01T00:00:00Z`) : new Date();
  const result = await fees.generateInvoices({ periodDate, structureId: body.structureId, dryRun: body.dryRun, actorId: req.user?.id });
  if (!body.dryRun) await audit(req, "invoices.generated", "FeeInvoice", null, { period: body.period, created: result.created, skipped: result.skipped });
  res.json({ success: true, data: result });
}));

router.post("/invoices", authorize(P.FEES_STRUCTURE_MANAGE), h(async (req, res) => {
  const body = parse(z.object({ studentId: id, lines: z.array(z.object({ feeHeadId: id, amount: money })).min(1).max(30), dueDate: isoDate, note: z.string().max(300).optional() }), req.body);
  const inv = await fees.createAdHocInvoice(body, req.user?.id);
  await audit(req, "invoice.created", "FeeInvoice", inv.id, { studentId: body.studentId, net: inv.net });
  res.status(201).json({ success: true, data: inv });
}));

router.get("/invoices", authorize(P.PAYMENTS_READ), h((req, res) => {
  const scope = resolveScope(req);
  let rows = scopeInvoices(scope, db.all<any>("fee_invoices"));
  const { status, studentId, period: per, classRoomId } = req.query as Record<string, string | undefined>;
  if (studentId) rows = rows.filter((r) => String(r.studentId) === studentId);
  if (status) rows = rows.filter((r) => r.status === status);
  if (per) rows = rows.filter((r) => r.period === per);
  if (classRoomId) {
    const ids = new Set(db.all<any>("students", (s) => String(s.classRoomId) === classRoomId).map((s) => String(s.id)));
    rows = rows.filter((r) => ids.has(String(r.studentId)));
  }
  rows.sort((a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime());
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data.map(withStudent), pagination: p.pagination });
}));

router.get("/invoices/:id", authorize(P.PAYMENTS_READ), h((req, res) => {
  const inv = db.must<any>("fee_invoices", req.params.id, "Invoice");
  assertStudentAccess(resolveScope(req), String(inv.studentId));
  const receipts = db.all<any>("receipts", (r) => r.invoiceId === inv.id);
  const waivers = db.all<any>("waivers", (w) => w.invoiceId === inv.id);
  res.json({ success: true, data: { ...withStudent(inv), receipts, waivers } });
}));

router.post("/invoices/:id/waivers", authorize(P.FEES_WAIVE), h(async (req, res) => {
  const body = parse(z.object({ kind: z.enum(["flat", "percent"]), value: z.coerce.number().positive(), feeHeadId: id.optional(), reason: z.string().min(3).max(300) }), req.body);
  const inv = fees.addWaiver(req.params.id, body, req.user?.id);
  await audit(req, "invoice.waiver_granted", "FeeInvoice", req.params.id, body);
  res.json({ success: true, data: inv });
}));

router.post("/invoices/:id/collect", authorize(P.FEES_COLLECT), h(async (req, res) => {
  const body = parse(z.object({ amount: z.coerce.number().positive(), method: z.enum(fees.PAYMENT_METHODS), reference: z.string().max(80).optional(), note: z.string().max(300).optional() }), req.body);
  const result = await fees.collect(req.params.id, body, { id: req.user?.id, tenantId: tenantKey(req) });
  await audit(req, "fee.collected", "Receipt", result.receipt.id, { invoiceId: req.params.id, amount: body.amount, method: body.method, receiptNo: result.receipt.receiptNo });
  res.status(201).json({ success: true, data: result });
}));

// Online payment (guardian / student self-service, or staff on their behalf)
router.post("/invoices/:id/pay-online", authorize(P.PAYMENTS_READ), h(async (req, res) => {
  const body = parse(z.object({ gateway: z.enum(ONLINE_GATEWAYS), amount: z.coerce.number().positive().optional() }), req.body);
  const inv = db.must<any>("fee_invoices", req.params.id, "Invoice");
  assertStudentAccess(resolveScope(req), String(inv.studentId));
  const checkout = await startCheckout(tenantKey(req), req.params.id, body, { id: req.user?.id, email: req.user?.email });
  await audit(req, "fee.online_checkout_started", "FeeInvoice", req.params.id, { gateway: body.gateway, amount: checkout.amount, ref: checkout.id });
  res.status(201).json({ success: true, data: { ref: checkout.id, gateway: checkout.gateway, amount: checkout.amount, redirectUrl: checkout.redirectUrl, expiresAt: checkout.expiresAt } });
}));

router.get("/online-payments", authorize(P.PAYMENTS_READ), h((req, res) => {
  const scope = resolveScope(req);
  const status = req.query.status ? String(req.query.status) : undefined;
  const rows = db
    .all<any>("online_payments", (p) => (!status || p.status === status) && (scope.all || scope.studentIds.has(String(p.studentId))))
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .map(({ redirectUrl, ...p }) => p);
  res.json({ success: true, ...paginate(rows, req) });
}));

router.post("/invoices/:id/void", authorize(P.FEES_VOID), h(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
  const inv = fees.voidInvoice(req.params.id, reason, req.user?.id);
  await audit(req, "invoice.voided", "FeeInvoice", req.params.id, { reason });
  res.json({ success: true, data: inv });
}));

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------
router.get("/receipts", authorize(P.PAYMENTS_READ), h((req, res) => {
  const scope = resolveScope(req);
  let rows = scopeInvoices(scope, db.all<any>("receipts"));
  const { from, to, method } = req.query as Record<string, string | undefined>;
  if (from) rows = rows.filter((r) => new Date(r.receivedAt) >= new Date(`${from}T00:00:00Z`));
  if (to) rows = rows.filter((r) => new Date(r.receivedAt) <= new Date(`${to}T23:59:59Z`));
  if (method) rows = rows.filter((r) => r.method === method);
  rows.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data.map(withStudent), pagination: p.pagination });
}));

router.get("/receipts/:id/pdf", authorize(P.PAYMENTS_READ), h(async (req, res) => {
  const r = db.must<any>("receipts", req.params.id, "Receipt");
  assertStudentAccess(resolveScope(req), String(r.studentId));
  const inv = db.get<any>("fee_invoices", r.invoiceId);
  const st = db.get<any>("students", r.studentId);
  const org: any = container.platformSaas.getTenant(tenantKey(req)) || {};
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:'Noto Sans Bengali',sans-serif;font-size:11px}td{padding:2px 0}</style></head><body>
<h3>${escapeHtml(org.name || "Institution")}</h3>
<p>MONEY RECEIPT ${escapeHtml(r.receiptNo)}${r.voidedAt ? " (VOID)" : ""}</p>
<p>Date: ${escapeHtml(new Date(r.receivedAt).toISOString().slice(0, 10))}</p>
<p>Student: ${escapeHtml(studentName(st))} (${escapeHtml(st?.studentId || "")})</p>
<p>Invoice: ${escapeHtml(inv?.invoiceNo || "")} Period: ${escapeHtml(inv?.period || "")}</p>
<table>${(inv?.lines || []).map((l: any) => `<tr><td>${escapeHtml(l.name)}</td><td>BDT ${l.amount}${l.waived ? ` (-${l.waived})` : ""}</td></tr>`).join("")}</table>
<p>Paid now: BDT ${r.amount} via ${escapeHtml(r.method)}${r.reference ? ` (${escapeHtml(r.reference)})` : ""}</p>
<p>Balance due: BDT ${inv?.balance ?? 0}</p>
</body></html>`;
  const pdf = await container.pdf.renderHtmlToPdf(html, { format: "THERMAL_80MM" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${String(r.receiptNo).replace(/[^A-Za-z0-9-]/g, "")}.pdf"`);
  res.send(pdf);
}));

router.post("/receipts/:id/void", authorize(P.FEES_VOID), h(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
  const inv = fees.voidReceipt(req.params.id, reason, req.user?.id);
  await audit(req, "receipt.voided", "Receipt", req.params.id, { reason });
  res.json({ success: true, data: inv });
}));

// ---------------------------------------------------------------------------
// Dues, fines, reminders, summary
// ---------------------------------------------------------------------------
function duesRows(asOf: Date) {
  const byStudent = new Map<string, any>();
  for (const inv of db.all<any>("fee_invoices", (i) => ["unpaid", "partial"].includes(i.status))) {
    const bucket = agingBucket(new Date(inv.dueDate), asOf);
    const key = String(inv.studentId);
    const row = byStudent.get(key) || { studentId: key, total: 0, invoices: 0, current: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
    row.total = round2(row.total + Number(inv.balance || 0));
    row[bucket] = round2(row[bucket] + Number(inv.balance || 0));
    row.invoices++;
    byStudent.set(key, row);
  }
  return Array.from(byStudent.values()).map((r) => {
    const s = db.get<any>("students", r.studentId);
    return { ...r, name: studentName(s), code: s?.studentId, classRoomId: s?.classRoomId };
  });
}

router.get("/dues", authorize(P.PAYMENTS_READ), h((req, res) => {
  assertStaff(resolveScope(req));
  const asOf = req.query.asOf ? new Date(`${req.query.asOf}T00:00:00Z`) : new Date();
  let rows = duesRows(asOf).sort((a, b) => b.total - a.total);
  if (req.query.classRoomId) rows = rows.filter((r) => String(r.classRoomId) === String(req.query.classRoomId));
  const totalsByBucket = rows.reduce(
    (acc, r) => {
      for (const k of ["total", "current", "1-30", "31-60", "61-90", "90+"]) acc[k] = round2((acc[k] || 0) + r[k]);
      return acc;
    },
    {} as Record<string, number>
  );
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data, totals: totalsByBucket, pagination: p.pagination });
}));

router.post("/fines/apply", authorize(P.FEES_STRUCTURE_MANAGE), h(async (req, res) => {
  const body = parse(z.object({ asOf: isoDate.optional() }), req.body || {});
  const result = fees.applyFines(body.asOf ? new Date(`${body.asOf}T00:00:00Z`) : new Date());
  await audit(req, "fines.applied", "FeeInvoice", null, result);
  res.json({ success: true, data: result });
}));

router.post("/reminders", authorize(P.SMS_SEND), h(async (req, res) => {
  const body = parse(z.object({ minBalance: money.default(1), classRoomId: id.optional(), dryRun: z.boolean().default(true) }), req.body || {});
  const t = tenantKey(req);
  let rows = duesRows(new Date()).filter((r) => r.total >= body.minBalance);
  if (body.classRoomId) rows = rows.filter((r) => String(r.classRoomId) === body.classRoomId);
  const org: any = container.platformSaas.getTenant(t) || {};
  const recipients = rows.flatMap((r) => guardianPhonesForStudent(t, r.studentId).map((phone) => ({ phone, r })));
  if (body.dryRun) return res.json({ success: true, dryRun: true, data: { students: rows.length, messages: recipients.length } });
  let sent = 0;
  let stoppedForCredits = false;
  for (const { phone, r } of recipients) {
    try {
      const out = await sendTenantSms(t, {
        to: phone,
        message: `Dear guardian, ৳${r.total} fee is due for ${r.name}. Please pay at the earliest. - ${org.name || "School"}`,
        category: "dues",
        studentId: r.studentId,
        actorId: req.user?.id,
      });
      if (out.sent) sent++;
    } catch (e) {
      if (e instanceof InsufficientSmsCreditsError) {
        stoppedForCredits = true;
        break;
      }
      throw e;
    }
  }
  await audit(req, "fees.reminders_sent", "FeeInvoice", null, { sent, students: rows.length, stoppedForCredits });
  res.json({ success: true, data: { sent, students: rows.length, stoppedForCredits } });
}));

router.get("/summary", authorize(P.PAYMENTS_READ), h((req, res) => {
  assertStaff(resolveScope(req));
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const receipts = db.all<any>("receipts", (r) => !r.voidedAt);
  const sum = (xs: any[]) => round2(xs.reduce((s, r) => s + Number(r.amount || 0), 0));
  const open = db.all<any>("fee_invoices", (i) => ["unpaid", "partial"].includes(i.status));
  res.json({
    success: true,
    data: {
      collectedToday: sum(receipts.filter((r) => new Date(r.receivedAt).toISOString().slice(0, 10) === today)),
      collectedThisMonth: sum(receipts.filter((r) => new Date(r.receivedAt).toISOString().slice(0, 7) === month)),
      outstanding: round2(open.reduce((s, i) => s + Number(i.balance || 0), 0)),
      overdueInvoices: open.filter((i) => new Date(i.dueDate) < now).length,
      byMethod: Object.fromEntries(
        Array.from(new Set(receipts.map((r) => r.method))).map((m) => [m, sum(receipts.filter((r) => r.method === m && new Date(r.receivedAt).toISOString().slice(0, 7) === month))])
      ),
    },
  });
}));

export default router;
