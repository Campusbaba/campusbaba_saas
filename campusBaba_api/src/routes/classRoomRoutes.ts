import { Router } from "express";
import * as classRoomController from "../controllers/classRoomController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createClassRoomSchema, updateClassRoomSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(createClassRoomSchema), classRoomController.createClassRoom);
router.get("/", authorize(PERMISSIONS.ACADEMICS_READ), classRoomController.getAllClassRooms);
router.get("/teacher/:teacherId", authorize(PERMISSIONS.ACADEMICS_READ), classRoomController.getClassRoomsByTeacher);
router.get("/:id", authorize(PERMISSIONS.ACADEMICS_READ), classRoomController.getClassRoomById);
router.get("/:id/students", authorize(PERMISSIONS.STUDENTS_READ), classRoomController.getClassRoomStudents);
router.put("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(updateClassRoomSchema), classRoomController.updateClassRoom);
router.delete("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), classRoomController.deleteClassRoom);

export default router;
