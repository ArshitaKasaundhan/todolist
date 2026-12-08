import razorpay from "../config/razorpay.js";

export async function subscriptionplan_user({ userId }) {
  try {
    const subscription = await razorpay.subscriptions.create({
      plan_id: process.env.RAZORPAY_PLAN_ID,
      customer_notify: true,
      quantity: 1,
      total_count: 12,
      notes: {
        product: "lifeos",
        plan_type: "premium",
        user_id: String(userId),
      },
    });
    console.log("Subscription created:", subscription.id);
    return {
      id: subscription.id,
      status: subscription.status,
    };
  } catch (error) {
    console.error("subscription creation failed");
  }
}
