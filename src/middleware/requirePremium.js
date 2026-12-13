import { getSubscription } from "../services/subscriptionManager.js";
export async function requirePremium(req, res, next) {
  try {
    const result = await getSubscription(req.user_id);
    if (!result.active) {
      return res.status(403).json({
        error: "Premium sucription required",
      });
    }
    next();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "INTERNALL SERVER ERROR" });
  }
}
