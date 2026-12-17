import { Request, Response } from "express";
import { container } from "../composition/container";
import { SuperAdmin, toPublicAdmin } from "../masterModels/SuperAdmin";
import { PlatformAuthError } from "../application/services/PlatformAuthService";
import { setPlatformSessionCookie } from "./superAdminController";

function fail(res: Response, err: any) {
  if (err instanceof PlatformAuthError) {
    return res.status(err.status).json({ success: false, message: err.message, code: err.code });
  }
  return res.status(400).json({ success: false, message: err?.message || "Request failed" });
}

/** GET /superadmin/me: profile, role, permissions and session restriction. */
export const getMe = async (req: Request, res: Response) => {
  const admin = await SuperAdmin.findById(req.superAdmin!.id);
  if (!admin) return res.status(404).json({ success: false, message: "Account not found" });
  res.json({
    success: true,
    data: {
      admin: toPublicAdmin(admin),
      permissions: container.platformAuth.permissionsOf(admin.role),
      restricted: req.superAdmin!.restricted || null,
      mustChangePassword: admin.mustChangePassword,
    },
  });
};

export const changeMyPassword = async (req: Request, res: Response) => {
  try {
    const { token, restricted } = await container.platformAuth.changePassword(
      req.superAdmin!.id,
      req.body?.currentPassword,
      req.body?.newPassword
    );
    setPlatformSessionCookie(res, token, restricted);
    res.json({ success: true, message: "Password changed", data: { restricted: restricted || null } });
  } catch (err) {
    fail(res, err);
  }
};

export const beginMfa = async (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await container.platformAuth.beginMfaEnrollment(req.superAdmin!.id) });
  } catch (err) {
    fail(res, err);
  }
};

export const verifyMfa = async (req: Request, res: Response) => {
  try {
    const { token } = await container.platformAuth.confirmMfaEnrollment(req.superAdmin!.id, String(req.body?.code || ""));
    setPlatformSessionCookie(res, token);
    res.json({ success: true, message: "Two-factor authentication enabled" });
  } catch (err) {
    fail(res, err);
  }
};

export const disableMfa = async (req: Request, res: Response) => {
  try {
    await container.platformAuth.disableMfa(req.superAdmin!.id, req.body?.password, String(req.body?.code || ""));
    res.clearCookie("superadmin_token", { path: "/" });
    res.json({ success: true, message: "Two-factor authentication disabled. Please sign in again." });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------------
// Platform staff (owner)
// ---------------------------------------------------------------------------
export const listStaff = async (_req: Request, res: Response) => {
  res.json({ success: true, data: await container.platformAuth.listStaff() });
};

export const createStaff = async (req: Request, res: Response) => {
  try {
    res.status(201).json({ success: true, data: await container.platformAuth.createStaff(req.superAdmin!.id, req.body) });
  } catch (err) {
    fail(res, err);
  }
};

export const updateStaff = async (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await container.platformAuth.updateStaff(req.superAdmin!.id, req.params.id, req.body || {}) });
  } catch (err) {
    fail(res, err);
  }
};

export const removeStaff = async (req: Request, res: Response) => {
  try {
    await container.platformAuth.removeStaff(req.superAdmin!.id, req.params.id);
    res.json({ success: true, message: "Platform staff member removed" });
  } catch (err) {
    fail(res, err);
  }
};

// ---------------------------------------------------------------------------
// Four-eyes approvals
// ---------------------------------------------------------------------------
export const listApprovals = async (req: Request, res: Response) => {
  const status = req.query.status as any;
  res.json({ success: true, data: container.approvals.list(status ? { status } : {}) });
};

export const decideApproval = async (req: Request, res: Response) => {
  try {
    const decision = req.body?.decision === "reject" ? "reject" : req.body?.decision === "approve" ? "approve" : null;
    if (!decision) return res.status(400).json({ success: false, message: "decision must be 'approve' or 'reject'" });
    const result = await container.approvals.decide(req.params.id, req.superAdmin!.id, decision, req.body?.note);
    res.json({ success: result.status !== "failed", data: result });
  } catch (err) {
    fail(res, err);
  }
};
