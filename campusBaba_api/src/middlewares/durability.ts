import { Request, Response, NextFunction } from "express";
import { container } from "../composition/container";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Acknowledge-after-commit: for mutating requests the response is held until
 * pending changes are written to PostgreSQL. If the write fails the client gets
 * 503 instead of a success that would be lost on restart.
 */
export function durableResponse(req: Request, res: Response, next: NextFunction) {
  if (!MUTATING.has(req.method) || !container.durability.isActive) return next();

  const originalEnd = res.end.bind(res) as (...args: any[]) => Response;
  let ending = false;

  (res as any).end = function patchedEnd(...args: any[]) {
    if (ending) return originalEnd(...args);
    ending = true;
    container.durability
      .flush()
      .then(() => originalEnd(...args))
      .catch((err) => {
        console.error("❌ Persistence flush failed:", err?.message || err);
        if (!res.headersSent) {
          const body = JSON.stringify({
            success: false,
            code: "PERSISTENCE_UNAVAILABLE",
            message:
              "Your change could not be saved to the database. It will be retried automatically; please check again shortly before repeating it.",
          });
          res.statusCode = 503;
          res.removeHeader("ETag");
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Content-Length", Buffer.byteLength(body));
          originalEnd(body);
        } else {
          originalEnd(...args);
        }
      });
    return res;
  };

  next();
}

const SECRET_KEYS = new Set([
  "password",
  "passwordHash",
  "password_hash",
  "token_hash",
  "tokenHash",
  "mfaSecretEnc",
  "mfaPendingSecretEnc",
  "mfa_secret_enc",
  "otpHash",
  "resetOtpHash",
  "envelope",
]);

function scrub(value: any, depth = 0): any {
  if (depth > 12 || value === null || typeof value !== "object") return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEYS.has(k)) continue;
    if (typeof v === "function") continue;
    out[k] = scrub(v, depth + 1);
  }
  return out;
}

/** Defence in depth: never serialise password hashes, OTP hashes or encrypted secrets. */
export function sanitizeJsonResponses(_req: Request, res: Response, next: NextFunction) {
  const originalJson = res.json.bind(res);
  res.json = (body?: any) => originalJson(scrub(body));
  next();
}

/**
 * Records an audit event for every successful tenant mutation (who, what route, which record),
 * in addition to the semantic events controllers emit for sensitive changes. Request bodies are
 * not stored (they may contain personal data or secrets); only the field names that were sent.
 */
export function auditTenantMutations(req: Request, res: Response, next: NextFunction) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  res.on("finish", () => {
    if (res.statusCode >= 400 || !req.user) return;
    const tenantId = req.tenant?.subdomain || req.resolvedTenantSlug || req.user.tenantId;
    const route = `${req.baseUrl}${req.route?.path || req.path}`;
    void container.audit
      .record({
        tenantId,
        actorUserId: req.user.id,
        impersonatedByAdminId: req.user.impersonatedBy || null,
        action: `tenant.${req.method.toLowerCase()}`,
        entityType: route.replace(/^\/api\/v1\//, ""),
        entityId: (req.params && (req.params.id || req.params.paymentId || req.params.quizId)) || null,
        ipAddress: req.ip || null,
        metadata: {
          role: req.user.role,
          status: res.statusCode,
          fields: req.body && typeof req.body === "object" ? Object.keys(req.body).slice(0, 40) : [],
        },
      })
      .catch(() => undefined);
  });
  next();
}
