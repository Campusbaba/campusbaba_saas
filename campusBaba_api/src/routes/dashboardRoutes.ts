import { Router } from "express";
import * as dashboardController from "../controllers/dashboardController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.get("/stats", authorize(PERMISSIONS.DASHBOARD_ADMIN_READ), dashboardController.getDashboardStats);
router.get("/student-enrollment-ratio", authorize(PERMISSIONS.DASHBOARD_ADMIN_READ), dashboardController.getStudentEnrollmentRatio);
router.get("/active-student-ratio", authorize(PERMISSIONS.DASHBOARD_ADMIN_READ), dashboardController.getActiveStudentRatio);
router.get("/attendance-ratio", authorize(PERMISSIONS.DASHBOARD_ADMIN_READ), dashboardController.getAttendanceRatio);
router.get("/payment-table", authorize(PERMISSIONS.DASHBOARD_ADMIN_READ), dashboardController.getPaymentTable);
router.get("/todays-schedule", authorize(PERMISSIONS.ACADEMICS_READ), dashboardController.getTodaysSchedule);

export default router;
