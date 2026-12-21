import { db, serial } from "./store";
import { AppError } from "../../middlewares/errorHandler";
import {
  InvoiceLine,
  FeeFrequency,
  applyWaiver,
  computeFine,
  dueDateFor,
  invoiceKey,
  periodKey,
  round2,
  statusOf,
  totals,
  FineRule,
} from "../../domain/fees/FeeEngine";
import { guardianPhonesForStudent, sendTenantSms, studentName, InsufficientSmsCreditsError } from "./notifications";
import { container } from "../../composition/container";
import { enrollmentBatchId, enrollmentStudentId, isActiveEnrollment } from "../../domain/batches/fields";

/** Fee engine application service (runs inside the request's tenant RLS context). */

export function recompute(invoice: any) {
  const lines: InvoiceLine[] = invoice.lines || [];
  const t = totals(lines, Number(invoice.paid || 0));
  return { ...t, status: statusOf(lines, Number(invoice.paid || 0), invoice.status === "void") };
}

function structureStudents(structure: any): any[] {
  const active = (s: any) => (s.status || "active") === "active";
  if (structure.batchId) {
    const ids = new Set(db.all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === String(structure.batchId) && isActiveEnrollment(e)).map(enrollmentStudentId));
    return db.all<any>("students", (s) => ids.has(String(s.id)) && active(s));
  }
  if (structure.classRoomId) return db.all<any>("students", (s) => String(s.classRoomId) === String(structure.classRoomId) && active(s));
  if (structure.classLevelId) {
    const classIds = new Set(db.all<any>("class_sections", (c) => String(c.classLevelId) === String(structure.classLevelId)).map((c) => String(c.id)));
    return db.all<any>("students", (s) => classIds.has(String(s.classRoomId)) && active(s));
  }
  return [];
}

function linesFor(structure: any): InvoiceLine[] {
  return (structure.items || []).map((it: any) => {
    const head = db.get<any>("fee_heads", it.feeHeadId);
    return { feeHeadId: it.feeHeadId, name: head?.name || it.name || "Fee", amount: round2(it.amount), waived: 0 };
  });
}

/**
 * Generates invoices for a billing period. Idempotent: each student × structure × period gets at
 * most one invoice, so re-running (or the monthly job firing twice) never duplicates.
 */
export async function generateInvoices(opts: { periodDate: Date; structureId?: string; dryRun?: boolean; actorId?: string }) {
  const structures = db.all<any>("fee_structures", (s) => s.isActive !== false && (!opts.structureId || s.id === opts.structureId));
  if (opts.structureId && !structures.length) throw new AppError(404, "Fee structure not found or inactive");
  const existingKeys = new Set(db.all<any>("fee_invoices").map((i) => i.key).filter(Boolean));
  const result = { created: 0, skipped: 0, total: 0, invoices: [] as string[] };
  for (const st of structures) {
    const freq = (st.frequency || "monthly") as FeeFrequency;
    const period = periodKey(freq, opts.periodDate);
    const lines = linesFor(st);
    if (!lines.length) continue;
    for (const student of structureStudents(st)) {
      result.total++;
      const key = invoiceKey(String(student.id), st.id, period);
      if (existingKeys.has(key)) {
        result.skipped++;
        continue;
      }
      if (opts.dryRun) {
        result.created++;
        continue;
      }
      const t = totals(lines, 0);
      const inv = db.insert("fee_invoices", {
        invoiceNo: await serial("invoice", `INV-${opts.periodDate.getUTCFullYear()}-`),
        key,
        studentId: student.id,
        structureId: st.id,
        period,
        lines,
        dueDate: dueDateFor(freq === "monthly" ? period : `${opts.periodDate.getUTCFullYear()}-${String(opts.periodDate.getUTCMonth() + 1).padStart(2, "0")}`, st.dueDay || 10),
        ...t,
        status: statusOf(lines, 0),
        createdBy: opts.actorId || "system",
      });
      existingKeys.add(key);
      result.created++;
      result.invoices.push(inv.id);
    }
  }
  return result;
}

export async function createAdHocInvoice(input: { studentId: string; lines: { feeHeadId: string; amount: number }[]; dueDate: string; note?: string }, actorId?: string) {
  db.must("students", input.studentId, "Student");
  const lines: InvoiceLine[] = input.lines.map((l) => {
    const head = db.must<any>("fee_heads", l.feeHeadId, "Fee head");
    return { feeHeadId: l.feeHeadId, name: head.name, amount: round2(l.amount), waived: 0 };
  });
  const t = totals(lines, 0);
  return db.insert("fee_invoices", {
    invoiceNo: await serial("invoice", `INV-${new Date().getUTCFullYear()}-`),
    key: null,
    studentId: input.studentId,
    structureId: null,
    period: "adhoc",
    lines,
    dueDate: new Date(`${input.dueDate}T00:00:00Z`),
    note: input.note || null,
    ...t,
    status: statusOf(lines, 0),
    createdBy: actorId || null,
  });
}

export function addWaiver(invoiceId: string, w: { kind: "flat" | "percent"; value: number; feeHeadId?: string; reason: string }, actorId?: string) {
  const inv = db.must<any>("fee_invoices", invoiceId, "Invoice");
  if (inv.status === "void") throw new AppError(409, "Invoice is void");
  let lines: InvoiceLine[];
  try {
    lines = applyWaiver(inv.lines || [], w);
  } catch (e: any) {
    throw new AppError(400, e.message);
  }
  const t = totals(lines, Number(inv.paid || 0));
  if (t.net < Number(inv.paid || 0)) throw new AppError(409, "Waiver would make the invoice smaller than the amount already paid. Refund first.");
  db.insert("waivers", { invoiceId, studentId: inv.studentId, ...w, approvedBy: actorId || null });
  return db.update("fee_invoices", invoiceId, { lines, ...t, status: statusOf(lines, Number(inv.paid || 0)) });
}

export const PAYMENT_METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "card", "sslcommerz", "cheque"] as const;

export async function collect(invoiceId: string, input: { amount: number; method: (typeof PAYMENT_METHODS)[number]; reference?: string; note?: string }, actor: { id?: string; tenantId: string }) {
  const inv = db.must<any>("fee_invoices", invoiceId, "Invoice");
  if (inv.status === "void") throw new AppError(409, "Invoice is void");
  const { balance } = recompute(inv);
  const amount = round2(input.amount);
  if (amount <= 0) throw new AppError(400, "Amount must be positive");
  if (amount > balance) throw new AppError(400, `Amount exceeds the outstanding balance (৳${balance})`);
  if (input.reference && input.method !== "cash") {
    const dup = db.all<any>("receipts", (r) => !r.voidedAt && r.method === input.method && r.reference && r.reference.toLowerCase() === input.reference!.toLowerCase());
    if (dup.length) throw new AppError(409, `Transaction reference '${input.reference}' was already used on receipt ${dup[0].receiptNo}`);
  }
  const receipt = db.insert("receipts", {
    receiptNo: await serial("receipt", `RCPT-${new Date().getUTCFullYear()}-`),
    invoiceId,
    studentId: inv.studentId,
    amount,
    method: input.method,
    reference: input.reference || null,
    note: input.note || null,
    receivedBy: actor.id || null,
    receivedAt: new Date(),
    voidedAt: null,
  });
  db.insert("payment_allocations", { receiptId: receipt.id, invoiceId, amount });
  const paid = round2(Number(inv.paid || 0) + amount);
  const updated = db.update("fee_invoices", invoiceId, { ...totals(inv.lines || [], paid), status: statusOf(inv.lines || [], paid) });

  // Best-effort SMS receipt to guardians (never blocks the collection).
  let smsSent = 0;
  try {
    const cfg: any = container.governance.getTenantGovernance(actor.tenantId);
    if (cfg.featureFlags?.sms && (cfg.notificationSettings?.receipts ?? true)) {
      const st = db.get<any>("students", inv.studentId);
      const text = `Received ৳${amount} for ${studentName(st)} (${inv.invoiceNo}). Receipt ${receipt.receiptNo}. Due now ৳${updated.balance}.`;
      for (const phone of guardianPhonesForStudent(actor.tenantId, String(inv.studentId))) {
        const r = await sendTenantSms(actor.tenantId, { to: phone, message: text, category: "receipt", studentId: inv.studentId, actorId: actor.id });
        if (r.sent) smsSent++;
      }
    }
  } catch (e) {
    if (!(e instanceof InsufficientSmsCreditsError)) console.error("Receipt SMS failed:", (e as Error).message);
  }
  return { receipt, invoice: updated, smsSent };
}

export function voidReceipt(receiptId: string, reason: string, actorId?: string) {
  const r = db.must<any>("receipts", receiptId, "Receipt");
  if (r.voidedAt) throw new AppError(409, "Receipt is already void");
  const inv = db.must<any>("fee_invoices", r.invoiceId, "Invoice");
  const paid = round2(Math.max(0, Number(inv.paid || 0) - Number(r.amount)));
  db.update("receipts", receiptId, { voidedAt: new Date(), voidedBy: actorId || null, voidReason: reason });
  return db.update("fee_invoices", inv.id, { ...totals(inv.lines || [], paid), status: statusOf(inv.lines || [], paid) });
}

export function voidInvoice(invoiceId: string, reason: string, actorId?: string) {
  const inv = db.must<any>("fee_invoices", invoiceId, "Invoice");
  if (Number(inv.paid || 0) > 0) throw new AppError(409, "Void the receipts of this invoice first");
  return db.update("fee_invoices", invoiceId, { status: "void", voidedAt: new Date(), voidedBy: actorId || null, voidReason: reason });
}

/** Applies the active late-fine rule to overdue invoices (idempotent: one fine line, recalculated). */
export function applyFines(asOf: Date) {
  const rule = db.all<any>("fine_rules", (r) => r.isActive !== false)[0] as FineRule | undefined;
  if (!rule) return { updated: 0 };
  let updated = 0;
  for (const inv of db.all<any>("fee_invoices", (i) => ["unpaid", "partial"].includes(i.status) && i.dueDate)) {
    const base = (inv.lines || []).filter((l: InvoiceLine) => !l.fine);
    const baseTotals = totals(base, Number(inv.paid || 0));
    const fine = computeFine(rule, new Date(inv.dueDate), asOf, baseTotals.balance);
    const current = (inv.lines || []).find((l: InvoiceLine) => l.fine)?.amount || 0;
    if (fine === current) continue;
    const lines = fine > 0 ? [...base, { feeHeadId: "fine", name: "Late fine", amount: fine, waived: 0, fine: true }] : base;
    db.update("fee_invoices", inv.id, { lines, ...totals(lines, Number(inv.paid || 0)), status: statusOf(lines, Number(inv.paid || 0)) });
    updated++;
  }
  return { updated };
}
