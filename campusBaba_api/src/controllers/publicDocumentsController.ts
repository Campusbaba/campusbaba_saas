import { Request, Response } from "express";
import crypto from "crypto";
import { container } from "../composition/container";
import { RlsTenantStore } from "../infrastructure/persistence/postgres/rlsTransaction";

/**
 * GET /public/verify/:token — certificate verification (QR target). Token = "<tenant>.<secret>";
 * only the SHA-256 of the secret is matched. Reveals the minimum needed to confirm authenticity.
 */
export const verifyIssuedDocument = async (req: Request, res: Response) => {
  const raw = String(req.params.token || "");
  const dot = raw.indexOf(".");
  const notFound = () => res.status(404).json({ success: false, valid: false, message: "No document matches this verification code" });
  if (dot < 1 || raw.length > 200) return notFound();
  const tenant = raw.slice(0, dot).toLowerCase();
  const secret = raw.slice(dot + 1);
  const rec = container.platformSaas.getTenant(tenant);
  if (!rec || ["purged", "exported"].includes(rec.subscriptionStatus)) return notFound();
  const hash = crypto.createHash("sha256").update(secret).digest("hex");
  const doc = RlsTenantStore.runWithTenantContext({ tenantId: rec.subdomain }, () =>
    container.rlsStore.findMany<any>("issued_documents", (d) => typeof d.verifyTokenHash === "string" && d.verifyTokenHash.length === hash.length && crypto.timingSafeEqual(Buffer.from(d.verifyTokenHash), Buffer.from(hash)))[0]
  );
  if (!doc) return notFound();
  res.json({
    success: true,
    valid: !doc.revokedAt,
    data: {
      institution: rec.name,
      kind: doc.kind,
      serialNo: doc.serialNo,
      studentName: doc.studentName,
      issuedAt: new Date(doc.issuedAt).toISOString().slice(0, 10),
      status: doc.revokedAt ? "revoked" : "valid",
    },
  });
};
