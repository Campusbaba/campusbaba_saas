import { Router } from "express";
import * as noticeController from "../controllers/noticeController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createNoticeSchema, updateNoticeSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.NOTICES_WRITE), validateRequest(createNoticeSchema), noticeController.createNotice);
router.get("/teacher/:teacherId", authorize(PERMISSIONS.NOTICES_READ), noticeController.getNoticesByTeacherId);
router.get("/", authorize(PERMISSIONS.NOTICES_READ), noticeController.getAllNotices);
router.get("/active", authorize(PERMISSIONS.NOTICES_READ), noticeController.getActiveNotices);
router.get("/:id", authorize(PERMISSIONS.NOTICES_READ), noticeController.getNoticeById);
router.put("/:id", authorize(PERMISSIONS.NOTICES_WRITE), validateRequest(updateNoticeSchema), noticeController.updateNotice);
router.delete("/:id", authorize(PERMISSIONS.NOTICES_WRITE), noticeController.deleteNotice);

export default router;
