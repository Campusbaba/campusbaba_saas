import { Router } from "express";
import crypto from "crypto";
import { z } from "zod";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { crud, db, h, parse, audit, id, paginate, serial, tenantKey } from "../http/moduleKit";
import { container } from "../composition/container";
import { renderTemplate, sanitizeTemplateHtml } from "../shared/html";
import { studentName } from "../application/modules/notifications";

/**
 * Certificates & documents: testimonials, transfer/character certificates, ID and admit cards.
 * Each issued document gets a serial and a verification token; the public endpoint
 * GET /public/verify/:token lets anyone confirm it is genuine (and not revoked).
 */
const router = Router();

export const DOCUMENT_KINDS = ["testimonial", "transfer_certificate", "character_certificate", "id_card", "admit_card", "custom"] as const;
const PREFIX: Record<string, string> = {
  testimonial: "TST",
  transfer_certificate: "TC",
  character_certificate: "CC",
  id_card: "IDC",
  admit_card: "ADM",
  custom: "DOC",
};
export const TEMPLATE_PLACEHOLDERS = [
  "institution", "student.name", "student.id", "student.roll", "student.class", "student.dob", "father", "mother",
  "guardian", "serial", "date", "verifyUrl", "custom.1", "custom.2", "custom.3",
];

crud(router, "/templates", {
  table: "document_templates",
  entity: "DocumentTemplate",
  read: P.DOCUMENTS_ISSUE,
  write: P.DOCUMENTS_ISSUE,
  filters: ["kind"],
  schema: z.object({
    name: z.string().min(1).max(150),
    kind: z.enum(DOCUMENT_KINDS),
    bodyHtml: z.string().min(1).max(100_000),
    paper: z.enum(["A4", "ID_CARD"]).default("A4"),
    landscape: z.boolean().default(false),
    isActive: z.boolean().default(true),
  }),
  prepare: (d) => (d.bodyHtml ? { ...d, bodyHtml: sanitizeTemplateHtml(d.bodyHtml) } : d),
});

router.get("/placeholders", authorize(P.DOCUMENTS_ISSUE), h((_req, res) => {
  res.json({ success: true, data: TEMPLATE_PLACEHOLDERS });
}));

/** Human-friendly verification page (QR target); it calls GET /public/verify/:token. */
function verifyUrl(token: string) {
  return `${container.config.publicUrls.app}/verify?code=${encodeURIComponent(token)}`;
}

function valuesFor(req: any, student: any, serialNo: string, token: string, custom: string[] = []) {
  const org: any = container.platformSaas.getTenant(tenantKey(req)) || {};
  const cls = student.classRoomId ? db.get<any>("class_sections", student.classRoomId) : null;
  const guardian = student.parentId ? db.get<any>("guardians", student.parentId) : null;
  return {
    institution: org.name || "",
    "student.name": studentName(student),
    "student.id": student.studentId || "",
    "student.roll": student.rollNumber || "",
    "student.class": cls?.name || "",
    "student.dob": student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().slice(0, 10) : "",
    father: student.fatherName || "",
    mother: student.motherName || "",
    guardian: guardian ? [guardian.firstName, guardian.lastName].filter(Boolean).join(" ") : "",
    serial: serialNo,
    date: new Date().toISOString().slice(0, 10),
    verifyUrl: verifyUrl(token),
    "custom.1": custom[0] || "",
    "custom.2": custom[1] || "",
    "custom.3": custom[2] || "",
  };
}

router.post("/issue", authorize(P.DOCUMENTS_ISSUE), h(async (req, res) => {
  const body = parse(z.object({ templateId: id, studentIds: z.array(id).min(1).max(500), custom: z.array(z.string().max(300)).max(3).default([]) }), req.body);
  const tpl = db.must<any>("document_templates", body.templateId, "Template");
  if (tpl.isActive === false) throw new AppError(409, "Template is inactive");
  const students = body.studentIds.map((sid) => db.must<any>("students", sid, "Student"));
  const issued: any[] = [];
  for (const st of students) {
    const serialNo = await serial(`doc_${tpl.kind}`, `${PREFIX[tpl.kind] || "DOC"}-${new Date().getUTCFullYear()}-`);
    // Public token embeds the tenant so verification can find it without a Host header.
    const secret = crypto.randomBytes(18).toString("base64url");
    const token = `${tenantKey(req)}.${secret}`;
    const html = renderTemplate(tpl.bodyHtml, valuesFor(req, st, serialNo, token, body.custom));
    issued.push(
      db.insert("issued_documents", {
        templateId: tpl.id,
        kind: tpl.kind,
        serialNo,
        studentId: st.id,
        studentName: studentName(st),
        renderedHtml: html,
        paper: tpl.paper,
        landscape: !!tpl.landscape,
        verifyTokenHash: crypto.createHash("sha256").update(secret).digest("hex"),
        verifyToken: token,
        issuedBy: req.user?.id || null,
        issuedAt: new Date(),
        revokedAt: null,
      })
    );
  }
  await audit(req, "documents.issued", "IssuedDocument", null, { templateId: tpl.id, kind: tpl.kind, count: issued.length, serials: issued.map((d) => d.serialNo) });
  res.status(201).json({ success: true, data: issued.map(({ renderedHtml, verifyTokenHash, ...d }) => d) });
}));

router.get("/issued", authorize(P.DOCUMENTS_ISSUE), h((req, res) => {
  let rows = db.all<any>("issued_documents");
  const { studentId, kind, q } = req.query as Record<string, string | undefined>;
  if (studentId) rows = rows.filter((r) => r.studentId === studentId);
  if (kind) rows = rows.filter((r) => r.kind === kind);
  if (q) rows = rows.filter((r) => `${r.serialNo} ${r.studentName}`.toLowerCase().includes(q.toLowerCase()));
  rows.sort((a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime());
  const p = paginate(rows.map(({ renderedHtml, verifyTokenHash, ...d }) => d), req);
  res.json({ success: true, data: p.data, pagination: p.pagination });
}));

router.get("/issued/:id/pdf", authorize(P.DOCUMENTS_ISSUE), h(async (req, res) => {
  const d = db.must<any>("issued_documents", req.params.id, "Document");
  const html = d.revokedAt ? `<p>REVOKED ${new Date(d.revokedAt).toISOString().slice(0, 10)}</p>${d.renderedHtml}` : d.renderedHtml;
  const pdf = await container.pdf.renderHtmlToPdf(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`, {
    format: d.paper === "ID_CARD" ? "ID_CARD" : "A4",
    landscape: !!d.landscape,
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${String(d.serialNo).replace(/[^A-Za-z0-9-]/g, "")}.pdf"`);
  res.send(pdf);
}));

router.post("/issued/:id/revoke", authorize(P.DOCUMENTS_ISSUE), h(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
  const d = db.must<any>("issued_documents", req.params.id, "Document");
  if (d.revokedAt) throw new AppError(409, "Document is already revoked");
  db.update("issued_documents", d.id, { revokedAt: new Date(), revokedBy: req.user?.id || null, revokeReason: reason });
  await audit(req, "document.revoked", "IssuedDocument", d.id, { serialNo: d.serialNo, reason });
  res.json({ success: true });
}));

export default router;
