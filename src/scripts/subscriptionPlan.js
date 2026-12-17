import razorpay, { PAYMENTMODE } from "../config/razorpay.js";
import "dotenv/config";
import { randomUUID } from "node:crypto";

export async function subscriptionplan_user({ userId }) {
  if (!userId) {
    throw new Error("User ID is required");
  }
  if (PAYMENTMODE === "mock") {
    return {
      id: `mock_${crypto.randomUUID()}`,
      status: "created",
    };
  }

  if (PAYMENTMODE !== "razorpay") {
    throw new Error("Invalid payment mode");
  }

  const planId = process.env.RAZORPAY_PLAN_ID;
  if (!planId) {
    throw new Error("RAZORPAY_PLAN_ID is not configured");
  }
  try {
    const subscription = await razorpay.subscriptions.create({
      plan_id: planId,
      customer_notify: true,
      quantity: 1,
      total_count: 12,
      notes: {
        product: "lifeos",
        plan_type: "premium",
        user_id: String(userId),
      },
    });
    if (!subscription?.id) {
      throw new Error("Invalid subscription response from Razorpay");
    }
    console.log("Subscription created:", subscription.id);
    return {
      id: subscription.id,
      status: subscription.status,
    };
  } catch (error) {
    console.error("subscription creation failed", error);
  }
}
