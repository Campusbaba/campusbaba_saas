import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, id, paginate, tenantKey } from "../http/moduleKit";
import { setupChecklist } from "../application/modules/platformOps";

/** Organization administration: branches, onboarding checklist, support tickets to CampusBaba. */
const router = Router();

crud(router, "/branches", {
  table: "branches",
  entity: "Branch",
  read: P.BRANCHES_MANAGE,
  write: P.BRANCHES_MANAGE,
  search: ["name", "code"],
  schema: z.object({
    name: z.string().min(1).max(120),
    code: z.string().min(1).max(20),
    address: z.string().max(300).optional(),
    phone: z.string().max(20).optional(),
    headStaffId: id.optional(),
    isMain: z.boolean().default(false),
    isActive: z.boolean().default(true),
  }),
  prepare: (d, _req, existing) => {
    if (d.code && db.all<any>("branches", (b) => String(b.code).toUpperCase() === d.code!.toUpperCase() && b.id !== existing?.id).length) throw new AppError(409, `Branch code '${d.code}' already exists`);
    if (d.headStaffId) db.must("staff", d.headStaffId, "Staff");
    if (d.isMain) for (const b of db.all<any>("branches", (b) => b.isMain && b.id !== existing?.id)) db.update("branches", b.id, { isMain: false });
    return d;
  },
  beforeDelete: (row) => {
    if (row.isMain) throw new AppError(409, "The main branch cannot be deleted");
    const used = db.all<any>("students", (s) => s.branchId === row.id).length + db.all<any>("class_sections", (c) => c.branchId === row.id).length;
    if (used) throw new AppError(409, "Branch has classes or students; move them first");
  },
});

router.get("/setup-checklist", authorize(P.SETTINGS_MANAGE), h((req, res) => {
  res.json({ success: true, data: setupChecklist(tenantKey(req)) });
}));

// ---------------------------------------------------------------------------
// Support tickets (tenant → CampusBaba support)
// ---------------------------------------------------------------------------
const TICKET_CATEGORIES = ["billing", "technical", "data_correction", "feature_request", "training", "other"] as const;

router.post("/support/tickets", authorize(P.SUPPORT_TICKETS), h(async (req, res) => {
  const body = parse(z.object({ subject: z.string().min(3).max(200), category: z.enum(TICKET_CATEGORIES), priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"), message: z.string().min(5).max(5000) }), req.body);
  const n = db.all<any>("support_tickets").length + 1;
  const row = db.insert("support_tickets", {
    ticketNo: `T-${String(n).padStart(5, "0")}`,
    subject: body.subject,
    category: body.category,
    priority: body.priority,
    status: "open",
    openedBy: req.user?.id || null,
    openedByEmail: req.user?.email || null,
    messages: [{ from: "tenant", userId: req.user?.id || null, body: body.message, at: new Date() }],
  });
  await audit(req, "support.ticket_opened", "SupportTicket", row.id, { subject: body.subject, category: body.category });
  res.status(201).json({ success: true, data: row });
}));

router.get("/support/tickets", authorize(P.SUPPORT_TICKETS), h((req, res) => {
  let rows = db.all<any>("support_tickets");
  if (req.query.status) rows = rows.filter((t) => t.status === req.query.status);
  rows.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  const p = paginate(rows.map((t) => ({ ...t, messages: undefined, messageCount: (t.messages || []).length })), req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

router.get("/support/tickets/:id", authorize(P.SUPPORT_TICKETS), h((req, res) => {
  const t = db.must<any>("support_tickets", req.params.id, "Ticket");
  res.json({ success: true, data: { ...t, messages: (t.messages || []).filter((m: any) => !m.internal) } });
}));

router.post("/support/tickets/:id/reply", authorize(P.SUPPORT_TICKETS), h(async (req, res) => {
  const { message } = parse(z.object({ message: z.string().min(1).max(5000) }), req.body);
  const t = db.must<any>("support_tickets", req.params.id, "Ticket");
  if (t.status === "closed") throw new AppError(409, "Ticket is closed; open a new one");
  const messages = [...(t.messages || []), { from: "tenant", userId: req.user?.id || null, body: message, at: new Date() }];
  res.json({ success: true, data: db.update("support_tickets", t.id, { messages, status: "open" }) });
}));

router.post("/support/tickets/:id/close", authorize(P.SUPPORT_TICKETS), h(async (req, res) => {
  const t = db.must<any>("support_tickets", req.params.id, "Ticket");
  res.json({ success: true, data: db.update("support_tickets", t.id, { status: "closed", closedAt: new Date(), closedBy: req.user?.id || null }) });
}));

export default router;
