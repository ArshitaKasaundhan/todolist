import razorpay from "../config/razorpay.js";
import { PAYMENTMODE, PLAN } from "../config/constants.js";

import {
  cancelSubscription,
  verifySignature,
  mockPay,
} from "../services/payementProvider.js";
import { subscriptionplan_user } from "../scripts/subscriptionPlan.js";

import {
  markCancelSubscription,
  getSubscription,
  loadRow,
  startSubscription,
  activateAfterPayment,
} from "../services/subscriptionManager.js";

export async function getMe(req, res) {
  try {
    const sub = await getSubscription(req.userId);
    res.json(sub);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "INTERNAL SERVER ERROR" });
  }
}

export async function checkout(req, res) {
  const planId = process.env.RAZORPAY_PLAN_ID;
  try {
    if (PAYMENTMODE == "razorpay " && !planId) {
      return res.status(500).json({
        error: "RAZORPAY PLAN_id is not set",
      });
    }
    const current = await getSubscription(req.userId);
    if (current.active) {
      return res.status(409).json({
        error: "you already have an active plan",
      });
    }
    const sub = await subscriptionplan_user({
      userId: req.userId,
    });
    await startSubscription(req.userId, sub);
    return res.status(201).json({
      mode: PAYMENTMODE,
      subscription_id: sub.id,
      key_id: PAYMENTMODE === "razorpay" ? process.env.RAZORPAY_KEY_ID : null,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "subscription failed not start",
    });
  }
}

export async function verify(req, res) {
  try {
    const { razorpay_payment_id, razorpay_signature } = req.body || {};
    if (
      typeof razorpay_payment_id !== "string" ||
      razorpay_payment_id !== "string"
    ) {
      return res.status(400).json({
        error: "IDS are required",
      });
    }
    const row = loadRow(req.userId);
    if (!row) {
      return res.status(404).json({
        error: "SORRY please do the subcription first",
      });
    }
    const isvalid = verifySignature(
      row.razorpay_subscription_id,
      razorpay_payment_id,
      razorpay_signature,
    );
    if (!isvalid) {
      return res.status(400).json({
        error: "payement verfication failed",
      });
    }
    await activateAfterPayment(req.userId);
    return res.json(201)({
      message: "premium created successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Internal server error",
    });
  }
}

export async function cancel(req, res) {
  try {
    const row = loadRow(req.userId);
    const current = await getSubscription(req.userId);
    if (!row || !current.active) {
      return res.status(400).json({
        error: "No active plans",
      });
    }
    if (row.cancel_at_period_end) {
      return res.status(400).json({
        error: "Cancelation already Requested",
      });
    }
    await cancelSubscription(row.razorpay_subscription_id);
    await markCancelSubscription(req.userId);
    req.json({
      message:
        "Cancellation requested. Premium stays active until the period ends.",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "INTERNAL SERVER ERROR",
    });
  }
}

export function premiumCheck(req, res) {
  res.json({
    message: "You have an active premium plan",
  });
}

export async function devPay(req, res) {
  try {
    if (PAYMENTMODE !== "mock") {
      return res.status(403).json({
        error: "Mock payment is disabled",
      });
    }

    const row = await loadRow(req.userId);

    if (!row) {
      return res.status(404).json({
        error: "Start checkout first",
      });
    }

    res.json(mockPay(row.razorpay_subscription_id));
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Internal server error",
    });
  }
}
