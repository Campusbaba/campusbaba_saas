import { Router } from "express";
import * as departmentController from "../controllers/departmentController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createDepartmentSchema, updateDepartmentSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(createDepartmentSchema), departmentController.createDepartment);
router.get("/", authorize(PERMISSIONS.ACADEMICS_READ), departmentController.getAllDepartments);
router.get("/:id", authorize(PERMISSIONS.ACADEMICS_READ), departmentController.getDepartmentById);
router.put("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(updateDepartmentSchema), departmentController.updateDepartment);
router.delete("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), departmentController.deleteDepartment);

export default router;
