import { Router } from "express";
import * as courseController from "../controllers/courseController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createCourseSchema, updateCourseSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(createCourseSchema), courseController.createCourse);
router.get("/", authorize(PERMISSIONS.ACADEMICS_READ), courseController.getAllCourses);
router.get("/:id", authorize(PERMISSIONS.ACADEMICS_READ), courseController.getCourseById);
router.put("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(updateCourseSchema), courseController.updateCourse);
router.delete("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), courseController.deleteCourse);

export default router;
