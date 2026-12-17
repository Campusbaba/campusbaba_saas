import { Request, Response } from "express";
import { z } from "zod";
import { container } from "../composition/container";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";
import { verifyTurnstile } from "../application/modules/otp";
import { normalizeBdMsisdn } from "../domain/sms/BtrcSmsPolicy";

/**
 * Public admission enquiry form for an institution (/public/admissions/:slug).
 * - GET returns only what the form needs (institution name, class levels, open batches).
 * - POST requires Turnstile (when configured), is rate limited per IP, and records an application
 *   plus a `website` lead. Duplicate submissions for the same number reuse the open lead.
 */
const LIVE = new Set(["trialing", "active", "past_due"]);

function liveTenant(slug: string) {
  const rec = container.platformSaas.getTenant(String(slug || "").toLowerCase().trim());
  if (!rec || !LIVE.has(rec.subscriptionStatus)) return null;
  const gov: any = container.governance.getTenantGovernance(rec.subdomain);
  if (gov?.featureFlags?.publicAdmissions === false) return null;
  return rec;
}

export const getAdmissionForm = async (req: Request, res: Response) => {
  const rec = liveTenant(req.params.slug);
  if (!rec) return res.status(404).json({ success: false, message: "Admissions are not open for this institution" });
  const data = RlsTenantStore.runWithTenantContext({ tenantId: rec.subdomain }, () => ({
    institution: { name: rec.name, type: rec.institutionType },
    classLevels: container.rlsStore.findMany<any>("class_levels").map((c) => ({ id: c.id, name: c.name })),
    batches: container.rlsStore
      .findMany<any>("coaching_batches", (b) => (b.status || "active") === "active" && b.admissionOpen !== false)
      .map((b) => ({ id: b.id, name: b.name, startDate: b.startDate || null })),
  }));
  res.json({ success: true, data });
};

const submitSchema = z.object({
  studentName: z.string().trim().min(2).max(150),
  guardianName: z.string().trim().min(2).max(150),
  phone: z.string().min(6).max(20),
  email: z.string().email().optional(),
  classLevelId: z.string().max(64).optional(),
  batchId: z.string().max(64).optional(),
  previousInstitution: z.string().max(200).optional(),
  message: z.string().max(1000).optional(),
  turnstileToken: z.string().max(4096).optional(),
});

export const submitAdmission = async (req: Request, res: Response) => {
  const rec = liveTenant(req.params.slug);
  if (!rec) return res.status(404).json({ success: false, message: "Admissions are not open for this institution" });
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
  const body = parsed.data;
  if (!(await verifyTurnstile(body.turnstileToken, req.ip))) return res.status(400).json({ success: false, message: "Please complete the human verification" });
  const msisdn = normalizeBdMsisdn(body.phone);
  if (!msisdn) return res.status(400).json({ success: false, message: "Enter a valid Bangladeshi mobile number" });

  const ref = RlsTenantStore.runWithTenantContext({ tenantId: rec.subdomain }, () => {
    const s = container.rlsStore;
    const validLevel = body.classLevelId && s.findById("class_levels", body.classLevelId) ? body.classLevelId : null;
    const validBatch = body.batchId && s.findById("coaching_batches", body.batchId) ? body.batchId : null;
    const { turnstileToken: _t, ...form } = body;
    let lead = s.findMany<any>("leads", (l) => l.msisdn === msisdn && !["admitted", "lost"].includes(l.stage))[0];
    const app = s.insert<any>("admission_applications", {
      ...form,
      classLevelId: validLevel,
      batchId: validBatch,
      msisdn,
      status: "submitted",
      submittedFromIp: req.ip || null,
      leadId: lead?.id || null,
    });
    if (!lead) {
      lead = s.insert<any>("leads", {
        studentName: body.studentName,
        guardianName: body.guardianName,
        phone: body.phone,
        msisdn,
        email: body.email || null,
        source: "website",
        stage: "new",
        classLevelId: validLevel,
        batchId: validBatch,
        notes: body.message || null,
        applicationId: app.id,
      });
      s.updateById("admission_applications", app.id, { leadId: lead.id });
    } else {
      s.insert("lead_activities", { leadId: lead.id, type: "note", note: "Submitted the online admission form again", at: new Date() });
    }
    return String(app.id).slice(0, 8).toUpperCase();
  });
  res.status(201).json({ success: true, message: "Thank you. The admission office will contact you shortly.", data: { reference: ref } });
};
