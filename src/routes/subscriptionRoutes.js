import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { createsubscription } from "../controllers/subscriptioncontrollers.js";
import { PAYMENTMODE } from "../config/razorpay.js";
import {
  verify,
  cancel,
  checkout,
  getMe,
  premiumCheck,
  devPay,
} from "../controllers/subscriptioncontrollers.js";
import { requirePremium } from "../middleware/requirePremium.js";
const router = express.Router();
router.get("/me", getMe);
router.post("/checkout", checkout);
router.post("/cancel", cancel);
router.post("/verify", verify);
router.get("/premium-check", requirePremium, premiumCheck);
if (PAYMENTMODE === "mock") {
  router.post("/devpay", devPay);
}
export default router;
