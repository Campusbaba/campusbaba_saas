import { Router } from "express";
import * as employeeController from "../controllers/employeeController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createEmployeeSchema, updateEmployeeSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.EMPLOYEES_WRITE), validateRequest(createEmployeeSchema), employeeController.createEmployee);
router.get("/", authorize(PERMISSIONS.EMPLOYEES_READ), employeeController.getAllEmployees);
router.get("/stats", authorize(PERMISSIONS.EMPLOYEES_READ), employeeController.getEmployeeStats);
router.get("/:id", authorize(PERMISSIONS.EMPLOYEES_READ), employeeController.getEmployeeById);
router.put("/:id", authorize(PERMISSIONS.EMPLOYEES_WRITE), validateRequest(updateEmployeeSchema), employeeController.updateEmployee);
router.delete("/:id", authorize(PERMISSIONS.EMPLOYEES_DELETE), employeeController.deleteEmployee);

export default router;
