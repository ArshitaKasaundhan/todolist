// IN LIVE MODE WE CAN GENERATE PLAN IN THE TERMINAL
import razorpay from "../config/razorpay.js";
import "dotenv/config";
async function subscriptionplan() {
  try {
    const plan = await razorpay.plans.create({
      period: "monthly",
      interval: 1,
      item: {
        name: "LIFE-OS",
        amount: 19900,
        currency: "INR",
        description: "Monthly premium plan",
      },
      notes: {
        product: "LifeOS",
        plan_type: "premium",
      },
    });
    console.log("Plan created successfully!");
    console.log("Plan ID:", plan.id);
  } catch (error) {
    console.log("failed creation plan", error);
  }
}
subscriptionplan();
