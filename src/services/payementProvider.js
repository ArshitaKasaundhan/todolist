import { error } from "console";
import crypto from "crypto";
import "dotenv/config";
import Razorpay from "../config/razorpay.js";
const MODE = process.env.PAYMENTMODE === "razorpay" ? "razorpay" : "mock";
if (process.env.NODE_ENV === "production" && MODE !== "razorpay") {
  throw new Error("PAYMENT_MODE must be razorpay in production");
}
let razorpay = null;
if (MODE === "razorpay") {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay API credentials are missing");
  }
  const { default: Razorpay } = await import("razorpay");
  razorpay = new Razorpay({
    key_id: RAZORPAY_KEY_ID,
    key_secret: RAZORPAY_KEY_SECRET,
  });
}
const secret =
  MODE === "razorpay"
    ? process.env.RAZORPAY_KEY_ID
    : process.env.RAZORPAY_KEY_SECRET;
if (!secret || secret.length < 16) {
  throw new error("RAZORPAY credentials are required");
}
export const paymentMode = MODE;

function sign(subscriptionId, paymentId) {
  if (!subscriptionId || !paymentId) {
    throw new error("sorry credentials are missing");
  }
  return crypto
    .createHmac("sha256", secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");
}
export function verifySignature(
  subscriptionId,
  paymentId,
  //generate during the payement
  signature,
) {
  if (!subscriptionId || !paymentId || !signature) {
    return false;
  }
  const expected = Buffer.from(sign(subscriptionId, paymentId), "hex");
  const received = Buffer.from(String(signature), "hex");
  return (
    expected.length === received.length &&
    expected.length > 0 &&
    crypto.timingSafeEqual(expected, received)
  );
}
export async function fetchSubscription(subscriptionId) {
  if (!subscriptionId) {
    throw new Error("Subscription id is required");
  }
  if (MODE != "Razorpay") {
    throw new error("Subscription MODE  is required");
  }
  const subscription = await razorpay.subscriptions.fetch(subscriptionId);
  return {
    id: subscription.id,
    status: subscription.status,
    CurrentStart: subscription.current_start
      ? new Date(subscription.current_start * 1000)
      : new Date(),
    CurrentEnd: subscription?.current_end
      ? new Date(subscription.current_end * 1000)
      : new Date(currentStart.getTime() + PLAN_DAYS * 24 * 60 * 60 * 1000),
    paidCount: subscription.paid_count ?? 0,
  };
}
export async function cancelSubscription(
  subscriptionId,
  cancelAtCycleEnd = true,
) {
  if (!subscriptionId) {
    throw new Error("Subscription ID is required");
  }

  if (MODE === "razorpay") {
    const result = await razorpay.subscriptions.cancel(subscriptionId, {
      cancel_at_cycle_end: cancelAtCycleEnd,
    });

    return {
      id: result.id,
      status: result.status,
    };
  }
  return {
    id: subscriptionId,
    status: "cancelled",
  };
}
export function verifyWebhookSignature(rawBody, signature) {
  if (!webhookSecret) {
    return false;
  }
  if (typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest();
  const received = Buffer.from(signature, hex);
  return (
    received.length === expected.length &&
    crypto.timingSafeEqual(received, expected)
  );
}
