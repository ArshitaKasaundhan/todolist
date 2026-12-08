import dotenv from "dotenv";
import Razorpay from "razorpay";
import { fileURLToPath } from "node:url";
const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
dotenv.config({ path: envPath });
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID?.trim(),
  key_secret: process.env.RAZORPAY_KEY_SECRET?.trim(),
});
export const PAYMENTMODE = process.env.PAYMENT_MODE;
export const PLAN = {
  mockMonthDays: 30,
};
export default razorpay;
