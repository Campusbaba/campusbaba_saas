import { Router } from "express";
import * as routineController from "../controllers/routineController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createRoutineSchema, updateRoutineSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(createRoutineSchema), routineController.createRoutine);
router.get("/", authorize(PERMISSIONS.ACADEMICS_READ), routineController.getAllRoutines);
router.get("/classroom/:classRoomId", authorize(PERMISSIONS.ACADEMICS_READ), routineController.getRoutineByClassRoom);
router.get("/teacher/:teacherId", authorize(PERMISSIONS.ACADEMICS_READ), routineController.getRoutineByTeacher);
router.get("/:id", authorize(PERMISSIONS.ACADEMICS_READ), routineController.getRoutineById);
router.put("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), validateRequest(updateRoutineSchema), routineController.updateRoutine);
router.delete("/:id", authorize(PERMISSIONS.ACADEMICS_WRITE), routineController.deleteRoutine);

export default router;
