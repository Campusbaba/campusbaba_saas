import { Router } from "express";
import * as attendanceController from "../controllers/attendanceController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createAttendanceSchema, bulkAttendanceSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.ATTENDANCE_MARK), validateRequest(createAttendanceSchema), attendanceController.createAttendance);
router.post("/bulk", authorize(PERMISSIONS.ATTENDANCE_MARK), validateRequest(bulkAttendanceSchema), attendanceController.bulkCreateAttendance);
router.get("/", authorize(PERMISSIONS.ATTENDANCE_READ), attendanceController.getAllAttendance);
router.get("/stats", authorize(PERMISSIONS.ATTENDANCE_READ), attendanceController.getAttendanceStats);
router.get("/classroom/:classRoomId", authorize(PERMISSIONS.ATTENDANCE_READ), attendanceController.getAttendanceByClassRoom);
router.put("/:id", authorize(PERMISSIONS.ATTENDANCE_MARK), attendanceController.updateAttendance);
router.delete("/:id", authorize(PERMISSIONS.ATTENDANCE_EDIT), attendanceController.deleteAttendance);

export default router;
