import { Request, Response } from "express";
import { User, Teacher, Student, Parent, Employee } from "../models";
import { asyncHandler } from "../middlewares/asyncHandler";
import { AppError } from "../middlewares/errorHandler";
import { config } from "../config";
import { container } from "../composition/container";
import { extractBearerOrCookieToken, parseCookieHeader } from "../middlewares/authMiddleware";
import { issueTenantOtp, consumeTenantOtp, OTP_TTL_MINUTES } from "../application/modules/otp";
import { sendTenantSms } from "../application/modules/notifications";
import { normalizeBdMsisdn } from "../domain/sms/BtrcSmsPolicy";
import bcrypt from "bcryptjs";

const MAX_TENANT_LOGIN_FAILURES = 10;
const TENANT_LOCK_MINUTES = 15;
export const MIN_TENANT_PASSWORD_LENGTH = 8;
const DECOY_HASH = bcrypt.hashSync("campusbaba-tenant-decoy", 10);

function assertTenantPassword(pw: unknown) {
  if (typeof pw !== "string" || pw.length < MIN_TENANT_PASSWORD_LENGTH) {
    throw new AppError(400, `Password must be at least ${MIN_TENANT_PASSWORD_LENGTH} characters`);
  }
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    throw new AppError(400, "Password must contain letters and numbers");
  }
}

function setSessionCookies(res: Response, accessToken: string, refreshToken: string) {
  const isProd = config.app.nodeEnv === "production";
  const sameSite: "none" | "lax" = isProd ? "none" : "lax";
  res.cookie("access_token", accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite,
    path: "/",
    maxAge: 15 * 60 * 1000, // 15m
  });
  res.cookie("refresh_token", refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite,
    path: "/api/v1/auth",
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30d
  });
}

// Login (Fixes P0-3: embeds tenantId in JWT; Fixes P0-7: sets httpOnly cookies + refresh token)
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new AppError(400, "Please provide email and password");
  }

  const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug;
  if (!activeTenantId) {
    throw new AppError(400, "Tenant context is required for login");
  }

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select("+password");

  if (!user) {
    await bcrypt.compare(String(password), DECOY_HASH); // equalize timing for unknown accounts
    throw new AppError(401, "Invalid email or password");
  }
  if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
    throw new AppError(423, "Too many failed sign-ins. Try again in a few minutes or reset your password.");
  }
  if (!(await user.comparePassword(String(password)))) {
    const failed = (user.failedLoginCount || 0) + 1;
    const lock = failed >= MAX_TENANT_LOGIN_FAILURES;
    await User.findByIdAndUpdate(String(user._id), {
      failedLoginCount: lock ? 0 : failed,
      lockedUntil: lock ? new Date(Date.now() + TENANT_LOCK_MINUTES * 60_000) : null,
    });
    if (lock) {
      await container.audit.record({
        tenantId: activeTenantId,
        actorUserId: String(user._id),
        action: "auth.account_locked",
        entityType: "User",
        entityId: String(user._id),
        ipAddress: req.ip || null,
        metadata: { email: user.email },
      });
    }
    throw new AppError(401, "Invalid email or password");
  }

  if (!user.isActive) {
    throw new AppError(403, "Your account has been deactivated");
  }

  await User.findByIdAndUpdate(String(user._id), { lastLogin: new Date(), failedLoginCount: 0, lockedUntil: null });

  let userData: any = null;
  let modelName = "";

  switch (user.role) {
    case "teacher":
      userData = await Teacher.findById(user.referenceId);
      modelName = "Teacher";
      break;
    case "student":
      userData = await Student.findById(user.referenceId);
      modelName = "Student";
      break;
    case "parent":
      userData = await Parent.findById(user.referenceId);
      modelName = "Parent";
      break;
    case "employee":
    case "admin":
    case "superadmin":
      userData = await Employee.findById(user.referenceId);
      modelName = user.role === "superadmin" ? "SuperAdmin" : "Employee";
      break;
  }

  if (!userData) {
    throw new AppError(404, `${modelName} profile not found`);
  }

  const { accessToken, refreshToken } = container.invitationAuth.issueSessionTokens({
    id: String(user._id),
    email: user.email,
    role: user.role,
    referenceId: String(user.referenceId),
    tenantId: activeTenantId,
  });

  setSessionCookies(res, accessToken, refreshToken);

  res.status(200).json({
    success: true,
    message: "Login successful",
    data: {
      token: accessToken,
      refreshToken,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        tenantId: activeTenantId,
        referenceId: user.referenceId,
        profile: {
          firstName: userData.firstName,
          lastName: userData.lastName,
          email: userData.email,
          profileImage: userData.profileImage,
          ...((user.role === "teacher" ||
            user.role === "employee" ||
            user.role === "admin" ||
            user.role === "superadmin") && {
            department: userData.department || userData.departmentId,
          }),
          ...(user.role === "student" && {
            classRoomId: userData.classRoomId,
            status: userData.status,
          }),
        },
      },
    },
  });
});

/**
 * Create a Signed, Single-Use, Tenant-Bound Invitation Token (Fixes P0-8)
 * POST /api/v1/auth/invitations
 */
export const createInvitation = asyncHandler(async (req: Request, res: Response) => {
  const { email, role, referenceId, name, ttlHours } = req.body;
  const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug;

  if (!activeTenantId) {
    throw new AppError(400, "Tenant context required");
  }
  if (!email || !role || !referenceId || !name) {
    throw new AppError(400, "email, role, referenceId, and name are required");
  }

  const invite = await container.invitationAuth.createInvitation({
    tenantId: activeTenantId,
    email,
    role,
    referenceId,
    personName: name,
    createdByUserId: req.user?.id,
    ttlHours,
  });

  res.status(201).json({
    success: true,
    message: "Signed single-use invitation created",
    data: {
      invitationId: invite.invitationId,
      token: invite.rawToken,
      expiresAt: invite.expiresAt,
    },
  });
});

/**
 * Revoke an Invitation Token (Fixes P0-8)
 * DELETE /api/v1/auth/invitations/:id
 */
export const revokeInvitation = asyncHandler(async (req: Request, res: Response) => {
  const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug;
  if (!activeTenantId) {
    throw new AppError(400, "Tenant context required");
  }

  const ok = container.invitationAuth.revokeInvitation(req.params.id, activeTenantId);
  if (!ok) {
    throw new AppError(404, "Invitation not found");
  }

  res.status(200).json({
    success: true,
    message: "Invitation revoked successfully",
  });
});

/**
 * Register a User via Signed Single-Use Invitation Token (Fixes P0-8)
 * POST /api/v1/auth/register
 */
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { invitationToken, password } = req.body;
  const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug;

  if (!activeTenantId) {
    throw new AppError(400, "Tenant context required");
  }

  if (!invitationToken) {
    throw new AppError(
      401,
      "A valid server-issued invitationToken is required to register an account"
    );
  }
  if (!password || String(password).length < 6) {
    throw new AppError(400, "Password must be at least 6 characters");
  }

  let consumed;
  try {
    consumed = await container.invitationAuth.verifyAndConsumeInvitation(
      invitationToken,
      activeTenantId
    );
  } catch (err: any) {
    throw new AppError(401, err.message || "Invalid or expired invitation token");
  }

  const { email, role, referenceId } = consumed;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new AppError(400, "User with this email already exists");
  }

  let referenceExists = false;
  switch (role) {
    case "teacher":
      referenceExists = !!(await Teacher.findById(referenceId));
      break;
    case "student":
      referenceExists = !!(await Student.findById(referenceId));
      break;
    case "parent":
      referenceExists = !!(await Parent.findById(referenceId));
      break;
    case "employee":
    case "admin":
    case "superadmin":
      referenceExists = !!(await Employee.findById(referenceId));
      break;
  }

  // Persist user membership in PostgreSQL RLS tenant_memberships
  const user = await User.create({
    email,
    password,
    role,
    referenceId,
    isActive: true,
  });

  res.status(201).json({
    success: true,
    message: "User registered successfully",
    data: {
      id: user._id || consumed.invitationId,
      email,
      role,
      referenceId,
      tenantId: activeTenantId,
      profileVerified: referenceExists,
    },
  });
});

// Rotate Refresh Token (Fixes P0-7)
export const refreshSession = asyncHandler(async (req: Request, res: Response) => {
  const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug;
  if (!activeTenantId) {
    throw new AppError(400, "Tenant context required");
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const rawRefresh = req.body.refreshToken || cookies["refresh_token"];
  if (!rawRefresh) {
    throw new AppError(401, "Refresh token is required");
  }

  try {
    const { accessToken, refreshToken } =
      container.invitationAuth.rotateRefreshToken(rawRefresh, activeTenantId);
    setSessionCookies(res, accessToken, refreshToken);

    res.status(200).json({
      success: true,
      data: {
        token: accessToken,
        refreshToken,
      },
    });
  } catch (err: any) {
    throw new AppError(401, err.message || "Invalid refresh token");
  }
});

// Logout & Revoke Refresh Token (Fixes P0-7)
export const logout = asyncHandler(async (req: Request, res: Response) => {
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawRefresh = req.body?.refreshToken || cookies["refresh_token"];
  if (rawRefresh) {
    container.invitationAuth.revokeRefreshToken(rawRefresh);
  }
  res.clearCookie("access_token", { path: "/" });
  res.clearCookie("refresh_token", { path: "/api/v1/auth" });

  res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
});

// Get current user (Verifies tenant-bound token)
export const getCurrentUser = asyncHandler(
  async (req: Request, res: Response) => {
    const token = extractBearerOrCookieToken(req, "access_token");
    if (!token) {
      throw new AppError(401, "No token provided");
    }

    const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug;
    if (!activeTenantId) {
      throw new AppError(400, "Tenant context missing");
    }

    let decoded;
    try {
      decoded = container.invitationAuth.verifyTenantAccessToken(
        token,
        activeTenantId
      );
    } catch (err: any) {
      const status = String(err.message).includes("Cross-tenant") ? 403 : 401;
      throw new AppError(status, err.message || "Invalid or expired token");
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(200).json({
        success: true,
        data: {
          id: decoded.id,
          email: decoded.email,
          role: decoded.role,
          tenantId: decoded.tenantId,
          referenceId: decoded.referenceId,
          impersonatedBy: decoded.impersonatedBy || null,
          impersonationMode: decoded.impersonationMode || null,
        },
      });
    }
    if (!user.isActive) {
      throw new AppError(401, "User not found or inactive");
    }

    let userData: any = null;
    switch (user.role) {
      case "teacher":
        userData = await Teacher.findById(user.referenceId);
        break;
      case "student":
        userData = await Student.findById(user.referenceId);
        break;
      case "parent":
        userData = await Parent.findById(user.referenceId);
        break;
      case "employee":
      case "admin":
      case "superadmin":
        userData = await Employee.findById(user.referenceId);
        break;
    }

    res.status(200).json({
      success: true,
      data: {
        id: user._id,
        email: user.email,
        role: user.role,
        tenantId: activeTenantId,
        profile: userData
          ? {
              firstName: userData.firstName,
              lastName: userData.lastName,
              email: userData.email,
              profileImage: userData.profileImage,
            }
          : null,
      },
    });
  }
);

// Change password
export const changePassword = asyncHandler(
  async (req: Request, res: Response) => {
    const { currentPassword, newPassword } = req.body;
    const token = extractBearerOrCookieToken(req, "access_token");

    if (!token) {
      throw new AppError(401, "No token provided");
    }

    if (!currentPassword || !newPassword) {
      throw new AppError(400, "Please provide current and new password");
    }

    const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug || "";
    const decoded = container.invitationAuth.verifyTenantAccessToken(
      token,
      activeTenantId
    );
    const user = await User.findById(decoded.id).select("+password");

    if (!user) {
      throw new AppError(404, "User not found");
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      throw new AppError(401, "Current password is incorrect");
    }
    assertTenantPassword(newPassword);

    user.password = newPassword;
    await user.save();
    container.invitationAuth.revokeAllForUser(String(user._id), activeTenantId);
    await container.audit.record({
      tenantId: activeTenantId,
      actorUserId: String(user._id),
      action: "auth.password_changed",
      entityType: "User",
      entityId: String(user._id),
      ipAddress: req.ip || null,
      metadata: {},
    });

    res.status(200).json({
      success: true,
      message: "Password changed successfully",
    });
  }
);

// Update own Login ID (email) and/or Password easily
export const updateCredentials = asyncHandler(
  async (req: Request, res: Response) => {
    const { currentPassword, newEmail, newPassword, firstName, lastName } = req.body;
    const token = extractBearerOrCookieToken(req, "access_token");

    if (!token) {
      throw new AppError(401, "No token provided");
    }

    const activeTenantId = req.tenant?.subdomain || req.resolvedTenantSlug || "";
    if (!activeTenantId) {
      throw new AppError(400, "Tenant context required");
    }

    const decoded = container.invitationAuth.verifyTenantAccessToken(
      token,
      activeTenantId
    );
    const user = await User.findById(decoded.id).select("+password");

    if (!user) {
      throw new AppError(404, "User account not found");
    }

    const normalizedNewEmail =
      typeof newEmail === "string" && newEmail.trim()
        ? newEmail.toLowerCase().trim()
        : undefined;
    const isChangingEmail = !!normalizedNewEmail && normalizedNewEmail !== user.email;
    const isChangingPassword = typeof newPassword === "string" && newPassword.length > 0;

    if (!isChangingEmail && !isChangingPassword && !firstName && !lastName) {
      throw new AppError(400, "No credential or profile changes provided");
    }

    if (isChangingEmail || isChangingPassword) {
      if (!currentPassword) {
        throw new AppError(400, "Current password is required to change login ID or password");
      }
      const isMatch = await user.comparePassword(String(currentPassword));
      if (!isMatch) {
        throw new AppError(401, "Current password is incorrect");
      }
    }

    if (isChangingEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedNewEmail!)) {
        throw new AppError(400, "Please provide a valid email address");
      }
      const existing = await User.findOne({ email: normalizedNewEmail });
      if (existing && String(existing._id) !== String(user._id)) {
        throw new AppError(409, "An account with this login email already exists");
      }
      user.email = normalizedNewEmail!;
    }

    if (isChangingPassword) {
      if (String(newPassword).length < 6) {
        throw new AppError(400, "New password must be at least 6 characters");
      }
      user.password = String(newPassword);
    }

    await user.save();

    // Sync email / name to linked profile record if available
    let profile: any = null;
    switch (user.role) {
      case "teacher":
        profile = await Teacher.findById(user.referenceId);
        break;
      case "student":
        profile = await Student.findById(user.referenceId);
        break;
      case "parent":
        profile = await Parent.findById(user.referenceId);
        break;
      case "employee":
      case "admin":
      case "superadmin":
        profile = await Employee.findById(user.referenceId);
        break;
    }

    if (profile) {
      if (isChangingEmail) profile.email = user.email;
      if (typeof firstName === "string" && firstName.trim()) {
        profile.firstName = firstName.trim();
      }
      if (typeof lastName === "string" && lastName.trim()) {
        profile.lastName = lastName.trim();
      }
      await profile.save();
    }

    const { accessToken, refreshToken } = container.invitationAuth.issueSessionTokens({
      id: String(user._id),
      email: user.email,
      role: user.role,
      referenceId: String(user.referenceId),
      tenantId: activeTenantId,
    });

    setSessionCookies(res, accessToken, refreshToken);

    await container.audit.record({
      tenantId: activeTenantId,
      actorUserId: String(user._id),
      action: "auth.credentials_updated",
      entityType: "User",
      entityId: String(user._id),
      metadata: {
        emailChanged: isChangingEmail,
        passwordChanged: isChangingPassword,
      },
    });

    res.status(200).json({
      success: true,
      message: "Login credentials updated successfully",
      data: {
        token: accessToken,
        refreshToken,
        user: {
          id: user._id,
          email: user.email,
          role: user.role,
          tenantId: activeTenantId,
          referenceId: user.referenceId,
          profile: profile
            ? {
                firstName: profile.firstName,
                lastName: profile.lastName,
                email: profile.email,
                profileImage: profile.profileImage,
              }
            : null,
        },
      },
    });
  }
);


// ---------------------------------------------------------------------------
// Self-service password reset (OTP by SMS or email)
// ---------------------------------------------------------------------------

/** Phone number on the user's profile (staff/teacher/student/guardian). */
async function profilePhoneOf(user: any): Promise<string | null> {
  const ref = String(user.referenceId || "");
  const model = user.role === "teacher" ? Teacher : user.role === "student" ? Student : user.role === "parent" ? Parent : Employee;
  const profile: any = ref ? await model.findById(ref) : null;
  return normalizeBdMsisdn(profile?.phone || profile?.guardianPhone || user.phone || null);
}

/**
 * POST /auth/forgot-password { identifier } — always answers the same way (no account enumeration).
 * Sends a 6-digit code by SMS (if the profile has a BD mobile) and/or email.
 */
export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.tenant?.subdomain || req.resolvedTenantSlug;
  if (!tenantId) throw new AppError(400, "Tenant context is required");
  const identifier = String(req.body?.identifier || req.body?.email || "").toLowerCase().trim();
  const generic = {
    success: true,
    message: `If an account matches, a verification code has been sent. It expires in ${OTP_TTL_MINUTES} minutes.`,
  };
  if (!identifier) throw new AppError(400, "Enter your email or mobile number");

  let user: any = await User.findOne({ email: identifier });
  if (!user) {
    const msisdn = normalizeBdMsisdn(identifier);
    if (msisdn) {
      const all = await User.find({ isActive: true }).lean();
      for (const u of all) {
        if ((await profilePhoneOf(u)) === msisdn) {
          user = u;
          break;
        }
      }
    }
  }
  if (!user || user.isActive === false) {
    res.json(generic);
    return;
  }

  const userId = String(user._id || user.id);
  const code = issueTenantOtp(tenantId, "password_reset", identifier, userId);
  const phone = await profilePhoneOf(user);
  const institution = (container.platformSaas.getTenant(tenantId) as any)?.name || "CampusBaba";
  const text = `${code} is your ${institution} password reset code. It expires in ${OTP_TTL_MINUTES} minutes. Never share it.`;
  const deliveries: string[] = [];
  if (phone) {
    try {
      const r = await sendTenantSms(tenantId, { to: phone, message: text, category: "otp" });
      if (r.sent) deliveries.push("sms");
    } catch {
      /* fall back to email */
    }
  }
  if (user.email) {
    try {
      await container.email.sendEmail({
        to: user.email,
        subject: `${institution}: password reset code`,
        html: `<p>Your password reset code is <strong style="font-size:20px;letter-spacing:3px">${code}</strong>.</p><p>It expires in ${OTP_TTL_MINUTES} minutes. If you did not request this, you can ignore this email.</p>`,
        text,
      });
      deliveries.push("email");
    } catch {
      /* ignore */
    }
  }
  await container.audit.record({
    tenantId,
    actorUserId: userId,
    action: "auth.password_reset_requested",
    entityType: "User",
    entityId: userId,
    ipAddress: req.ip || null,
    metadata: { deliveries },
  });
  res.json(generic);
});

/** POST /auth/reset-password { identifier, code, newPassword } */
export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const tenantId = req.tenant?.subdomain || req.resolvedTenantSlug;
  if (!tenantId) throw new AppError(400, "Tenant context is required");
  const identifier = String(req.body?.identifier || "").toLowerCase().trim();
  const { code, newPassword } = req.body || {};
  if (!identifier || !code) throw new AppError(400, "identifier and code are required");
  assertTenantPassword(newPassword);

  let user: any = await User.findOne({ email: identifier });
  if (!user) {
    const msisdn = normalizeBdMsisdn(identifier);
    if (msisdn) {
      for (const u of await User.find({ isActive: true }).lean()) {
        if ((await profilePhoneOf(u)) === msisdn) {
          user = await User.findById(String(u._id || u.id));
          break;
        }
      }
    }
  }
  if (!user) throw new AppError(400, "The code is invalid or has expired");
  const userId = String(user._id || user.id);
  try {
    consumeTenantOtp(tenantId, "password_reset", userId, String(code));
  } catch (e: any) {
    throw new AppError(400, e.message);
  }
  const full = await User.findById(userId);
  full.password = newPassword;
  full.failedLoginCount = 0;
  full.lockedUntil = null;
  await full.save();
  container.invitationAuth.revokeAllForUser(userId, tenantId);
  await container.audit.record({
    tenantId,
    actorUserId: userId,
    action: "auth.password_reset_completed",
    entityType: "User",
    entityId: userId,
    ipAddress: req.ip || null,
    metadata: {},
  });
  res.json({ success: true, message: "Password updated. You can now sign in with your new password." });
});
