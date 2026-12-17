import crypto from "crypto";
import "dotenv/config";
import razorpay, { PAYMENTMODE } from "../config/razorpay.js";
import { randomUUID } from "node:crypto";
const MODE = PAYMENTMODE;
if (process.env.NODE_ENV === "production" && MODE !== "razorpay") {
  throw new Error("PAYMENT_MODE must be razorpay in production");
}
if (MODE === "razorpay") {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay API credentials are missing");
  }
}
const secret =
  MODE === "razorpay" ? process.env.RAZORPAY_KEY_SECRET?.trim() : null;
if (MODE === "razorpay" && (!secret || secret.length < 16)) {
  throw new Error("RAZORPAY credentials are required");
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
    throw new Error("sorry credentials are missing");
  }
  return crypto
    .createHmac("sha256", secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");
}

export function verifySignature(subscriptionId, paymentId, signature) {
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
    Razorpay.subscriptions.fetch(subscriptionId),
  );
  return {
    id: subscription.id,
    status: subscription.status,
    CurrentStart: subscription.current_start
      ? new Date(subscription.current_start * 1000)
      : null,
    CurrentEnd: subscription?.current_end
      ? new Date(subscription.current_end * 1000)
      : null,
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
    const result = await retryAPIRequest(() =>
      razorpay.subscriptions.cancel(subscriptionId, {
        cancel_at_cycle_end: cancelAtCycleEnd,
      }),
    );
    return {
      id: result.id,
      status: result.status,
    };
  }
  if (MODE === "mock") {
    return {
      id: subscriptionId,
      status: "cancelled",
    };
  }

  throw new Error("Invalid payment mode");
}

export function verifyWebhookSignature(rawBody, signature) {
  const webhookSecret =
    MODE === "razorpay"
      ? process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
      : MODE === "mock"
        ? process.env.MOCK_WEBHOOK_SECRET?.trim()
        : null;
  if (!webhookSecret) {
    return false;
  }
  if (!Buffer.isBuffer(rawBody)) {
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
