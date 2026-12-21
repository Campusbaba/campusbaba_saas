import { Router } from "express";
import { authorize, rateLimit } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { AppError } from "../middlewares/errorHandler";
import { audit, h, tenantKey } from "../http/moduleKit";
import { config } from "../config";
import { isDemoTenant, lastDemoReset, resetDemoTenant } from "../seed/demoData";

/**
 * Demo workspace controls. Only tenants listed in DEMO_TENANTS can be reset; for every other
 * tenant these endpoints report `isDemo: false` / refuse, so a real school can never be wiped here.
 */
const router = Router();

function status(slug: string) {
  const last = lastDemoReset(slug);
  const every = config.demo.autoResetHours;
  return {
    slug,
    isDemo: isDemoTenant(slug),
    lastResetAt: last,
    autoResetHours: every,
    nextResetAt: every && last ? new Date(last.getTime() + every * 3_600_000) : null,
  };
}

router.get("/status", authorize(P.SETTINGS_MANAGE), h((req, res) => {
  res.json({ success: true, data: status(tenantKey(req)) });
}));

router.post(
  "/reset",
  authorize(P.SETTINGS_MANAGE),
  rateLimit({ windowSeconds: 600, maxRequests: 3, keyPrefix: "demo_reset" }),
  h(async (req, res) => {
    const slug = tenantKey(req);
    if (!isDemoTenant(slug)) throw new AppError(403, "Only demo workspaces can be reset.");
    if (req.body?.confirm !== slug) throw new AppError(400, `Type the workspace name '${slug}' to confirm the reset.`);
    const summary = await resetDemoTenant(slug);
    await audit(req, "demo.reset", "Tenant", slug, { ...summary });
    res.json({ success: true, message: "Demo data has been reset.", data: { ...summary, ...status(slug) } });
  })
);

export default router;
