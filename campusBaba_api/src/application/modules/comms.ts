import { db } from "./store";
import { AppError } from "../../middlewares/errorHandler";
import { RlsTenantStore } from "../../infrastructure/persistence/postgres/rlsTransaction";
import { container } from "../../composition/container";
import { calculateSmsSegments, isWithinBtrcPromotionalWindow, normalizeBdMsisdn } from "../../domain/sms/BtrcSmsPolicy";
import { InsufficientSmsCreditsError, sendTenantSms, smsCreditBalance, studentName } from "./notifications";
import { enrollmentBatchId, enrollmentStudentId, isActiveEnrollment } from "../../domain/batches/fields";

/** Audience resolution, template rendering and bulk/scheduled SMS for a tenant. */

export const AUDIENCE_TYPES = ["all_guardians", "class", "batch", "staff", "teachers", "students_with_dues", "custom"] as const;
export type AudienceType = (typeof AUDIENCE_TYPES)[number];
export interface Audience {
  type: AudienceType;
  classRoomId?: string;
  batchId?: string;
  phones?: string[];
  minDue?: number;
}
export interface Recipient {
  phone: string;
  vars: Record<string, string>;
}

const guardianName = (g: any) => [g?.firstName, g?.lastName].filter(Boolean).join(" ");

function guardianRecipientsFor(students: any[], extra: (s: any) => Record<string, string> = () => ({})): Recipient[] {
  const out: Recipient[] = [];
  for (const s of students) {
    const g = s.parentId ? db.get<any>("guardians", s.parentId) : null;
    const phone = normalizeBdMsisdn(g?.phone || s.guardianPhone);
    if (!phone) continue;
    const cls = s.classRoomId ? db.get<any>("class_sections", s.classRoomId) : null;
    out.push({ phone, vars: { student: studentName(s), guardian: guardianName(g) || "Guardian", class: cls?.name || "", ...extra(s) } });
  }
  return out;
}

/** Resolves an audience to unique phone numbers with per-recipient template variables. */
export function resolveAudience(a: Audience): Recipient[] {
  const active = (s: any) => (s.status || "active") === "active";
  let list: Recipient[] = [];
  switch (a.type) {
    case "all_guardians":
      list = guardianRecipientsFor(db.all<any>("students", active));
      break;
    case "class":
      if (!a.classRoomId) throw new AppError(400, "classRoomId is required for a class audience");
      db.must("class_sections", a.classRoomId, "Class");
      list = guardianRecipientsFor(db.all<any>("students", (s) => active(s) && String(s.classRoomId) === a.classRoomId));
      break;
    case "batch": {
      if (!a.batchId) throw new AppError(400, "batchId is required for a batch audience");
      db.must("coaching_batches", a.batchId, "Batch");
      const ids = new Set(db.all<any>("batch_enrollments", (e) => enrollmentBatchId(e) === a.batchId && isActiveEnrollment(e)).map(enrollmentStudentId));
      list = guardianRecipientsFor(db.all<any>("students", (s) => active(s) && ids.has(String(s.id))));
      break;
    }
    case "staff":
    case "teachers":
      list = db
        .all<any>("staff", (s) => (s.status || "active") === "active" && (a.type === "staff" || s.staffKind === "teacher"))
        .map((s) => ({ phone: normalizeBdMsisdn(s.phone) || "", vars: { name: [s.firstName, s.lastName].filter(Boolean).join(" ") } }))
        .filter((r) => r.phone);
      break;
    case "students_with_dues": {
      const due = new Map<string, number>();
      for (const i of db.all<any>("fee_invoices", (i) => ["unpaid", "partial"].includes(i.status))) due.set(String(i.studentId), (due.get(String(i.studentId)) || 0) + Number(i.balance || 0));
      const min = Number(a.minDue ?? 1);
      list = guardianRecipientsFor(
        db.all<any>("students", (s) => active(s) && (due.get(String(s.id)) || 0) >= min),
        (s) => ({ amount: String(Math.round((due.get(String(s.id)) || 0) * 100) / 100) })
      );
      break;
    }
    case "custom":
      list = (a.phones || []).map((p) => ({ phone: normalizeBdMsisdn(p) || "", vars: {} })).filter((r) => r.phone);
      if (list.length > 5000) throw new AppError(400, "At most 5000 custom numbers per send");
      break;
  }
  const seen = new Set<string>();
  return list.filter((r) => (seen.has(r.phone) ? false : (seen.add(r.phone), true)));
}

export function renderSms(template: string, vars: Record<string, string>, base: Record<string, string>): string {
  return String(template).replace(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g, (_m, k) => vars[k] ?? base[k] ?? "");
}

export function baseVars(tenantId: string): Record<string, string> {
  const org: any = container.platformSaas.getTenant(tenantId) || {};
  return { institution: org.name || "", date: new Date().toISOString().slice(0, 10) };
}

export function estimate(tenantId: string, message: string, recipients: Recipient[]) {
  const base = baseVars(tenantId);
  const segments = recipients.reduce((s, r) => s + calculateSmsSegments(renderSms(message, r.vars, base)).segmentCount, 0);
  return {
    recipients: recipients.length,
    creditsNeeded: segments,
    balance: smsCreditBalance(tenantId),
    sample: recipients[0] ? renderSms(message, recipients[0].vars, base) : renderSms(message, {}, base),
    encoding: calculateSmsSegments(renderSms(message, recipients[0]?.vars || {}, base)).encoding,
  };
}

/** Sends to every recipient; stops (without partial debits) if credits run out mid-way. */
export async function sendBulk(tenantId: string, message: string, recipients: Recipient[], opts: { category: string; actorId?: string; isPromotional?: boolean }) {
  if (opts.isPromotional && !isWithinBtrcPromotionalWindow()) {
    throw new AppError(409, "BTRC rules allow promotional SMS only between 09:00 and 21:00 (Dhaka). Schedule it instead.");
  }
  const est = estimate(tenantId, message, recipients);
  if (est.creditsNeeded > est.balance) {
    throw new AppError(409, `Not enough SMS credits: needs ${est.creditsNeeded}, balance ${est.balance}. Buy credits first.`);
  }
  const base = baseVars(tenantId);
  let sent = 0;
  let failed = 0;
  let stoppedForCredits = false;
  for (const r of recipients) {
    try {
      const out = await sendTenantSms(tenantId, { to: r.phone, message: renderSms(message, r.vars, base), category: opts.category, actorId: opts.actorId, isPromotional: opts.isPromotional });
      out.sent ? sent++ : failed++;
    } catch (e) {
      if (e instanceof InsufficientSmsCreditsError) {
        stoppedForCredits = true;
        break;
      }
      throw e;
    }
  }
  return { sent, failed, stoppedForCredits, recipients: recipients.length };
}

/** Sends due scheduled messages for one tenant (called by the scheduler). */
export async function processScheduledMessages(tenantId: string, now = new Date()) {
  const due = RlsTenantStore.runWithTenantContext({ tenantId }, () =>
    container.rlsStore.findMany<any>("scheduled_messages", (m) => m.status === "scheduled" && new Date(m.sendAt) <= now)
  );
  let processed = 0;
  for (const m of due) {
    await RlsTenantStore.runWithTenantContext({ tenantId }, async () => {
      container.rlsStore.updateById("scheduled_messages", m.id, { status: "sending", startedAt: new Date() });
      try {
        const recipients = resolveAudience(m.audience);
        const result = await sendBulk(tenantId, m.message, recipients, { category: m.category || "scheduled", actorId: m.createdBy, isPromotional: !!m.isPromotional });
        container.rlsStore.updateById("scheduled_messages", m.id, { status: "sent", result, finishedAt: new Date() });
      } catch (e: any) {
        container.rlsStore.updateById("scheduled_messages", m.id, { status: "failed", error: String(e?.message || e).slice(0, 300), finishedAt: new Date() });
      }
    });
    processed++;
  }
  return { processed };
}
