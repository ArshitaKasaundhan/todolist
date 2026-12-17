import dotenv from "dotenv";
import Razorpay from "razorpay";
import { fileURLToPath } from "node:url";

const envPath = fileURLToPath(new URL("../../.env", import.meta.url));

dotenv.config({ path: envPath });

export const PAYMENTMODE = process.env.PAYMENT_MODE;

if (process.env.NODE_ENV === "production" && PAYMENTMODE !== "razorpay") {
  throw new Error("Production requires Razorpay payment mode");
}

let razorpay = null;

if (PAYMENTMODE === "razorpay") {
  const key_id = process.env.RAZORPAY_KEY_ID?.trim();
  const key_secret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!key_id || !key_secret) {
    throw new Error("Razorpay credentials are missing");
  }

  razorpay = new Razorpay({ key_id, key_secret });
}

export const PLAN = {
  mockMonthDays: 30,
  graceDays: 3,
};

export default razorpay;
