import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { container } from "../composition/container";
import { matchesOriginAllowlist } from "../config/originMatcher";
import { PermissionCode } from "../domain/rbac/Permissions";
import { PlatformPermission, PlatformRole } from "../domain/rbac/PlatformPermissions";
import { PlatformAuthError, PlatformSessionRestriction } from "../application/services/PlatformAuthService";
import { AppError } from "./errorHandler";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
        referenceId: string;
        tenantId: string;
        impersonatedBy?: string;
        impersonationMode?: "read" | "write";
      };
      superAdmin?: {
        id: string;
        email: string;
        role: PlatformRole;
        restricted?: PlatformSessionRestriction;
      };
    }
  }
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

export function extractBearerOrCookieToken(
  req: Request,
  cookieName: string
): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[cookieName] || null;
}

/**
 * Per-IP / Per-Tenant Rate Limiting Middleware
 */
export function rateLimit(opts: { windowSeconds: number; maxRequests: number; keyPrefix: string }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tenantPart = req.tenant?.subdomain || "global";
      const ipPart = req.ip || req.socket?.remoteAddress || "unknown";
      const key = `rl:${opts.keyPrefix}:${tenantPart}:${ipPart}`;
      const count = await container.cache.incrWithTtl(key, opts.windowSeconds);
      if (count > opts.maxRequests) {
        return res.status(429).json({
          success: false,
          message: "Too many requests. Please try again later.",
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Header that cookie-authenticated mutating requests must carry (forces a CORS preflight => CSRF-safe). */
export const CSRF_HEADER = "x-campusbaba-csrf";

/** Endpoints a restricted session (forced password change / mandatory MFA enrolment) may still use. */
const RESTRICTED_ALLOWED: Record<PlatformSessionRestriction, RegExp[]> = {
  password_change: [/^\/me$/, /^\/me\/password$/, /^\/logout$/],
  mfa_enrollment: [/^\/me$/, /^\/mfa\/enroll$/, /^\/mfa\/verify$/, /^\/logout$/],
};

/**
 * Platform (RMS) authentication: separate secret + audience, live revocation, session restrictions,
 * CSRF guard for cookie sessions, and an automatic audit record of every platform mutation.
 */
export const requireSuperAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;
    const viaBearer = !!authHeader && authHeader.startsWith("Bearer ");
    const token = extractBearerOrCookieToken(req, "superadmin_token");
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "SuperAdmin authentication required",
      });
    }

    let principal;
    try {
      principal = await container.platformAuth.verifyToken(token);
    } catch (err) {
      const e = err as PlatformAuthError;
      return res.status(e.status || 401).json({ success: false, message: e.message || "Invalid platform session" });
    }

    const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
    if (mutating && !viaBearer && req.headers[CSRF_HEADER] !== "1") {
      return res.status(403).json({ success: false, message: "Missing CSRF header", code: "CSRF" });
    }
    // Defense in depth: in production, browser calls carrying the platform cookie must come from an
    // explicitly allow-listed console origin (tenant subdomains are not trusted for platform APIs).
    const origin = req.headers.origin;
    if (
      !viaBearer &&
      origin &&
      container.config.app.nodeEnv === "production" &&
      !matchesOriginAllowlist(origin, container.config.tenancy.corsAllowedOrigins)
    ) {
      return res.status(403).json({ success: false, message: "Origin not allowed for the platform console" });
    }

    if (principal.restricted) {
      const allowed = RESTRICTED_ALLOWED[principal.restricted].some((r) => r.test(req.path));
      if (!allowed) {
        return res.status(403).json({
          success: false,
          code: principal.restricted === "password_change" ? "PASSWORD_CHANGE_REQUIRED" : "MFA_ENROLLMENT_REQUIRED",
          message:
            principal.restricted === "password_change"
              ? "You must change your password before continuing"
              : "Multi-factor authentication must be set up before continuing",
        });
      }
    }

    req.superAdmin = {
      id: principal.id,
      email: principal.email,
      role: principal.role,
      restricted: principal.restricted,
    };

    // Automatically record platform audit log on mutating requests
    if (mutating) {
      await container.audit.record({
        actorUserId: req.superAdmin.id,
        action: `superadmin.${req.method.toLowerCase()}.${req.path}`,
        entityType: "PlatformRoute",
        entityId: req.params?.id || null,
        ipAddress: req.ip || null,
        metadata: {
          method: req.method,
          path: req.originalUrl,
          role: principal.role,
        },
      });
    }

    next();
  } catch (err) {
    next(err);
  }
};

/** Platform RBAC: the signed-in platform staff member's role must hold every listed permission. */
export const requirePlatformPermission = (...perms: PlatformPermission[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.superAdmin) {
      return res.status(401).json({ success: false, message: "SuperAdmin authentication required" });
    }
    for (const p of perms) {
      if (!container.platformAuth.hasPermission(req.superAdmin.role, p)) {
        return res.status(403).json({
          success: false,
          message: `Forbidden: platform role '${req.superAdmin.role}' lacks '${p}'`,
        });
      }
    }
    next();
  };
};

/**
 * Tenant User Authentication & Cross-Tenant Token Isolation Guard (Fixes P0-2 & P0-3)
 */
export const authenticate = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const token = extractBearerOrCookieToken(req, "access_token");
  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please sign in.",
    });
  }

  const activeTenantId =
    req.tenant?.subdomain || req.tenant?.id || (req as any).resolvedTenantSlug;

  if (!activeTenantId) {
    return res.status(400).json({
      success: false,
      message: "Tenant context missing for authentication",
    });
  }

  try {
    const claims = container.invitationAuth.verifyTenantAccessToken(
      token,
      activeTenantId
    );
    req.user = claims;
    // Impersonation sessions are read-only unless explicitly issued in write mode.
    if (
      claims.impersonatedBy &&
      claims.impersonationMode !== "write" &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method)
    ) {
      return res.status(403).json({
        success: false,
        code: "IMPERSONATION_READ_ONLY",
        message: "This is a read-only support session. Changes are not allowed.",
      });
    }
    next();
  } catch (err: any) {
    const isCrossTenant = String(err.message || "").includes("Cross-tenant");
    return res.status(isCrossTenant ? 403 : 401).json({
      success: false,
      message: err.message || "Invalid or expired token",
    });
  }
};

/**
 * Role-Based & Permission-Based Access Control Middleware (Fixes P0-2)
 * Evaluates against the live, dynamically configured RBAC matrix in `container.governance`!
 */
export const authorize = (...requiredPermissions: PermissionCode[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const activeTenantId =
      req.tenant?.subdomain || req.resolvedTenantSlug || req.user.tenantId;

    for (const perm of requiredPermissions) {
      const allowed = container.governance.hasPermission(
        activeTenantId,
        req.user.role,
        perm
      );
      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: `Forbidden: role '${req.user.role}' lacks permission '${perm}'`,
        });
      }
    }

    next();
  };
};

/**
 * Dynamic Feature Flag Middleware
 * Blocks access to a module if the SuperAdmin or Tenant Admin has disabled that module in the UI.
 */
export const requireFeatureFlag = (
  feature:
    | "library"
    | "transport"
    | "hostel"
    | "sms"
    | "onlinePayments"
    | "coachingBatches"
    | "gpa5Grading"
    | "madrasaTrack"
) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const activeTenantId =
      req.tenant?.subdomain || req.resolvedTenantSlug || req.user?.tenantId;
    if (
      activeTenantId &&
      !container.governance.isFeatureEnabled(activeTenantId, feature)
    ) {
      return res.status(403).json({
        success: false,
        message: `Module '${feature}' is currently disabled for this organization. Enable it in the Control Center.`,
      });
    }
    next();
  };
};
