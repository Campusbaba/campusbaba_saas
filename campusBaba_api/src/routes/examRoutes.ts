import { Router } from "express";
import * as examController from "../controllers/examController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createExamSchema, updateExamSchema, createExamMarkSchema, updateExamMarkSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/marks", authorize(PERMISSIONS.MARKS_EVALUATE), validateRequest(createExamMarkSchema), examController.createExamMark);
router.get("/marks", authorize(PERMISSIONS.MARKS_READ), examController.getAllExamMarks);
router.get("/marks/classroom/:classRoomId", authorize(PERMISSIONS.MARKS_READ), examController.getExamMarksByClassRoom);
router.get("/marks/student/:studentId", authorize(PERMISSIONS.MARKS_READ), examController.getStudentExamResults);
router.get("/marks/:id", authorize(PERMISSIONS.MARKS_READ), examController.getExamMarkById);
router.put("/marks/:id", authorize(PERMISSIONS.MARKS_EVALUATE), validateRequest(updateExamMarkSchema), examController.updateExamMark);
router.delete("/marks/:id", authorize(PERMISSIONS.MARKS_EDIT_PUBLISHED), examController.deleteExamMark);
router.post("/:id/workflow", authorize(PERMISSIONS.EXAMS_READ), examController.transitionExamResult);
router.post("/", authorize(PERMISSIONS.EXAMS_WRITE), validateRequest(createExamSchema), examController.createExam);
router.get("/", authorize(PERMISSIONS.EXAMS_READ), examController.getAllExams);
router.get("/classroom/:classRoomId", authorize(PERMISSIONS.EXAMS_READ), examController.getExamsByClassRoom);
router.get("/:id", authorize(PERMISSIONS.EXAMS_READ), examController.getExamById);
router.put("/:id", authorize(PERMISSIONS.EXAMS_WRITE), validateRequest(updateExamSchema), examController.updateExam);
router.delete("/:id", authorize(PERMISSIONS.EXAMS_WRITE), examController.deleteExam);

export default router;
