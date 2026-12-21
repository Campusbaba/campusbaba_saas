import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AuditPort } from "../../ports";
import { ISuperAdmin, SuperAdmin, toPublicAdmin } from "../../masterModels/SuperAdmin";
import { EnvelopeCrypto, EncryptedEnvelope } from "../../infrastructure/security/envelope-crypto";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../../infrastructure/security/totp";
import {
  PLATFORM_ROLE_PERMISSIONS,
  PLATFORM_ROLES,
  PlatformPermission,
  PlatformRole,
  platformRoleHas,
} from "../../domain/rbac/PlatformPermissions";

/**
 * Platform (RMS) authentication.
 *
 * - Tokens are signed with PLATFORM_JWT_SECRET (never the tenant secret) and carry
 *   `aud=campusbaba-platform`, so a tenant token can never be replayed against /superadmin
 *   and vice-versa.
 * - Every token embeds the admin's `tokenVersion`; logout, password change, role change and
 *   deactivation bump it, revoking all sessions immediately.
 * - Brute force: 5 failed attempts lock the account for 15 minutes (on top of the IP rate limit).
 * - TOTP MFA (RFC 6238) with replay protection. When MFA is required by policy and the admin has
 *   not enrolled yet, the session is restricted to MFA enrolment; a forced password change
 *   restricts the session to the change-password endpoint.
 */

export const PLATFORM_TOKEN_AUDIENCE = "campusbaba-platform";
export const PLATFORM_TOKEN_ISSUER = "campusbaba-api";
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;
const SESSION_TTL = "8h";
export const MIN_PLATFORM_PASSWORD_LENGTH = 12;
// Constant-time decoy for unknown emails (prevents user enumeration through response timing).
const DECOY_HASH = bcrypt.hashSync("campusbaba-decoy-password", 10);

export type PlatformSessionRestriction = "mfa_enrollment" | "password_change";

export interface PlatformTokenClaims {
  sub: string;
  email: string;
  role: PlatformRole;
  tv: number;
  restricted?: PlatformSessionRestriction;
  typ: "platform";
}

export interface PlatformPrincipal {
  id: string;
  email: string;
  role: PlatformRole;
  restricted?: PlatformSessionRestriction;
}

export class PlatformAuthError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
  }
}

export class PlatformAuthService {
  private readonly crypto: EnvelopeCrypto;

  constructor(
    private readonly deps: {
      audit: AuditPort;
      platformSecret: string;
      encryptionKey: string;
      /** Whether platform MFA is mandatory (production default). */
      mfaRequired: () => boolean;
    }
  ) {
    this.crypto = new EnvelopeCrypto(deps.encryptionKey);
  }

  // ---------------------------------------------------------------------------
  // Tokens
  // ---------------------------------------------------------------------------
  signToken(admin: ISuperAdmin, restricted?: PlatformSessionRestriction): string {
    const claims: PlatformTokenClaims = {
      sub: admin.id,
      email: admin.email,
      role: admin.role,
      tv: admin.tokenVersion || 0,
      typ: "platform",
      ...(restricted ? { restricted } : {}),
    };
    return jwt.sign(claims, this.deps.platformSecret, {
      audience: PLATFORM_TOKEN_AUDIENCE,
      issuer: PLATFORM_TOKEN_ISSUER,
      expiresIn: restricted ? "15m" : SESSION_TTL,
      algorithm: "HS256",
    });
  }

  /** Verifies signature, audience, issuer, and that the admin still exists, is active and not revoked. */
  async verifyToken(token: string): Promise<PlatformPrincipal> {
    let decoded: PlatformTokenClaims;
    try {
      decoded = jwt.verify(token, this.deps.platformSecret, {
        audience: PLATFORM_TOKEN_AUDIENCE,
        issuer: PLATFORM_TOKEN_ISSUER,
        algorithms: ["HS256"],
      }) as unknown as PlatformTokenClaims;
    } catch {
      throw new PlatformAuthError(401, "Invalid or expired platform session");
    }
    if (decoded.typ !== "platform") throw new PlatformAuthError(401, "Invalid platform session");
    const admin = await SuperAdmin.findById(decoded.sub);
    if (!admin || !admin.isActive) throw new PlatformAuthError(401, "Platform account is disabled or removed");
    if ((admin.tokenVersion || 0) !== decoded.tv) throw new PlatformAuthError(401, "Session was revoked. Please sign in again.");
    return { id: admin.id, email: admin.email, role: admin.role, restricted: decoded.restricted };
  }

  hasPermission(role: string, perm: PlatformPermission): boolean {
    return platformRoleHas(role, perm);
  }

  permissionsOf(role: PlatformRole): PlatformPermission[] {
    return [...(PLATFORM_ROLE_PERMISSIONS[role] || [])];
  }

  // ---------------------------------------------------------------------------
  // Login
  // ---------------------------------------------------------------------------
  async login(input: { email: string; password: string; otp?: string; ip?: string | null }): Promise<{
    token: string;
    admin: ReturnType<typeof toPublicAdmin>;
    restricted?: PlatformSessionRestriction;
  }> {
    const email = String(input.email || "").toLowerCase().trim();
    const admin = email ? await SuperAdmin.findOne({ email }) : null;

    if (!admin) {
      await bcrypt.compare(String(input.password || ""), DECOY_HASH);
      throw new PlatformAuthError(401, "Invalid credentials");
    }
    if (admin.lockedUntil && new Date(admin.lockedUntil).getTime() > Date.now()) {
      throw new PlatformAuthError(423, "Account temporarily locked after repeated failed sign-ins. Try again later.", "LOCKED");
    }
    const passwordOk = await admin.comparePassword(String(input.password || ""));
    if (!passwordOk) {
      await this.registerFailure(admin, "password", input.ip);
      throw new PlatformAuthError(401, "Invalid credentials");
    }
    if (!admin.isActive) throw new PlatformAuthError(403, "Account is disabled");

    if (admin.mfaEnabled) {
      if (!input.otp) {
        throw new PlatformAuthError(401, "Enter the 6-digit code from your authenticator app", "MFA_REQUIRED");
      }
      const secret = this.decryptSecret(admin.mfaSecretEnc);
      const step = secret ? verifyTotp(secret, input.otp) : null;
      if (step === null || (admin.mfaLastStep != null && step <= admin.mfaLastStep)) {
        await this.registerFailure(admin, "mfa", input.ip);
        throw new PlatformAuthError(401, "Invalid authentication code", "MFA_INVALID");
      }
      await SuperAdmin.update(admin.id, { mfaLastStep: step });
    }

    await SuperAdmin.update(admin.id, { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() });
    const restricted: PlatformSessionRestriction | undefined = admin.mustChangePassword
      ? "password_change"
      : !admin.mfaEnabled && this.deps.mfaRequired()
        ? "mfa_enrollment"
        : undefined;

    await this.deps.audit.record({
      actorUserId: admin.id,
      action: "platform.login",
      entityType: "PlatformAdmin",
      entityId: admin.id,
      ipAddress: input.ip || null,
      metadata: { email: admin.email, role: admin.role, mfa: admin.mfaEnabled, restricted: restricted || null },
    });
    return { token: this.signToken(admin, restricted), admin: toPublicAdmin(admin), restricted };
  }

  private async registerFailure(admin: ISuperAdmin, kind: "password" | "mfa", ip?: string | null) {
    const failed = (admin.failedLoginCount || 0) + 1;
    const lock = failed >= MAX_FAILED_LOGINS;
    await SuperAdmin.update(admin.id, {
      failedLoginCount: lock ? 0 : failed,
      lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : admin.lockedUntil || null,
    });
    await this.deps.audit.record({
      actorUserId: admin.id,
      action: lock ? "platform.login_locked" : "platform.login_failed",
      entityType: "PlatformAdmin",
      entityId: admin.id,
      ipAddress: ip || null,
      metadata: { kind, failedCount: failed },
    });
  }

  async logout(adminId: string): Promise<void> {
    await this.revokeSessions(adminId, "logout");
  }

  async revokeSessions(adminId: string, reason: string): Promise<void> {
    const admin = await SuperAdmin.findById(adminId);
    if (!admin) return;
    await SuperAdmin.update(adminId, { tokenVersion: (admin.tokenVersion || 0) + 1 });
    await this.deps.audit.record({
      actorUserId: adminId,
      action: "platform.sessions_revoked",
      entityType: "PlatformAdmin",
      entityId: adminId,
      metadata: { reason },
    });
  }

  // ---------------------------------------------------------------------------
  // Password
  // ---------------------------------------------------------------------------
  static assertStrongPassword(pw: string) {
    if (typeof pw !== "string" || pw.length < MIN_PLATFORM_PASSWORD_LENGTH) {
      throw new PlatformAuthError(400, `Password must be at least ${MIN_PLATFORM_PASSWORD_LENGTH} characters`);
    }
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
    if (classes < 3) {
      throw new PlatformAuthError(400, "Password must mix at least three of: lowercase, uppercase, digits, symbols");
    }
  }

  async changePassword(adminId: string, currentPassword: string, newPassword: string) {
    const admin = await SuperAdmin.findById(adminId);
    if (!admin) throw new PlatformAuthError(404, "Account not found");
    if (!(await admin.comparePassword(String(currentPassword || "")))) {
      throw new PlatformAuthError(401, "Current password is incorrect");
    }
    PlatformAuthService.assertStrongPassword(newPassword);
    if (await admin.comparePassword(newPassword)) throw new PlatformAuthError(400, "New password must differ from the current one");
    const updated = await SuperAdmin.update(adminId, {
      password: newPassword,
      mustChangePassword: false,
      tokenVersion: (admin.tokenVersion || 0) + 1,
    });
    await this.deps.audit.record({
      actorUserId: adminId,
      action: "platform.password_changed",
      entityType: "PlatformAdmin",
      entityId: adminId,
      metadata: {},
    });
    const restricted = !updated!.mfaEnabled && this.deps.mfaRequired() ? "mfa_enrollment" : undefined;
    return { token: this.signToken(updated!, restricted), restricted };
  }

  // ---------------------------------------------------------------------------
  // MFA
  // ---------------------------------------------------------------------------
  private encryptSecret(secret: string): string {
    return JSON.stringify(this.crypto.encryptJson({ secret }));
  }

  private decryptSecret(enc?: string | null): string | null {
    if (!enc) return null;
    try {
      return this.crypto.decryptJson<{ secret: string }>(JSON.parse(enc) as EncryptedEnvelope).secret;
    } catch {
      return null;
    }
  }

  async beginMfaEnrollment(adminId: string): Promise<{ secret: string; otpauthUrl: string }> {
    const admin = await SuperAdmin.findById(adminId);
    if (!admin) throw new PlatformAuthError(404, "Account not found");
    if (admin.mfaEnabled) throw new PlatformAuthError(409, "MFA is already enabled. Disable it first to re-enrol.");
    const secret = generateTotpSecret();
    await SuperAdmin.update(adminId, { mfaPendingSecretEnc: this.encryptSecret(secret) });
    return { secret, otpauthUrl: otpauthUrl({ secret, account: admin.email, issuer: "CampusBaba RMS" }) };
  }

  async confirmMfaEnrollment(adminId: string, code: string) {
    const admin = await SuperAdmin.findById(adminId);
    if (!admin) throw new PlatformAuthError(404, "Account not found");
    const secret = this.decryptSecret(admin.mfaPendingSecretEnc);
    if (!secret) throw new PlatformAuthError(400, "Start MFA enrolment first");
    const step = verifyTotp(secret, code);
    if (step === null) throw new PlatformAuthError(400, "Invalid code. Check your device clock and try again.");
    const updated = await SuperAdmin.update(adminId, {
      mfaEnabled: true,
      mfaSecretEnc: admin.mfaPendingSecretEnc,
      mfaPendingSecretEnc: null,
      mfaLastStep: step,
      tokenVersion: (admin.tokenVersion || 0) + 1,
    });
    await this.deps.audit.record({
      actorUserId: adminId,
      action: "platform.mfa_enabled",
      entityType: "PlatformAdmin",
      entityId: adminId,
      metadata: {},
    });
    return { token: this.signToken(updated!) };
  }

  async disableMfa(adminId: string, password: string, code: string) {
    const admin = await SuperAdmin.findById(adminId);
    if (!admin) throw new PlatformAuthError(404, "Account not found");
    if (!admin.mfaEnabled) throw new PlatformAuthError(400, "MFA is not enabled");
    if (this.deps.mfaRequired()) throw new PlatformAuthError(403, "MFA is mandatory for platform staff and cannot be disabled");
    if (!(await admin.comparePassword(String(password || "")))) throw new PlatformAuthError(401, "Password is incorrect");
    const secret = this.decryptSecret(admin.mfaSecretEnc);
    if (!secret || verifyTotp(secret, code) === null) throw new PlatformAuthError(401, "Invalid authentication code");
    await SuperAdmin.update(adminId, {
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaLastStep: null,
      tokenVersion: (admin.tokenVersion || 0) + 1,
    });
    await this.deps.audit.record({
      actorUserId: adminId,
      action: "platform.mfa_disabled",
      entityType: "PlatformAdmin",
      entityId: adminId,
      metadata: {},
    });
  }

  // ---------------------------------------------------------------------------
  // Platform staff management (owner only)
  // ---------------------------------------------------------------------------
  async listStaff() {
    return (await SuperAdmin.list()).map(toPublicAdmin);
  }

  async createStaff(actorId: string, input: { name: string; email: string; role: PlatformRole; password: string }) {
    if (!input?.name || !input?.email) throw new PlatformAuthError(400, "name and email are required");
    if (!PLATFORM_ROLES.includes(input.role)) throw new PlatformAuthError(400, `role must be one of ${PLATFORM_ROLES.join(", ")}`);
    PlatformAuthService.assertStrongPassword(input.password);
    let created: ISuperAdmin;
    try {
      created = await SuperAdmin.create({ ...input, mustChangePassword: true });
    } catch (e: any) {
      throw new PlatformAuthError(409, e.message);
    }
    await this.deps.audit.record({
      actorUserId: actorId,
      action: "platform.staff_created",
      entityType: "PlatformAdmin",
      entityId: created.id,
      metadata: { email: created.email, role: created.role },
    });
    return toPublicAdmin(created);
  }

  async updateStaff(
    actorId: string,
    id: string,
    patch: { name?: string; role?: PlatformRole; isActive?: boolean; resetPassword?: string; unlock?: boolean }
  ) {
    const admin = await SuperAdmin.findById(id);
    if (!admin) throw new PlatformAuthError(404, "Platform staff member not found");
    if (patch.role && !PLATFORM_ROLES.includes(patch.role)) throw new PlatformAuthError(400, "Invalid role");
    const demotingOwner = admin.role === "owner" && ((patch.role && patch.role !== "owner") || patch.isActive === false);
    if (demotingOwner) {
      const owners = (await SuperAdmin.list()).filter((a) => a.role === "owner" && a.isActive);
      if (owners.length <= 1) throw new PlatformAuthError(409, "Cannot demote or disable the last active owner");
    }
    if (id === actorId && (patch.role || patch.isActive === false)) {
      throw new PlatformAuthError(409, "You cannot change your own role or disable yourself");
    }
    const update: any = {};
    if (patch.name) update.name = patch.name;
    if (patch.role) update.role = patch.role;
    if (patch.isActive !== undefined) update.isActive = !!patch.isActive;
    if (patch.unlock) Object.assign(update, { lockedUntil: null, failedLoginCount: 0 });
    if (patch.resetPassword) {
      PlatformAuthService.assertStrongPassword(patch.resetPassword);
      Object.assign(update, { password: patch.resetPassword, mustChangePassword: true });
    }
    if (update.role || update.isActive === false || update.password) {
      update.tokenVersion = (admin.tokenVersion || 0) + 1;
    }
    const updated = await SuperAdmin.update(id, update);
    await this.deps.audit.record({
      actorUserId: actorId,
      action: "platform.staff_updated",
      entityType: "PlatformAdmin",
      entityId: id,
      metadata: {
        role: patch.role ? { from: admin.role, to: patch.role } : undefined,
        isActive: patch.isActive,
        passwordReset: !!patch.resetPassword,
        unlocked: !!patch.unlock,
      },
    });
    return toPublicAdmin(updated!);
  }

  async removeStaff(actorId: string, id: string) {
    const admin = await SuperAdmin.findById(id);
    if (!admin) throw new PlatformAuthError(404, "Platform staff member not found");
    if (id === actorId) throw new PlatformAuthError(409, "You cannot remove yourself");
    if (admin.role === "owner") {
      const owners = (await SuperAdmin.list()).filter((a) => a.role === "owner" && a.isActive);
      if (owners.length <= 1) throw new PlatformAuthError(409, "Cannot remove the last owner");
    }
    await SuperAdmin.remove(id);
    await this.deps.audit.record({
      actorUserId: actorId,
      action: "platform.staff_removed",
      entityType: "PlatformAdmin",
      entityId: id,
      metadata: { email: admin.email, role: admin.role },
    });
  }
}
