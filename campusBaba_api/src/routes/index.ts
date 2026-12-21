import { Router } from "express";
import authRoutes from "./authRoutes";
import studentRoutes from "./studentRoutes";
import parentRoutes from "./parentRoutes";
import teacherRoutes from "./teacherRoutes";
import employeeRoutes from "./employeeRoutes";
import departmentRoutes from "./departmentRoutes";
import courseRoutes from "./courseRoutes";
import classRoomRoutes from "./classRoomRoutes";
import attendanceRoutes from "./attendanceRoutes";
import routineRoutes from "./routineRoutes";
import examRoutes from "./examRoutes";
import paymentRoutes from "./paymentRoutes";
import expenseRoutes from "./expenseRoutes";
import noticeRoutes from "./noticeRoutes";
import analyticsRoutes from "./analyticsRoutes";
import demoRoutes from "./demoRoutes";
import dashboardRoutes from "./dashboardRoutes";
import reportRoutes from "./reportRoutes";
import bdModulesRoutes from "./bdModulesRoutes";
import governanceRoutes from "./governanceRoutes";

import superAdminRoutes from "./superAdminRoutes";
import publicRoutes from "./publicRoutes";
import billingRoutes from "./billingRoutes";
import academicsRoutes from "./academicsRoutes";
import feesRoutes from "./feesRoutes";
import admissionsRoutes from "./admissionsRoutes";
import coachingRoutes from "./coachingRoutes";
import hrRoutes from "./hrRoutes";
import commsRoutes from "./commsRoutes";
import documentsRoutes from "./documentsRoutes";
import importsRoutes from "./importsRoutes";
import operationsRoutes from "./operationsRoutes";
import organizationRoutes from "./organizationRoutes";
import { subscriptionGate } from "../middlewares/subscriptionGate";
import { auditTenantMutations } from "../middlewares/durability";
import { tenantResolver } from "../middlewares/tenantResolver";
import { authenticate, authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";

const router = Router();

// Master DB Routes (Protected inside superAdminRoutes via requireSuperAdmin — Fixes P0-1)
router.use("/superadmin", superAdminRoutes);

// Public self-service onboarding (no tenant context yet)
router.use("/public", publicRoutes);

// Tenant DB Routes (Requires verified tenant Host / Context — Fixes P0-3)
router.use(tenantResolver);
// Expired trial/subscription -> only auth + billing stay reachable (402 otherwise)
router.use(subscriptionGate);
// Every successful tenant write is audited (actor, route, record id, field names).
router.use(auditTenantMutations);

// Auth & Invitations Routes
router.use("/auth", authRoutes);

// Billing & Subscription (org admins; reachable even when expired)
router.use("/billing", authenticate, billingRoutes);

// P0-2 Fix: All Tenant Resource Routes require verified tenant-bound JWT + RBAC Permissions
router.use("/students", authenticate, studentRoutes);
router.use("/parents", authenticate, parentRoutes);
router.use("/teachers", authenticate, teacherRoutes);
router.use("/employees", authenticate, employeeRoutes);
router.use("/departments", authenticate, departmentRoutes);
router.use("/courses", authenticate, courseRoutes);
router.use("/classrooms", authenticate, classRoomRoutes);
router.use("/attendance", authenticate, attendanceRoutes);
router.use("/routines", authenticate, routineRoutes);
router.use("/exams", authenticate, examRoutes);
router.use("/payments", authenticate, paymentRoutes);
router.use(
  "/expenses",
  authenticate,
  authorize(PERMISSIONS.EXPENSES_READ),
  expenseRoutes
);
router.use("/notices", authenticate, noticeRoutes);

// Phase C modules (doc 07 §7)
router.use("/academics", authenticate, academicsRoutes);
router.use("/fees", authenticate, feesRoutes);
router.use("/admissions", authenticate, admissionsRoutes);
router.use("/coaching", authenticate, coachingRoutes);
router.use("/hr", authenticate, hrRoutes);
router.use("/comms", authenticate, commsRoutes);
router.use("/documents", authenticate, documentsRoutes);
router.use("/imports", authenticate, importsRoutes);
router.use("/operations", authenticate, operationsRoutes);
router.use("/org", authenticate, organizationRoutes);
router.use("/dashboard", authenticate, dashboardRoutes);
router.use("/analytics", authenticate, analyticsRoutes);
router.use("/demo", authenticate, demoRoutes);
router.use(
  "/reports",
  authenticate,
  authorize(PERMISSIONS.REPORTS_FINANCIAL_READ),
  reportRoutes
);

// Phase 4 Bangladesh & Cloudflare R2 Storage Modules
router.use("/bd", bdModulesRoutes);

// Centralized Tenant Access Control, RBAC, Feature Flags & Gateway Credentials
router.use("/governance", governanceRoutes);

export default router;
