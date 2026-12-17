import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, id, paginate, tenantKey } from "../http/moduleKit";
import { calculateSmsSegments } from "../domain/sms/BtrcSmsPolicy";
import { AUDIENCE_TYPES, estimate, resolveAudience, sendBulk } from "../application/modules/comms";
import { smsCreditBalance } from "../application/modules/notifications";

/**
 * Communication centre: SMS templates with placeholders, audience sends with a mandatory preview
 * (credits needed vs balance), BTRC promotional window, scheduled messages, credit ledger, logs.
 */
const router = Router();

export const SMS_PLACEHOLDERS = ["student", "guardian", "class", "amount", "institution", "date", "name"];

crud(router, "/templates", {
  table: "sms_templates",
  entity: "SmsTemplate",
  read: P.SMS_SEND,
  write: P.SMS_SEND,
  filters: ["category"],
  schema: z.object({
    name: z.string().min(1).max(100),
    body: z.string().min(1).max(1000),
    category: z.enum(["transactional", "promotional", "attendance", "fees", "exam", "general"]).default("general"),
    isActive: z.boolean().default(true),
  }),
  serialize: (t) => ({ ...t, segments: calculateSmsSegments(t.body || "").segmentCount, encoding: calculateSmsSegments(t.body || "").encoding }),
});

const audienceSchema = z.object({
  type: z.enum(AUDIENCE_TYPES),
  classRoomId: id.optional(),
  batchId: id.optional(),
  phones: z.array(z.string().max(20)).max(5000).optional(),
  minDue: z.coerce.number().min(0).optional(),
});

const sendSchema = z.object({
  audience: audienceSchema,
  templateId: id.optional(),
  message: z.string().min(1).max(1000).optional(),
  isPromotional: z.boolean().default(false),
  dryRun: z.boolean().default(true),
});

function messageOf(body: { templateId?: string; message?: string }) {
  if (body.templateId) {
    const t = db.must<any>("sms_templates", body.templateId, "Template");
    if (t.isActive === false) throw new AppError(409, "Template is inactive");
    return { text: t.body as string, promotional: t.category === "promotional" };
  }
  if (!body.message) throw new AppError(400, "Give a templateId or a message");
  return { text: body.message, promotional: false };
}

router.post("/send", authorize(P.SMS_SEND), h(async (req, res) => {
  const body = parse(sendSchema, req.body);
  const t = tenantKey(req);
  const msg = messageOf(body);
  const recipients = resolveAudience(body.audience);
  if (!recipients.length) throw new AppError(400, "No recipients with a valid mobile number in this audience");
  const preview = estimate(t, msg.text, recipients);
  if (body.dryRun) return res.json({ success: true, dryRun: true, data: preview });
  const result = await sendBulk(t, msg.text, recipients, { category: "bulk", actorId: req.user?.id, isPromotional: body.isPromotional || msg.promotional });
  await audit(req, "sms.bulk_sent", "SmsLog", null, { audience: body.audience.type, ...result, credits: preview.creditsNeeded });
  res.json({ success: true, data: { ...result, creditsUsed: preview.creditsNeeded } });
}));

router.post("/scheduled", authorize(P.SMS_SEND), h(async (req, res) => {
  const body = parse(sendSchema.omit({ dryRun: true }).extend({ sendAt: z.string().datetime({ offset: true }) }), req.body);
  const sendAt = new Date(body.sendAt);
  if (sendAt.getTime() < Date.now() + 60_000) throw new AppError(400, "sendAt must be at least a minute in the future");
  if (sendAt.getTime() > Date.now() + 90 * 86_400_000) throw new AppError(400, "sendAt must be within 90 days");
  const msg = messageOf(body);
  const recipients = resolveAudience(body.audience);
  const row = db.insert("scheduled_messages", {
    audience: body.audience,
    message: msg.text,
    templateId: body.templateId || null,
    isPromotional: body.isPromotional || msg.promotional,
    sendAt,
    status: "scheduled",
    estimatedRecipients: recipients.length,
    createdBy: req.user?.id || null,
  });
  await audit(req, "sms.scheduled", "ScheduledMessage", row.id, { sendAt: body.sendAt, recipients: recipients.length });
  res.status(201).json({ success: true, data: row });
}));

router.get("/scheduled", authorize(P.SMS_SEND), h((req, res) => {
  const rows = db.all<any>("scheduled_messages").sort((a, b) => new Date(b.sendAt).getTime() - new Date(a.sendAt).getTime());
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

router.post("/scheduled/:id/cancel", authorize(P.SMS_SEND), h(async (req, res) => {
  const m = db.must<any>("scheduled_messages", req.params.id, "Scheduled message");
  if (m.status !== "scheduled") throw new AppError(409, `Message is already ${m.status}`);
  const row = db.update("scheduled_messages", m.id, { status: "cancelled", cancelledBy: req.user?.id || null, cancelledAt: new Date() });
  await audit(req, "sms.schedule_cancelled", "ScheduledMessage", m.id);
  res.json({ success: true, data: row });
}));

router.get("/credits", authorize(P.SMS_SEND), h((req, res) => {
  const ledger = db.all<any>("sms_credit_ledger").sort((a, b) => new Date(b.at || b.createdAt).getTime() - new Date(a.at || a.createdAt).getTime());
  const month = new Date().toISOString().slice(0, 7);
  const usedThisMonth = ledger.filter((l) => l.delta < 0 && new Date(l.at || l.createdAt).toISOString().slice(0, 7) === month).reduce((s, l) => s - Number(l.delta), 0);
  res.json({ success: true, data: { balance: smsCreditBalance(tenantKey(req)), usedThisMonth, ledger: ledger.slice(0, 100) } });
}));

router.get("/logs", authorize(P.SMS_SEND), h((req, res) => {
  let rows = db.all<any>("sms_logs");
  if (req.query.status) rows = rows.filter((r) => r.status === req.query.status);
  if (req.query.category) rows = rows.filter((r) => r.category === req.query.category);
  rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

router.get("/placeholders", authorize(P.SMS_SEND), h((_req, res) => res.json({ success: true, data: SMS_PLACEHOLDERS })));

export default router;
