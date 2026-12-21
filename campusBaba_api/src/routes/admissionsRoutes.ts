import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, isoDate, money, id, paginate, tenantKey } from "../http/moduleKit";
import { admitStudent } from "../application/modules/students";
import { createAdHocInvoice } from "../application/modules/fees";
import { normalizeBdMsisdn } from "../domain/sms/BtrcSmsPolicy";

/**
 * Admissions CRM: enquiries (leads) → follow-ups → visit/test → convert into guardian + student
 * (+ batch enrollment + admission invoice). Public web enquiries arrive through
 * POST /public/admissions/:slug and land here as `website` leads with an application attached.
 */
const router = Router();

export const LEAD_STAGES = ["new", "contacted", "visited", "test_scheduled", "admitted", "lost"] as const;
export const LEAD_SOURCES = ["walk_in", "phone", "facebook", "website", "referral", "sms_campaign", "other"] as const;
const OPEN = (l: any) => !["admitted", "lost"].includes(l.stage);

const leadSchema = z.object({
  studentName: z.string().min(1).max(150),
  guardianName: z.string().max(150).optional(),
  phone: z.string().min(6).max(20),
  email: z.string().email().optional(),
  source: z.enum(LEAD_SOURCES).default("walk_in"),
  classLevelId: id.optional(),
  classRoomId: id.optional(),
  batchId: id.optional(),
  courseId: id.optional(),
  assignedTo: id.optional(),
  followUpAt: isoDate.optional(),
  notes: z.string().max(2000).optional(),
});

crud(router, "/leads", {
  table: "leads",
  entity: "Lead",
  read: P.ADMISSIONS_READ,
  write: P.ADMISSIONS_MANAGE,
  schema: leadSchema,
  filters: ["stage", "source", "assignedTo", "batchId", "classLevelId"],
  search: ["studentName", "guardianName", "phone"],
  prepare: (d, req, existing) => {
    const out: any = { ...d };
    if (d.phone) {
      const msisdn = normalizeBdMsisdn(d.phone);
      if (!msisdn) throw new AppError(400, "phone must be a valid Bangladeshi mobile number");
      const dup = db.all<any>("leads", (l) => l.msisdn === msisdn && OPEN(l) && l.id !== existing?.id)[0];
      if (dup) throw new AppError(409, `An open enquiry already exists for this number (${dup.studentName}, stage '${dup.stage}')`);
      out.msisdn = msisdn;
    }
    if (!existing) {
      out.stage = "new";
      out.createdBy = req.user?.id || null;
    }
    if (d.followUpAt) out.followUpAt = new Date(`${d.followUpAt}T00:00:00Z`);
    return out;
  },
});

router.post("/leads/:id/activities", authorize(P.ADMISSIONS_MANAGE), h(async (req, res) => {
  const body = parse(z.object({ type: z.enum(["call", "sms", "visit", "test", "note"]), note: z.string().min(1).max(2000), followUpAt: isoDate.optional(), outcome: z.string().max(200).optional() }), req.body);
  const lead = db.must<any>("leads", req.params.id, "Lead");
  const act = db.insert("lead_activities", { leadId: lead.id, ...body, followUpAt: body.followUpAt ? new Date(`${body.followUpAt}T00:00:00Z`) : null, byUserId: req.user?.id || null, at: new Date() });
  const patch: any = { lastActivityAt: new Date() };
  if (body.followUpAt) patch.followUpAt = act.followUpAt;
  if (lead.stage === "new" && ["call", "sms"].includes(body.type)) patch.stage = "contacted";
  if (body.type === "visit" && ["new", "contacted"].includes(lead.stage)) patch.stage = "visited";
  db.update("leads", lead.id, patch);
  res.status(201).json({ success: true, data: act });
}));

router.get("/leads/:id/activities", authorize(P.ADMISSIONS_READ), h((req, res) => {
  db.must("leads", req.params.id, "Lead");
  const rows = db.all<any>("lead_activities", (a) => a.leadId === req.params.id).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  res.json({ success: true, data: rows });
}));

router.post("/leads/:id/stage", authorize(P.ADMISSIONS_MANAGE), h(async (req, res) => {
  const body = parse(z.object({ stage: z.enum(LEAD_STAGES).refine((s) => s !== "admitted", "Use /convert to admit a lead"), lostReason: z.string().max(300).optional() }), req.body);
  const lead = db.must<any>("leads", req.params.id, "Lead");
  if (lead.stage === "admitted") throw new AppError(409, "This lead was already admitted");
  if (body.stage === "lost" && !body.lostReason) throw new AppError(400, "lostReason is required when marking a lead lost");
  const updated = db.update("leads", lead.id, { stage: body.stage, lostReason: body.lostReason || null, stageChangedAt: new Date() });
  db.insert("lead_activities", { leadId: lead.id, type: "note", note: `Stage ${lead.stage} → ${body.stage}${body.lostReason ? ` (${body.lostReason})` : ""}`, byUserId: req.user?.id || null, at: new Date() });
  await audit(req, "lead.stage_changed", "Lead", lead.id, { from: lead.stage, to: body.stage });
  res.json({ success: true, data: updated });
}));

const convertSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().max(100).optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  dateOfBirth: isoDate.optional(),
  classRoomId: id.optional(),
  batchId: id.optional(),
  academicYearId: id.optional(),
  rollNumber: z.string().max(20).optional(),
  guardian: z.object({ firstName: z.string().min(1).max(100), lastName: z.string().max(100).optional(), phone: z.string().min(6).max(20), relation: z.string().max(30).optional(), email: z.string().email().optional() }),
  admissionFee: z.object({ feeHeadId: id, amount: money, dueDate: isoDate }).optional(),
});

router.post("/leads/:id/convert", authorize(P.ADMISSIONS_MANAGE), h(async (req, res) => {
  const body = parse(convertSchema, req.body);
  const lead = db.must<any>("leads", req.params.id, "Lead");
  if (lead.stage === "admitted") throw new AppError(409, `Already admitted as student ${lead.convertedStudentId}`);
  if (lead.stage === "lost") throw new AppError(409, "Re-open the lead before admitting");
  if (!body.classRoomId && !body.batchId) throw new AppError(400, "Choose a classRoomId or a batchId to admit into");
  if (body.admissionFee) db.must("fee_heads", body.admissionFee.feeHeadId, "Fee head");

  const admitted = await admitStudent(tenantKey(req), { ...body, extra: { admittedFromLeadId: lead.id, source: lead.source } });
  let invoice: any = null;
  if (body.admissionFee && body.admissionFee.amount > 0) {
    invoice = await createAdHocInvoice({ studentId: admitted.student.id, lines: [{ feeHeadId: body.admissionFee.feeHeadId, amount: body.admissionFee.amount }], dueDate: body.admissionFee.dueDate, note: "Admission fee" }, req.user?.id);
  }
  db.update("leads", lead.id, { stage: "admitted", convertedStudentId: admitted.student.id, convertedAt: new Date() });
  if (lead.applicationId) db.update("admission_applications", lead.applicationId, { status: "admitted", studentId: admitted.student.id });
  await audit(req, "lead.converted", "Lead", lead.id, { studentId: admitted.student.id, guardianCreated: admitted.guardianCreated, invoiceId: invoice?.id || null });
  res.status(201).json({ success: true, data: { ...admitted, invoice } });
}));

router.get("/funnel", authorize(P.ADMISSIONS_READ), h((req, res) => {
  const from = req.query.from ? new Date(`${req.query.from}T00:00:00Z`) : new Date(Date.now() - 90 * 86_400_000);
  const leads = db.all<any>("leads", (l) => new Date(l.createdAt || 0) >= from);
  const count = (key: string, values: readonly string[]) => Object.fromEntries(values.map((v) => [v, leads.filter((l) => l[key] === v).length]));
  const today = new Date().toISOString().slice(0, 10);
  res.json({
    success: true,
    data: {
      since: from.toISOString().slice(0, 10),
      total: leads.length,
      byStage: count("stage", LEAD_STAGES),
      bySource: count("source", LEAD_SOURCES),
      conversionRate: leads.length ? Math.round((leads.filter((l) => l.stage === "admitted").length / leads.length) * 1000) / 10 : 0,
      followUpsDue: db.all<any>("leads", (l) => OPEN(l) && l.followUpAt && new Date(l.followUpAt).toISOString().slice(0, 10) <= today).length,
    },
  });
}));

router.get("/applications", authorize(P.ADMISSIONS_READ), h((req, res) => {
  let rows = db.all<any>("admission_applications");
  if (req.query.status) rows = rows.filter((r) => r.status === req.query.status);
  rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const p = paginate(rows, req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

router.get("/applications/:id", authorize(P.ADMISSIONS_READ), h((req, res) => {
  res.json({ success: true, data: db.must("admission_applications", req.params.id, "Application") });
}));

router.post("/applications/:id/decision", authorize(P.ADMISSIONS_MANAGE), h(async (req, res) => {
  const body = parse(z.object({ decision: z.enum(["shortlisted", "waitlisted", "rejected"]), note: z.string().max(500).optional() }), req.body);
  const app = db.must<any>("admission_applications", req.params.id, "Application");
  if (app.status === "admitted") throw new AppError(409, "Application already admitted");
  const updated = db.update("admission_applications", app.id, { status: body.decision, decisionNote: body.note || null, decidedBy: req.user?.id || null, decidedAt: new Date() });
  if (body.decision === "rejected" && app.leadId) {
    const lead = db.get<any>("leads", app.leadId);
    if (lead && OPEN(lead)) db.update("leads", lead.id, { stage: "lost", lostReason: body.note || "Application rejected" });
  }
  await audit(req, "application.decided", "AdmissionApplication", app.id, body);
  res.json({ success: true, data: updated });
}));

export default router;
