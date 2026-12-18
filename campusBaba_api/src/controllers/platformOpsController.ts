import { Request, Response } from "express";
import { z } from "zod";
import { container } from "../composition/container";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { dunningQueue, sendRenewalReminder, listAllSupportTickets, revenueLedger, setupChecklist, tenantHealth, withTenantTicket } from "../application/modules/platformOps";
import { adjustSmsCredits, InsufficientSmsCreditsError } from "../application/modules/notifications";
import { demoTenants, isDemoTenant, lastDemoReset, resetDemoTenant } from "../seed/demoData";

/** RMS console read models and actions: revenue, health, dunning, onboarding, support, SMS credits. */
const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });
const actor = (req: Request) => String((req as any).superAdmin?.id || "");
async function platformAudit(req: Request, action: string, tenantId: string | null, metadata: Record<string, unknown>) {
  await container.audit.record({ tenantId: tenantId || "platform", actorUserId: actor(req), action, entityType: "Platform", entityId: tenantId || "platform", metadata: { ...metadata, ip: req.ip } });
}

export const getRevenue = async (req: Request, res: Response) => {
  res.json({ success: true, data: revenueLedger(typeof req.query.from === "string" ? req.query.from : undefined) });
};

export const getTenantHealth = async (req: Request, res: Response) => {
  const tenants = container.platformSaas.listAllTenants().filter((t: any) => !["purged"].includes(t.subscriptionStatus));
  const data = (await Promise.all(tenants.map((t) => tenantHealth(t.subdomain)))).filter(Boolean) as any[];
  data.sort((a, b) => a.score - b.score);
  res.json({ success: true, data, summary: { healthy: data.filter((d) => d.band === "healthy").length, watch: data.filter((d) => d.band === "watch").length, atRisk: data.filter((d) => d.band === "at_risk").length } });
};

export const getTenantOnboarding = async (req: Request, res: Response) => {
  const rec = container.platformSaas.getTenant(req.params.id);
  if (!rec) return fail(res, 404, "Tenant not found");
  res.json({ success: true, data: setupChecklist(rec.subdomain) });
};

export const getDunning = async (req: Request, res: Response) => {
  const within = Math.min(60, Math.max(0, Number(req.query.withinDays ?? 7)));
  res.json({ success: true, data: dunningQueue(within) });
};

/** Sends a renewal reminder to the tenant's admins (email when configured) and records it. */
export const sendDunningReminder = async (req: Request, res: Response) => {
  const rec: any = container.platformSaas.getTenant(req.params.id);
  if (!rec) return fail(res, 404, "Tenant not found");
  const out = await sendRenewalReminder(rec.subdomain);
  if (out.error === "not_due") return fail(res, 409, "Tenant is not due for renewal");
  if (out.error === "throttled") return fail(res, 429, "A reminder was already sent in the last 24 hours");
  await platformAudit(req, "platform.dunning_sent", rec.subdomain, { delivered: out.delivered, recipients: out.recipients });
  res.json({ success: true, data: out });
};

export const adjustTenantSmsCredits = async (req: Request, res: Response) => {
  const parsed = z.object({ delta: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0), reason: z.string().min(5).max(200) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "delta (non-zero integer) and reason (5+ chars) are required");
  const rec = container.platformSaas.getTenant(req.params.id);
  if (!rec) return fail(res, 404, "Tenant not found");
  try {
    const balance = adjustSmsCredits(rec.subdomain, parsed.data.delta, `platform:${parsed.data.reason}`, actor(req));
    await platformAudit(req, "platform.sms_credits_adjusted", rec.subdomain, parsed.data);
    res.json({ success: true, data: { balance } });
  } catch (e) {
    if (e instanceof InsufficientSmsCreditsError) return fail(res, 409, e.message);
    throw e;
  }
};

export const listSupportTickets = async (req: Request, res: Response) => {
  res.json({ success: true, data: listAllSupportTickets({ status: typeof req.query.status === "string" ? req.query.status : undefined }) });
};

export const getSupportTicket = async (req: Request, res: Response) => {
  const t = withTenantTicket(req.params.tenant, req.params.ticketId, (tk) => tk);
  if (!t) return fail(res, 404, "Ticket not found");
  res.json({ success: true, data: { ...t, tenant: req.params.tenant } });
};

export const replySupportTicket = async (req: Request, res: Response) => {
  const parsed = z.object({ message: z.string().min(1).max(5000), internal: z.boolean().default(false), status: z.enum(["open", "pending_customer", "resolved", "closed"]).optional() }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "message is required");
  const updated = withTenantTicket(req.params.tenant, req.params.ticketId, (tk) => {
    const messages = [...(tk.messages || []), { from: "support", userId: actor(req), body: parsed.data.message, internal: parsed.data.internal, at: new Date() }];
    return container.rlsStore.updateById("support_tickets", tk.id, { messages, status: parsed.data.status || (parsed.data.internal ? tk.status : "pending_customer"), assignedTo: tk.assignedTo || actor(req) });
  });
  if (!updated) return fail(res, 404, "Ticket not found");
  await platformAudit(req, "platform.support_replied", req.params.tenant, { ticketId: req.params.ticketId, internal: parsed.data.internal });
  res.json({ success: true, data: updated });
};

// ---------------------------------------------------------------------------
// Demo workspaces (DEMO_TENANTS): list and reset to fresh demo data
// ---------------------------------------------------------------------------

export const listDemoWorkspaces = async (_req: Request, res: Response) => {
  const data = demoTenants().map((slug) => {
    const rec = container.platformSaas.getTenant(slug);
    return { slug, name: rec?.name || null, exists: !!rec, lastResetAt: lastDemoReset(slug), autoResetHours: container.config.demo.autoResetHours };
  });
  res.json({ success: true, data });
};

export const resetDemoWorkspace = async (req: Request, res: Response) => {
  const slug = String(req.params.slug || "").toLowerCase();
  if (!isDemoTenant(slug)) return fail(res, 403, `'${slug}' is not listed in DEMO_TENANTS and cannot be reset.`);
  if (!container.platformSaas.getTenant(slug)) return fail(res, 404, "Tenant not found");
  const summary = await resetDemoTenant(slug);
  await platformAudit(req, "platform.demo_reset", slug, { ...summary });
  res.json({ success: true, message: `Demo data for '${slug}' has been reset.`, data: summary });
};
