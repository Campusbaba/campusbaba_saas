import { Router } from "express";
import * as teacherController from "../controllers/teacherController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createTeacherSchema, updateTeacherSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.TEACHERS_WRITE), validateRequest(createTeacherSchema), teacherController.createTeacher);
router.get("/", authorize(PERMISSIONS.TEACHERS_READ), teacherController.getAllTeachers);
router.get("/stats", authorize(PERMISSIONS.EMPLOYEES_READ), teacherController.getTeacherStats);
router.get("/:id", authorize(PERMISSIONS.TEACHERS_READ), teacherController.getTeacherById);
router.put("/:id", authorize(PERMISSIONS.TEACHERS_WRITE), validateRequest(updateTeacherSchema), teacherController.updateTeacher);
router.delete("/:id", authorize(PERMISSIONS.TEACHERS_DELETE), teacherController.deleteTeacher);

export default router;
