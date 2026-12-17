import razorpay from "../config/razorpay.js";
import { PAYMENTMODE, PLAN } from "../config/razorpay.js";
import crypto from "node:crypto";
import {
  cancelSubscription,
  verifySignature,
  verifyWebhookSignature,
  mockPay,
} from "../services/payementProvider.js";
import { subscriptionplan_user } from "../scripts/subscriptionPlan.js";

import {
  markCancelSubscription,
  getSubscription,
  loadRow,
  startSubscription,
  syncSubscription,
  activateAfterPayment,
  processWebhook,
  reconcileSubscriptions,
} from "../services/subscriptionManager.js";

export async function getMe(req, res) {
  try {
    const sub = await getSubscription(req.user_id);
    res.json(sub);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "INTERNAL SERVER ERROR" });
  }
}

export async function checkout(req, res) {
  const planId = process.env.RAZORPAY_PLAN_ID;
  try {
    if (PAYMENTMODE == "razorpay" && !planId) {
      return res.status(500).json({
        error: "RAZORPAY PLAN_id is not set",
      });
    }
    const userId = req.user_id;
    const current = await getSubscription(userId);
    if (current.active) {
      return res.status(409).json({
        error: "you already have an active plan",
      });
    }
    const existing = await loadRow(userId);

    if (existing?.status === "created") {
      return res.status(200).json({
        mode: PAYMENTMODE,
        subscription_id: existing.razorpay_subscription_id,
        key_id: PAYMENTMODE === "razorpay" ? process.env.RAZORPAY_KEY_ID : null,
        message: "Continuing existing checkout",
      });
    }

    let sub;
    try {
      sub = await subscriptionplan_user({
        userId: req.user_id,
      });
    } catch (error) {
      console.error("Razorpay creation failed", error);
      return res.status(502).json({
        message: "Unable to create subscription with payment provider",
      });
    }
    try {
      await startSubscription(req.user_id, sub);
    } catch (error) {
      console.error(
        "[CREATION] Razorpay subscription created but not save",
        error,
      );
      return res.status(500).json({
        error: "Subscription was created but could not be saved.",
        message: "Please contact support before trying again.",
      });
    }
    return res.status(201).json({
      mode: PAYMENTMODE,
      subscription_id: sub.id,
      key_id: PAYMENTMODE === "razorpay" ? process.env.RAZORPAY_KEY_ID : null,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "subscription failed not start",
      details: error.message,
    });
  }
}

export async function verify(req, res) {
  try {
    const { razorpay_payment_id, razorpay_signature } = req.body || {};
    if (
      typeof razorpay_payment_id !== "string" ||
      typeof razorpay_signature !== "string" ||
      !razorpay_payment_id.trim() ||
      !razorpay_signature.trim()
    ) {
      return res.status(400).json({
        error: "IDS are required",
      });
    }
    const row = await loadRow(req.user_id);
    if (!row) {
      return res.status(404).json({
        error: "SORRY please do the subcription first",
      });
    }
    if (PAYMENTMODE === "mock") {
      const expectedSignature = crypto
        .createHmac("sha256", process.env.MOCK_PAYMENT_SECRET)
        .update(`${razorpay_payment_id}|${row.razorpay_subscription_id}`)
        .digest("hex");

      const isValid =
        typeof razorpay_signature === "string" &&
        crypto.timingSafeEqual(
          Buffer.from(expectedSignature, "hex"),
          Buffer.from(razorpay_signature, "hex"),
        );

      if (!isValid) {
        return res.status(400).json({
          error: "Mock payment verification failed",
        });
      }

      await activateAfterPayment(req.user_id);

      return res.status(200).json({
        message: "Mock payment verified successfully",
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
    await activateAfterPayment(req.user_id);
    return res.status(201).json({
      message: "Premium activate successfully",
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
    const row = await loadRow(req.user_id);
    const current = await getSubscription(req.user_id);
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
    await markCancelSubscription(req.user_id);
    res.json({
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
    const userId = req.user_id;
    const row = await loadRow(userId);
    if (!row) {
      return res.status(404).json({
        error: "Start checkout first",
      });
    }
    const payment = mockPay(row.razorpay_subscription_id);
    const activated = await activateAfterPayment(userId);
    const subscription = await getSubscription(userId);
    return res.status(200).json({
      payment,
      activated,
      subscription,
    });
  } catch (error) {
    console.error("[MOCK PAYMENT ERROR]", error);

    return res.status(500).json({
      error: "Mock payment failed",
      details: error.message,
    });
  }
}

export async function razorpayWebhook(req, res) {
  const webhookSecret = process.env.MOCK_WEBHOOK_SECRET;
  console.log("MODE:", PAYMENTMODE);
  console.log("MOCK SECRET LOADED:", Boolean(process.env.MOCK_WEBHOOK_SECRET));
  console.log("BODY IS BUFFER:", Buffer.isBuffer(req.body));
  try {
    if (!Buffer.isBuffer(req.body)) return res.status(415).end();
    if (!webhookSecret) {
      console.error("[WEBHOOK] MOCK_WEBHOOK_SECRET is missing");
      return res.status(500).end();
    }

    if (!verifyWebhookSignature(req.body, req.get("X-Razorpay-Signature"))) {
      return res.status(400).json({ error: "Invalid Signature" });
    }
    let event;
    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON" });
    }
    const eventId =
      req.get("razorpay-event-id") ||
      crypto.createHash("sha256").update(req.body).digest("hex");
    const outcome = await processWebhook(eventId, event);
    console.log(`[WEBHOOK] ${event.event} ${outcome}`);
    return res.status(200).json({ status: outcome });
  } catch (error) {
    console.error("[WEBHOOK] failed:", error);
    res.status(500).end();
  }
}
