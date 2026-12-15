import dotenv from "dotenv";
import Razorpay from "razorpay";
import { fileURLToPath } from "node:url";
import { error } from "node:console";

const envPath = fileURLToPath(new URL("../../.env", import.meta.url));

dotenv.config({ path: envPath });

export const PAYMENTMODE = process.env.PAYMENT_MODE;

if (process.env.NODE_ENV === "production" && PAYMENTMODE !== "razorpay") {
  throw new error("Production requires Razorpay payment mode");
}

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID?.trim(),
  key_secret: process.env.RAZORPAY_KEY_SECRET?.trim(),
});

export const PLAN = {
  mockMonthDays: 30,
};

export default razorpay;
