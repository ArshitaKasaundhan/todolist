import crypto from "crypto";
import "dotenv/config";
import Razorpay, { PAYMENTMODE } from "../config/razorpay.js";
import { randomUUID } from "node:crypto";
const MODE = PAYMENTMODE;
if (process.env.NODE_ENV === "production" && MODE !== "razorpay") {
  throw new Error("PAYMENT_MODE must be razorpay in production");
}
let razorpay = null;
if (MODE === "razorpay") {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay API credentials are missing");
  }
  //   const { default: Razorpay } = await import("razorpay");
  //   razorpay = new Razorpay({
  //     key_id: RAZORPAY_KEY_ID,
  //     key_secret: RAZORPAY_KEY_SECRET,
  //   });
}
const secret =
  MODE === "razorpay"
    ? process.env.RAZORPAY_KEY_ID
    : process.env.RAZORPAY_KEY_SECRET;
if (!secret || secret.length < 16) {
  throw new error("RAZORPAY credentials are required");
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableAPIError(error) {
  const status = Number(error.statusCode);

  return (
    status === 429 ||
    status >= 500 ||
    ["ETIMEDOUT", "ECONNRESET", "ECONNABORTED", "EAI_AGAIN"].includes(
      error.code,
    )
  );
}
async function retryAPIRequest(request) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (!isRetryableAPIError(error) || attempt === 3) {
        throw error;
      }

      console.error(`Razorpay API retry ${attempt}:`, error.message);

      await wait(500 * 2 ** (attempt - 1));
    }
  }
}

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
  if (PAYMENTMODE != "razorpay") {
    throw new Error("Subscription MODE  is required");
  }
  const subscription = await retryAPIRequest(() =>
    razorpay.subscriptions.fetch(subscriptionId),
  );
  return {
    id: subscription.id,
    status: subscription.status,
    CurrentStart: subscription.current_start
      ? new Date(subscription.current_start * 1000)
      : new Date(),
    CurrentEnd: subscription?.current_end
      ? new Date(subscription.current_end * 1000)
      : new Date(),
    paidCount: Number(subscription.paid_count ?? 0),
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
  const received = Buffer.from(signature, "hex");
  return (
    received.length === expected.length &&
    crypto.timingSafeEqual(received, expected)
  );
}
export function mockPay(subscriptionId) {
  if (!subscriptionId) {
    throw new Error("Subscription ID is required");
  }

  return {
    id: `mock_pay_${randomUUID()}`,
    subscription_id: subscriptionId,
    status: "captured",
    method: "mock",
  };
}
