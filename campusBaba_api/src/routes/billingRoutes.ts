import { Router } from "express";
import { getOverview, submitPayment } from "../controllers/billingController";

const router = Router();

router.get("/overview", getOverview);
router.post("/payments", submitPayment);

export default router;
