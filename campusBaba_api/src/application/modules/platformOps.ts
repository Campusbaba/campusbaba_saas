import { container } from "../../composition/container";
import { RlsTenantStore } from "../../infrastructure/persistence/postgres/rlsTransaction";
import { smsCreditBalance } from "./notifications";

/**
 * Cross-tenant read models for the RMS console: onboarding checklist, tenant health score,
 * SaaS revenue ledger, dunning queue and the support inbox. Each tenant is read inside its own
 * RLS context (never a cross-tenant query).
 */

const DAY = 86_400_000;
const inTenant = <R>(tenantId: string, fn: () => R): R => RlsTenantStore.runWithTenantContext({ tenantId }, fn);
const count = (table: any, pred?: (r: any) => boolean) => container.rlsStore.findMany<any>(table, pred).length;

export interface ChecklistStep {
  key: string;
  label: string;
  done: boolean;
  link: string;
}

/** Onboarding checklist for one tenant (also drives the RMS onboarding %). */
export function setupChecklist(tenantId: string): { percent: number; steps: ChecklistStep[] } {
  const gov: any = container.governance.getTenantGovernance(tenantId);
  const profile: any = (container.platformSaas.getTenant(tenantId) as any)?.profile || {};
  const steps = inTenant(tenantId, () => {
    const s: ChecklistStep[] = [
      { key: "profile", label: "Institution profile and logo", done: !!(gov?.institutionSettings?.address || gov?.institutionSettings?.logoUrl || profile.address || profile.eiin), link: "/settings" },
      { key: "academic_year", label: "Current academic year", done: count("academic_years", (y) => !!y.isCurrent) > 0, link: "/academics/years" },
      { key: "classes", label: "Classes or batches", done: count("class_sections") + count("coaching_batches") > 0, link: "/classrooms" },
      { key: "subjects", label: "Subjects", done: count("subjects") > 0, link: "/academics/subjects" },
      { key: "staff", label: "Teachers and staff", done: count("staff") > 0, link: "/teachers" },
      { key: "students", label: "Students (add or import)", done: count("students") > 0, link: "/students/import" },
      { key: "fees", label: "Fee structure", done: count("fee_structures") > 0, link: "/fees/structures" },
      { key: "sms", label: "SMS credits", done: smsCreditBalance(tenantId) > 0, link: "/comms/credits" },
      { key: "payments", label: "Online payment gateway (bKash / Nagad / SSLCommerz)", done: count("provider_credentials", (c) => ["bkash", "nagad", "sslcommerz"].includes(String(c.provider || c.provider_type || "").toLowerCase())) > 0, link: "/settings/integrations" },
    ];
    return s;
  });
  return { percent: Math.round((steps.filter((x) => x.done).length / steps.length) * 100), steps };
}

/** 0–100 health score with the reasons behind it (higher is healthier). */
export async function tenantHealth(tenantId: string) {
  const rec: any = container.platformSaas.getTenant(tenantId);
  if (!rec) return null;
  const now = Date.now();
  const recent = await container.audit.query({ tenantId, limit: 200 });
  const lastActivity = recent.reduce<number>((m, e: any) => Math.max(m, new Date(e.timestamp || e.createdAt || e.at || 0).getTime()), 0);
  const onboarding = setupChecklist(tenantId).percent;
  const usage = inTenant(tenantId, () => ({
    students: count("students", (s) => (s.status || "active") === "active"),
    attendance7d: count("attendance_records", (a) => new Date(a.date || a.createdAt).getTime() > now - 7 * DAY),
    receipts30d: count("receipts", (r) => !r.voidedAt && new Date(r.receivedAt).getTime() > now - 30 * DAY),
    openTickets: count("support_tickets", (t) => t.status !== "closed"),
  }));
  const reasons: string[] = [];
  let score = 100;
  const daysIdle = lastActivity ? Math.floor((now - lastActivity) / DAY) : null;
  if (daysIdle === null || daysIdle > 14) (score -= 30), reasons.push(daysIdle === null ? "No recorded activity" : `Inactive for ${daysIdle} days`);
  else if (daysIdle > 3) (score -= 10), reasons.push(`Last activity ${daysIdle} days ago`);
  if (onboarding < 50) (score -= 20), reasons.push(`Onboarding ${onboarding}% complete`);
  if (rec.subscriptionStatus === "past_due") (score -= 25), reasons.push("Subscription past due");
  if (rec.subscriptionStatus === "trialing" && rec.trialEndsAt && new Date(rec.trialEndsAt).getTime() - now < 3 * DAY) (score -= 10), reasons.push("Trial ends within 3 days");
  if (usage.students === 0) (score -= 10), reasons.push("No active students");
  if (usage.attendance7d === 0 && usage.students > 0) (score -= 10), reasons.push("No attendance in the last 7 days");
  if (usage.openTickets > 2) (score -= 5), reasons.push(`${usage.openTickets} open support tickets`);
  score = Math.max(0, Math.min(100, score));
  return {
    tenant: rec.subdomain,
    name: rec.name,
    status: rec.subscriptionStatus,
    plan: rec.billingPlan,
    score,
    band: score >= 75 ? "healthy" : score >= 50 ? "watch" : "at_risk",
    reasons,
    onboarding,
    lastActivityAt: lastActivity ? new Date(lastActivity).toISOString() : null,
    usage: { ...usage, smsCredits: smsCreditBalance(tenantId) },
  };
}

/** SaaS revenue: collected (approved payments), pending verification, MRR and a 3-month projection. */
export function revenueLedger(fromIso?: string) {
  const from = fromIso ? new Date(`${fromIso}T00:00:00Z`).getTime() : Date.now() - 365 * DAY;
  const subs = container.billing.listSubmissions({}).filter((s) => new Date(s.createdAt).getTime() >= from);
  const monthKey = (d: Date) => new Date(d).toISOString().slice(0, 7);
  const byMonth = new Map<string, { collected: number; pending: number; rejected: number }>();
  for (const s of subs) {
    const k = monthKey(s.reviewedAt || s.createdAt);
    const m = byMonth.get(k) || { collected: 0, pending: 0, rejected: 0 };
    if (s.status === "approved") m.collected += s.amountBdt;
    else if (s.status === "pending") m.pending += s.amountBdt;
    else m.rejected += s.amountBdt;
    byMonth.set(k, m);
  }
  const tenants = container.platformSaas.listAllTenants();
  const paying = tenants.filter((t: any) => t.subscriptionStatus === "active");
  const mrr = paying.reduce((sum, t: any) => {
    try {
      return sum + container.billing.quote(t, t.billingPlan, 1);
    } catch {
      return sum;
    }
  }, 0);
  const outstanding = tenants
    .filter((t: any) => t.subscriptionStatus === "past_due")
    .reduce((sum, t: any) => {
      try {
        return sum + container.billing.quote(t, t.billingPlan, 1);
      } catch {
        return sum;
      }
    }, 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    collected: r2(subs.filter((s) => s.status === "approved").reduce((a, s) => a + s.amountBdt, 0)),
    pendingVerification: r2(subs.filter((s) => s.status === "pending").reduce((a, s) => a + s.amountBdt, 0)),
    outstanding: r2(outstanding),
    mrr: r2(mrr),
    arr: r2(mrr * 12),
    projectedNext3Months: r2(mrr * 3),
    tenants: {
      total: tenants.length,
      active: paying.length,
      trialing: tenants.filter((t: any) => t.subscriptionStatus === "trialing").length,
      pastDue: tenants.filter((t: any) => t.subscriptionStatus === "past_due").length,
      suspended: tenants.filter((t: any) => t.subscriptionStatus === "suspended").length,
    },
    byMonth: Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, collected: r2(v.collected), pending: r2(v.pending), rejected: r2(v.rejected) })),
  };
}

/** Tenants whose trial/subscription has lapsed or will within `withinDays`. */
export function dunningQueue(withinDays = 7) {
  const now = Date.now();
  return container.platformSaas
    .listAllTenants()
    .map((t: any) => {
      container.billing.evaluate(t);
      const endsAt = t.subscriptionStatus === "trialing" ? t.trialEndsAt : t.currentPeriodEnd;
      const days = endsAt ? Math.ceil((new Date(endsAt).getTime() - now) / DAY) : null;
      let amountDue = 0;
      try {
        amountDue = container.billing.quote(t, t.billingPlan, 1);
      } catch {
        /* plan missing */
      }
      return { tenant: t.subdomain, name: t.name, status: t.subscriptionStatus, plan: t.billingPlan, endsAt: endsAt || null, daysLeft: days, amountDue, lastDunningAt: t.lastDunningAt || null, dunningCount: t.dunningCount || 0 };
    })
    .filter((r) => r.status === "past_due" || (["trialing", "active"].includes(r.status) && r.daysLeft !== null && r.daysLeft <= withinDays))
    .sort((a, b) => (a.daysLeft ?? -999) - (b.daysLeft ?? -999));
}

export function listAllSupportTickets(filter: { status?: string } = {}) {
  const out: any[] = [];
  for (const t of container.platformSaas.listAllTenants()) {
    if (["purged"].includes((t as any).subscriptionStatus)) continue;
    inTenant(t.subdomain, () => {
      for (const tk of container.rlsStore.findMany<any>("support_tickets", (x) => !filter.status || x.status === filter.status)) {
        out.push({ ...tk, tenant: t.subdomain, tenantName: t.name, messages: undefined, messageCount: (tk.messages || []).length });
      }
    });
  }
  return out.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
}

export function withTenantTicket<R>(tenant: string, ticketId: string, fn: (ticket: any) => R): R | null {
  if (!container.platformSaas.getTenant(tenant)) return null;
  return inTenant(tenant, () => {
    const tk = container.rlsStore.findById<any>("support_tickets", ticketId);
    return tk ? fn(tk) : null;
  });
}

/** Emails a renewal reminder to the tenant's superadmin/admin logins; at most once per 24h. */
export async function sendRenewalReminder(tenant: string): Promise<{ delivered: boolean; recipients: number; count: number; error?: "not_due" | "throttled" }> {
  const rec: any = container.platformSaas.getTenant(tenant);
  const row = rec ? dunningQueue(60).find((r) => r.tenant === rec.subdomain) : undefined;
  if (!rec || !row) return { delivered: false, recipients: 0, count: 0, error: "not_due" };
  if (rec.lastDunningAt && Date.now() - new Date(rec.lastDunningAt).getTime() < DAY) return { delivered: false, recipients: 0, count: rec.dunningCount || 0, error: "throttled" };
  const to = inTenant(rec.subdomain, () =>
    container.rlsStore
      .findMany<any>("tenant_memberships", (u) => ["superadmin", "admin"].includes(u.role) && u.isActive !== false && typeof u.email === "string")
      .map((u) => u.email as string)
      .slice(0, 5)
  );
  let delivered = false;
  if (to.length) {
    try {
      const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      await container.email.sendEmail({
        to,
        subject: `CampusBaba subscription ${row.status === "past_due" ? "has expired" : "renews soon"}`,
        html: `<p>Dear ${esc(rec.name)} team,</p><p>Your CampusBaba ${row.status === "trialing" ? "trial" : "subscription"} ${row.status === "past_due" ? "has ended" : `ends in ${row.daysLeft} day(s)`}. Amount due for one month: BDT ${row.amountDue}.</p><p>Renew from Settings → Billing to avoid interruption.</p>`,
      });
      delivered = true;
    } catch {
      delivered = false;
    }
  }
  rec.lastDunningAt = new Date();
  rec.dunningCount = Number(rec.dunningCount || 0) + 1;
  return { delivered, recipients: to.length, count: rec.dunningCount };
}
