import { Router } from "express";
import {
  getPublicPlans,
  checkSubdomain,
  getPublicTenantInfo,
  signupOrganization,
} from "../controllers/publicController";
import { rateLimit } from "../middlewares/authMiddleware";

const router = Router();

router.get("/plans", getPublicPlans);
router.get("/tenant/:slug", getPublicTenantInfo);
router.get(
  "/check-subdomain/:slug",
  rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: "pub_slug" }),
  checkSubdomain
);
router.post(
  "/signup",
  rateLimit({ windowSeconds: 3600, maxRequests: 10, keyPrefix: "pub_signup" }),
  signupOrganization
);

export default router;
