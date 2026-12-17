import { Router } from "express";
import * as expenseController from "../controllers/expenseController";
import { authorize } from "../middlewares/authMiddleware";
import { PERMISSIONS } from "../domain/rbac/Permissions";
import { validateRequest } from "../middlewares/validateRequest";
import { createExpenseSchema, updateExpenseSchema } from "../validators";

// Every route declares its permission (enforced in CI by scripts/check-route-authz.ts).
const router = Router();

router.post("/", authorize(PERMISSIONS.EXPENSES_WRITE), validateRequest(createExpenseSchema), expenseController.createExpense);
router.get("/", authorize(PERMISSIONS.EXPENSES_READ), expenseController.getAllExpenses);
router.get("/stats", authorize(PERMISSIONS.EXPENSES_READ), expenseController.getExpenseStats);
router.get("/:id", authorize(PERMISSIONS.EXPENSES_READ), expenseController.getExpenseById);
router.put("/:id", authorize(PERMISSIONS.EXPENSES_WRITE), validateRequest(updateExpenseSchema), expenseController.updateExpense);
router.delete("/:id", authorize(PERMISSIONS.EXPENSES_APPROVE), expenseController.deleteExpense);

export default router;
