import { Router } from "express";
import * as parentController from "../controllers/parentController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createParentSchema, updateParentSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.PARENTS_WRITE), validateRequest(createParentSchema), parentController.createParent);
router.get("/", authorize(PERMISSIONS.PARENTS_READ), parentController.getAllParents);
router.get("/:id", authorize(PERMISSIONS.PARENTS_READ), parentController.getParentById);
router.get("/:id/children", authorize(PERMISSIONS.PARENTS_READ), parentController.getParentChildren);
router.put("/:id", authorize(PERMISSIONS.PARENTS_WRITE), validateRequest(updateParentSchema), parentController.updateParent);
router.delete("/:id", authorize(PERMISSIONS.PARENTS_DELETE), parentController.deleteParent);

export default router;
