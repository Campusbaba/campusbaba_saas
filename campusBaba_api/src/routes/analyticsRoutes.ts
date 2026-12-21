import { Router } from "express";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS as P } from "../domain/rbac/Permissions";
import { h, tenantKey } from "../http/moduleKit";
import { financeAnalytics, overviewAnalytics } from "../application/modules/analytics";

/** Business analytics for the dashboards: KPIs, trends, aging, forecast (tenant-scoped through RLS). */
const router = Router();

router.get("/overview", authorize(P.DASHBOARD_ADMIN_READ), h((req, res) => {
  res.json({ success: true, data: overviewAnalytics(tenantKey(req)) });
}));

router.get("/finance", authorize(P.REPORTS_FINANCIAL_READ), h((req, res) => {
  const months = Math.min(24, Math.max(3, Number(req.query.months) || 12));
  res.json({ success: true, data: financeAnalytics({ months }) });
}));

export default router;
