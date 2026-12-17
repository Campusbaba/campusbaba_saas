import { Router } from "express";
import { getOverview, submitPayment } from "../controllers/billingController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";

// The organisation's own SaaS subscription: owner/admin only (never students, parents or teachers).
const router = Router();

router.get("/overview", authorize(PERMISSIONS.BILLING_SUBSCRIPTION_MANAGE), getOverview);
router.post("/payments", authorize(PERMISSIONS.BILLING_SUBSCRIPTION_MANAGE), submitPayment);

export default router;
