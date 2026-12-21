import { Router } from "express";
import {
  getPublicPlans,
  checkSubdomain,
  getPublicTenantInfo,
  signupOrganization,
  sendSignupOtp,
} from "../controllers/publicController";
import { rateLimit } from "../middlewares/authMiddleware";
import { getAdmissionForm, submitAdmission } from "../controllers/publicAdmissionsController";
import { verifyIssuedDocument } from "../controllers/publicDocumentsController";
import { paymentCallback, paymentIpn } from "../controllers/publicPaymentsController";

const router = Router();

router.get("/plans", getPublicPlans);
router.get("/tenant/:slug", getPublicTenantInfo);
router.get(
  "/check-subdomain/:slug",
  rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: "pub_slug" }),
  checkSubdomain
);
router.post(
  "/signup/send-otp",
  rateLimit({ windowSeconds: 3600, maxRequests: 5, keyPrefix: "pub_signup_otp" }),
  sendSignupOtp
);
router.post(
  "/signup",
  rateLimit({ windowSeconds: 3600, maxRequests: 10, keyPrefix: "pub_signup" }),
  signupOrganization
);

// Public admission enquiry form (per institution)
router.get(
  "/admissions/:slug",
  rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: "pub_adm_form" }),
  getAdmissionForm
);
router.post(
  "/admissions/:slug",
  rateLimit({ windowSeconds: 3600, maxRequests: 10, keyPrefix: "pub_adm_submit" }),
  submitAdmission
);

// Public verification of an issued certificate / testimonial (QR code target)
router.get(
  "/verify/:token",
  rateLimit({ windowSeconds: 60, maxRequests: 30, keyPrefix: "pub_doc_verify" }),
  verifyIssuedDocument
);

// Online fee payment: gateway return (browser) and IPN (server-to-server). Verified with the gateway.
const payLimiter = rateLimit({ windowSeconds: 60, maxRequests: 60, keyPrefix: "pub_pay_cb" });
router.get("/payments/:gateway/callback", payLimiter, paymentCallback);
router.post("/payments/:gateway/callback", payLimiter, paymentCallback);
router.post("/payments/:gateway/ipn", payLimiter, paymentIpn);

export default router;
