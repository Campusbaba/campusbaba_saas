/**
 * Pure Domain: fee engine (no I/O). Amounts are BDT with 2-decimal precision.
 */
export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export type FeeFrequency = "monthly" | "termly" | "yearly" | "one_time";
export type InvoiceStatus = "unpaid" | "partial" | "paid" | "void" | "waived";

export interface FeeStructureItem {
  feeHeadId: string;
  name: string;
  amount: number;
}

export interface InvoiceLine {
  feeHeadId: string;
  name: string;
  amount: number;
  waived: number;
  fine?: boolean;
}

/** Billing period key: YYYY-MM for monthly, YYYY-T<n> for termly, YYYY for yearly, "once" for one-time. */
export function periodKey(frequency: FeeFrequency, date: Date): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  if (frequency === "monthly") return `${y}-${String(m).padStart(2, "0")}`;
  if (frequency === "termly") return `${y}-T${Math.ceil(m / 4)}`;
  if (frequency === "yearly") return String(y);
  return "once";
}

/** Idempotency key: one invoice per student × structure × period. */
export function invoiceKey(studentId: string, structureId: string, period: string): string {
  return `${studentId}|${structureId}|${period}`;
}

export function dueDateFor(period: string, dueDay: number): Date {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  const day = Math.min(28, Math.max(1, dueDay || 10));
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, day));
  return new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), day));
}

export function totals(lines: InvoiceLine[], paid: number) {
  const gross = round2(lines.reduce((s, l) => s + l.amount, 0));
  const waived = round2(lines.reduce((s, l) => s + (l.waived || 0), 0));
  const net = round2(gross - waived);
  const balance = round2(Math.max(0, net - paid));
  return { gross, waived, net, paid: round2(paid), balance };
}

export function statusOf(lines: InvoiceLine[], paid: number, voided = false): InvoiceStatus {
  if (voided) return "void";
  const t = totals(lines, paid);
  if (t.net <= 0) return "waived";
  if (t.balance <= 0) return "paid";
  return paid > 0 ? "partial" : "unpaid";
}

/** Applies a waiver (flat or percent) to one fee head or the whole invoice, never below zero. */
export function applyWaiver(
  lines: InvoiceLine[],
  waiver: { kind: "flat" | "percent"; value: number; feeHeadId?: string }
): InvoiceLine[] {
  const targets = lines.filter((l) => !waiver.feeHeadId || l.feeHeadId === waiver.feeHeadId);
  if (!targets.length) throw new Error("The waiver does not match any fee on this invoice");
  if (waiver.value <= 0) throw new Error("Waiver must be positive");
  if (waiver.kind === "percent" && waiver.value > 100) throw new Error("Percent waiver cannot exceed 100");
  let flatLeft = waiver.value;
  return lines.map((l) => {
    if (!targets.includes(l)) return l;
    const room = round2(l.amount - (l.waived || 0));
    const add = waiver.kind === "percent" ? round2((l.amount * waiver.value) / 100) : Math.min(room, flatLeft);
    if (waiver.kind === "flat") flatLeft = round2(flatLeft - add);
    return { ...l, waived: round2(Math.min(l.amount, (l.waived || 0) + Math.min(room, add))) };
  });
}

export interface FineRule {
  graceDays: number;
  kind: "flat" | "per_day" | "percent";
  amount: number;
  maxAmount?: number | null;
}

/** Late fine as of a date (0 within the grace period). */
export function computeFine(rule: FineRule, dueDate: Date, asOf: Date, balance: number): number {
  if (balance <= 0) return 0;
  const lateDays = Math.floor((asOf.getTime() - dueDate.getTime()) / 86_400_000) - (rule.graceDays || 0);
  if (lateDays <= 0) return 0;
  let fine = rule.kind === "flat" ? rule.amount : rule.kind === "per_day" ? rule.amount * lateDays : (balance * rule.amount) / 100;
  if (rule.maxAmount != null && rule.maxAmount >= 0) fine = Math.min(fine, rule.maxAmount);
  return round2(fine);
}

export type AgingBucket = "current" | "1-30" | "31-60" | "61-90" | "90+";

export function agingBucket(dueDate: Date, asOf: Date): AgingBucket {
  const days = Math.floor((asOf.getTime() - dueDate.getTime()) / 86_400_000);
  if (days <= 0) return "current";
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}
