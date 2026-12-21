import { Router } from "express";
import * as reportController from "../controllers/reportController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.get("/income", authorize(PERMISSIONS.REPORTS_FINANCIAL_READ), reportController.getIncomeReport);
router.get("/expense", authorize(PERMISSIONS.REPORTS_FINANCIAL_READ), reportController.getExpenseReport);
router.get("/business-projection", authorize(PERMISSIONS.REPORTS_FINANCIAL_READ), reportController.getBusinessProjection);
router.get("/profit-loss", authorize(PERMISSIONS.REPORTS_FINANCIAL_READ), reportController.getProfitLossReport);

export default router;
