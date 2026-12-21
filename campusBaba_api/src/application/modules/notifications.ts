import { container } from "../../composition/container";
import { RlsTenantStore } from "../../infrastructure/persistence/postgres/rlsTransaction";
import { calculateSmsSegments, normalizeBdMsisdn } from "../../domain/sms/BtrcSmsPolicy";

/**
 * Tenant notification service: SMS with credit check BEFORE sending, credit ledger,
 * delivery log, and guardian lookups for automated alerts.
 */

export class InsufficientSmsCreditsError extends Error {}

function tenantRecord(tenantId: string) {
  return container.platformSaas.getTenant(tenantId) as any;
}

export function smsCreditBalance(tenantId: string): number {
  return Number(tenantRecord(tenantId)?.smsCredits ?? 0);
}

/** Adds (positive) or removes (negative) SMS credits and records a ledger entry. */
export function adjustSmsCredits(tenantId: string, delta: number, reason: string, actorId?: string): number {
  const rec = tenantRecord(tenantId);
  if (!rec) throw new Error("Tenant not found");
  const next = Number(rec.smsCredits ?? 0) + delta;
  if (next < 0) throw new InsufficientSmsCreditsError(`Insufficient SMS credits (balance ${rec.smsCredits ?? 0})`);
  rec.smsCredits = next;
  RlsTenantStore.runWithTenantContext({ tenantId }, () =>
    container.rlsStore.insert("sms_credit_ledger", { delta, balanceAfter: next, reason, actorId: actorId || null, at: new Date() })
  );
  return next;
}

export interface SendSmsResult {
  sent: boolean;
  to: string;
  segments: number;
  error?: string;
}

/** Sends one SMS for a tenant. Never throws for per-recipient gateway errors (they are logged). */
export async function sendTenantSms(
  tenantId: string,
  input: { to: string; message: string; category: string; studentId?: string; actorId?: string; isPromotional?: boolean }
): Promise<SendSmsResult> {
  const msisdn = normalizeBdMsisdn(input.to);
  const segments = calculateSmsSegments(input.message).segmentCount;
  if (!msisdn) return { sent: false, to: input.to, segments, error: "invalid number" };
  if (smsCreditBalance(tenantId) < segments) {
    throw new InsufficientSmsCreditsError(
      `Insufficient SMS credits: needs ${segments}, balance ${smsCreditBalance(tenantId)}`
    );
  }
  const adapter = container.providerResolver.resolveSms(tenantId);
  const senderId = container.governance.getPlatformPolicy().defaultSmsSenderId || undefined;
  try {
    const res = await adapter.send(msisdn, input.message, { tenantId, senderId, isPromotional: input.isPromotional });
    adjustSmsCredits(tenantId, -res.segmentCount, `sms:${input.category}`, input.actorId);
    RlsTenantStore.runWithTenantContext({ tenantId }, () =>
      container.rlsStore.insert("sms_logs", {
        recipient_phone: msisdn,
        message_body: input.message,
        encoding: res.encoding,
        character_count: res.characterCount,
        segment_count: res.segmentCount,
        gateway: res.gateway,
        gateway_message_id: res.gatewayMessageId,
        status: res.status,
        category: input.category,
        studentId: input.studentId || null,
      })
    );
    return { sent: true, to: msisdn, segments: res.segmentCount };
  } catch (err: any) {
    RlsTenantStore.runWithTenantContext({ tenantId }, () =>
      container.rlsStore.insert("sms_logs", {
        recipient_phone: msisdn,
        message_body: input.message,
        segment_count: segments,
        gateway: adapter.driverName,
        status: "failed",
        error: String(err?.message || err).slice(0, 300),
        category: input.category,
        studentId: input.studentId || null,
      })
    );
    return { sent: false, to: msisdn, segments, error: err?.message };
  }
}

/** Guardian phone numbers for a student (direct parent, linked guardians, guardianPhone field). */
export function guardianPhonesForStudent(tenantId: string, studentId: string): string[] {
  return RlsTenantStore.runWithTenantContext({ tenantId }, () => {
    const s = container.rlsStore.findById<any>("students", studentId);
    if (!s) return [];
    const phones = new Set<string>();
    const add = (p: any) => {
      const n = normalizeBdMsisdn(p);
      if (n) phones.add(n);
    };
    add(s.guardianPhone);
    add(s.fatherPhone);
    add(s.motherPhone);
    if (s.parentId) add(container.rlsStore.findById<any>("guardians", String(s.parentId))?.phone);
    for (const link of container.rlsStore.findMany<any>("student_guardians", (l) => String(l.studentId) === studentId)) {
      add(container.rlsStore.findById<any>("guardians", String(link.guardianId))?.phone);
    }
    if (phones.size === 0) add(s.phone);
    return Array.from(phones);
  });
}

export function studentName(s: any): string {
  return [s?.firstName, s?.lastName].filter(Boolean).join(" ") || s?.name || "Student";
}

function institutionName(tenantId: string): string {
  return tenantRecord(tenantId)?.name || "CampusBaba";
}

function isAutoSmsEnabled(tenantId: string, kind: "results" | "absence" | "dues" | "receipts"): boolean {
  const cfg: any = container.governance.getTenantGovernance(tenantId);
  if (!cfg.featureFlags?.sms) return false;
  const auto = cfg.notificationSettings || {};
  return auto[kind] !== false;
}

/** SMS every guardian of students who have marks in a newly published exam. */
export async function notifyExamResultsPublished(tenantId: string, examId: string): Promise<number> {
  if (!isAutoSmsEnabled(tenantId, "results")) return 0;
  const { exam, marks } = RlsTenantStore.runWithTenantContext({ tenantId }, () => ({
    exam: container.rlsStore.findById<any>("exams", examId),
    marks: container.rlsStore.findMany<any>("exam_marks", (m) => String(m.examId) === examId),
  }));
  if (!exam) return 0;
  let sent = 0;
  for (const m of marks) {
    const s = RlsTenantStore.runWithTenantContext({ tenantId }, () => container.rlsStore.findById<any>("students", String(m.studentId)));
    if (!s) continue;
    const text = `${studentName(s)}: ${exam.name} result published. Marks ${m.marksObtained ?? "-"}/${exam.totalMarks ?? "-"}${m.grade ? `, Grade ${m.grade}` : ""}. - ${institutionName(tenantId)}`;
    for (const phone of guardianPhonesForStudent(tenantId, String(s.id))) {
      try {
        const r = await sendTenantSms(tenantId, { to: phone, message: text, category: "results", studentId: String(s.id) });
        if (r.sent) sent++;
      } catch (e) {
        if (e instanceof InsufficientSmsCreditsError) return sent;
        throw e;
      }
    }
  }
  return sent;
}

/**
 * SMS guardians of students marked absent on `date` (YYYY-MM-DD). Idempotent per student/date:
 * a student is only alerted once per day even if the job runs repeatedly.
 */
export async function notifyAbsentees(tenantId: string, date: string): Promise<number> {
  if (!isAutoSmsEnabled(tenantId, "absence")) return 0;
  const absent = RlsTenantStore.runWithTenantContext({ tenantId }, () =>
    container.rlsStore.findMany<any>("attendance_records", (a) => {
      const d = a.date ? new Date(a.date).toISOString().slice(0, 10) : "";
      return d === date && String(a.status).toLowerCase() === "absent" && !a.guardianNotifiedAt;
    })
  );
  let sent = 0;
  for (const rec of absent) {
    const s = RlsTenantStore.runWithTenantContext({ tenantId }, () => container.rlsStore.findById<any>("students", String(rec.studentId)));
    if (!s) continue;
    const text = `${studentName(s)} was absent today (${date}). Please contact the class teacher if this is unexpected. - ${institutionName(tenantId)}`;
    let ok = false;
    for (const phone of guardianPhonesForStudent(tenantId, String(s.id))) {
      try {
        const r = await sendTenantSms(tenantId, { to: phone, message: text, category: "absence", studentId: String(s.id) });
        ok = ok || r.sent;
        if (r.sent) sent++;
      } catch (e) {
        if (e instanceof InsufficientSmsCreditsError) return sent;
        throw e;
      }
    }
    RlsTenantStore.runWithTenantContext({ tenantId }, () =>
      container.rlsStore.updateById("attendance_records", String(rec.id), { guardianNotifiedAt: new Date(), guardianNotified: ok })
    );
  }
  return sent;
}
