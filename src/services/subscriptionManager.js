import pool from "../config/db.js";
import { PAYMENT_MODE, PLAN } from "../config/razorpay.js";
import { cancelSubscription } from "./payementProvider.js";
import { fetchSubscription } from "./paymentProvider.js";
const DAY_MS = 24 * 60 * 60 * 1000;
export async function loadRow(userId) {
  const result = await pool.query(
    "SELECT *FROM subscriptions where user_id =$1",
    [userId],
  );
  return result.rows[0] ?? null;
}
export async function getSubscription(userId) {
  const row = await loadRow(userId);
  if (!row) {
    return {
      active: false,
      status: none,
      expires_at: null,
      cancel_at_period_end: false,
      day_left: 0,
    };
  }
  const end = row.current_period_end ? new Date(current_period_end) : null;
  const active = end !== null && end > new Date();
  return {
    active,
    status: row.status,
    expires_at: end,
    day_left: active ? Math.ceil((end.getTime() - Date.now()) / DAY_MS) : 0,
    cancel_at_period_end: row.cancel_at_period_end,
  };
}
export async function startSubscription(userId, sub) {
  await pool.query(
    `
        INSERT INTO subscriptions
        (user_id, razorpay_subscription_id, status)
        VALUES ($1, $2, $3)
          ON CONFLICT (user_id) DO UPDATE
     SET razorpay_subscription_id = EXCLUDED.razorpay_subscription_id,
         status = EXCLUDED.status,
         current_period_end = NULL,
         cancel_at_period_end = FALSE,
         paid_count = 0,
         last_synced_at = NOW(),
         updated_at = NOW()
        `,
    [userId, sub.id, sub.status],
  );
}
export async function syncSubscrption(userId) {
  const row = await loadRow(userId);
  if (!row || PAYMENT_MODE !== "razorpay") {
    return row;
  }
  const remote = await fetchSubscription(row.razorpay_subcription_id);
  const result = await pool.query(
    `
    UPDATE subscriptions
    SET status=$2
    current_period_end=COALESCE($3,current_period_end)
    paid_count=$4
    last_synced_at=NOW(),
    update_at=NOW()
    WHERE user_id=$1
    RETURNING*`,
    [userId, remote.status, remote.currentEnd, remote.paidCount],
  );
  return result.rows[0];
}
export async function activateAfterPayment(userId) {
  if (PAYMENT_MODE === "razorpay") {
    const row = await syncSubscrption(userId);
    if (row && !row.current_period_end) {
      await pool.query(
        `UPDATE subscriptions
        SET current_period_end=NOW()+INTERVAL'28 days',
        updated_at=NOW(),

        WHERE user_id=$1 
        AND current_period_end IS NULL
        `,
        [userId],
      );
    }
    return;
  }
  await pool.query(
    `
    UPDATE subscriptions 
    SET status ='active',
    current_period_end=NOW()+INTERVAL '28 days',
    paid_count=1;
    updated_at=NOW(:
    WHERE user_id=$1
    AND current_period_end is NULL
  `,
    [userId],
  );
}
export async function markCancelSubscription(userId) {
  await pool.query(
    `
  UPDATE subcriptions,
  SET cancel_at_period_end=TRUE<
  updated_at=NOW(),
  WHERE user_id=$1`,
    [userId],
  );
}
