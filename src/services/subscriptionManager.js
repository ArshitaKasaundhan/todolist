import pool from "../config/db.js";
import { PAYMENTMODE, PLAN } from "../config/razorpay.js";
import { fetchSubscription } from "./payementProvider.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const formatDate = (date) =>
  date.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
  });
export async function loadRow(userId) {
  const result = await pool.query(
    "SELECT * FROM subscriptions where user_id =$1",
    [userId],
  );
  return result.rows[0] ?? null;
}
export async function describeSubscription(row) {
  const now = new Date();
  if (!row) {
    return {
      active: false,
      status: null,
      expires_at: null,
      cancel_at_period_end: false,
      payment_issue: null,
      days_left: 0,
      in_grace_period: false,
      message: null,
      action: "subscribe",
      pay_link: null,
    };
  }
  const end = row.current_period_end ? new Date(row.current_period_end) : null;

  const paidActive = end !== null && end > new Date();
  const graceEnd =
    end !== null && row.status === "pending"
      ? new Date(end.getTime() + PLAN.graceDays * DAY_MS)
      : null;
  const inGrace = !paidActive && graceEnd !== null && graceEnd > new Date();
  const active = paidActive || inGrace;
  const accessEnd = inGrace ? graceEnd : end;
  let paymentIssue = null;
  if (row.status === "pending") paymentIssue = "retrying";
  if (row.status === "halted") paymentIssue = "failed";
  let message = null;
  let action = null;
  if (paymentIssue) {
    action = "update-payment";
    if (active) {
      message =
        `Your last payment failed. Premium stays on until ${formatDate(accessEnd)}. ` +
        (paymentIssue === "retrying"
          ? "We are trying again automatically. "
          : "") +
        "Update your payment method to keep it.";
    } else {
      message =
        "Your last payment failed and Premium is paused. Update your payment method to get it back.";
    }
  } else if (active && row.cancel_at_period_end) {
    message = `Premium will end on ${formatDate(end)}. No more payments will be taken.`;
  } else if (!active) {
    message =
      "Your subscription has ended. Subscribe again to get Premium back.";
    action = "subscribe";
  }
  return {
    active,
    status: row.status,
    expires_at: accessEnd,
    days_left: active ? Math.ceil((accessEnd - now) / DAY_MS) : 0,
    cancel_at_period_end: row.cancel_at_period_end,
    payment_issue: paymentIssue,
    in_grace_period: inGrace,
    message,
    action,
    pay_link: paymentIssue ? (row.short_url ?? null) : null,
  };
}

export async function getSubscription(userId) {
  const row = await loadRow(userId);
  return describeSubscription(row);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isTemporaryDBError = (error) => {
  return [
    "08000",
    "08003",
    "08006",
    "40001",
    "40P01",
    "57P01",
    "57P02",
    "57P03",
  ].includes(error.code);
};

export async function startSubscription(userId, sub) {
  if (!sub?.id || !sub?.status) {
    throw new Error("Invalid subscription details");
  }
  for (let a = 1; a <= 3; a++) {
    try {
      const result = await pool.query(
        `
        INSERT INTO subscriptions
        (user_id, razorpay_subscription_id, status)
        VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO NOTHING
    RETURNING user_id`,
        [userId, sub.id, sub.status],
      );
      if (result.rowCount === 1) {
        return result.rows[0];
      }
      const existing = await loadRow(userId);
      if (existing?.razorpay_subscription_id === sub.id) {
        return existing;
      }
      const error = new Error(
        "Another subscription already exists for this user",
      );

      error.code = "SUBSCRIPTION_EXISTS";
      throw error;
    } catch (error) {
      if (
        error.code === "SUBSCRIPTION_EXISTS" ||
        !isTemporaryDBError(error) ||
        a === 3
      ) {
        throw error;
      }

      console.error(`Database save attempt ${a} failed:`, error.message);

      await wait(500 * 2 ** (a - 1));
    }
  }
}
export async function syncSubscription(userId) {
  const row = await loadRow(userId);
  if (!row || PAYMENTMODE !== "razorpay") {
    return row;
  }
  const syncStartedAt = new Date();
  const remote = await fetchSubscription(row.razorpay_subscription_id);
  let currentPeriodEnd = remote.CurrentEnd ? new Date(remote.CurrentEnd) : null;

  const paidCount = Number(remote.paidCount ?? 0);
  if (!remote.status || !Number.isFinite(paidCount)) {
    throw new Error("Invalid subscription data from Razorpay");
  }
  const result = await pool.query(
    `
    UPDATE subscriptions
    SET status=$2,
    current_period_end=COALESCE($3::timestamptz,current_period_end),
    paid_count=GREATEST(COALESCE(paid_count,0),
    $4::int),
    last_synced_at=NOW(),
    updated_at=NOW()
    WHERE user_id=$1
    AND (
    last_event_at IS NULL
    OR last_event_at <= $5::timestamptz
    )
    RETURNING*`,
    [userId, remote.status, currentPeriodEnd, paidCount, syncStartedAt],
  );
  if (result.rowCount === 0) {
    return await loadRow(userId);
  }
  return result.rows[0];
}
export async function activateAfterPayment(userId) {
  const row = await loadRow(userId);
  if (!row) {
    return null;
  }
  if (PAYMENTMODE === "razorpay") {
    const synced = await syncSubscription(userId);
    if (synced.status !== "active") {
      throw new Error("Subscripion is not active");
    }
    return synced;
  }
  if (PAYMENTMODE !== "mock") {
    throw new Error("Invalid payment mode");
  }

  if (!row.current_period_end) {
    const result = await pool.query(
      `UPDATE subscriptions
        SET status ='active',
        current_period_end=NOW()+($2::int*INTERVAL '1 day'),
        paid_count = paid_count + 1,
        updated_at=NOW()
        WHERE user_id=$1 
        AND current_period_end IS NULL
        RETURNING*`,
      [userId, PLAN.mockMonthDays],
    );
    return result.rows[0] ?? null;
  }

  if (row.status === "pending" || row.status === "halted") {
    const result = await pool.query(
      `
    UPDATE subscriptions 
    SET status ='active',
    current_period_end=GREATEST(current_period_end, NOW())
      + ($2::int * INTERVAL '1 day'),
    paid_count=paid_count+1;
    updated_at=NOW()
    WHERE user_id=$1

  RETURNING*`,
      [userId],
    );
    return result.rows[0] ?? null;
  }
}
export async function markCancelSubscription(userId) {
  await pool.query(
    ` UPDATE subscriptions 
  SET cancel_at_period_end=TRUE,
  updated_at=NOW()
  WHERE user_id=$1`,
    [userId],
  );
}
export async function processWebhook(eventId, event) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      ` INSERT INTO webhook_events (event_id,event_type)
      VALUES($1,$2)
      ON CONFLICT (event_id) DO NOTHING
      RETURNING event_id`,
      [eventId, String(event.event)],
    );
    if (inserted.rowCount === 0) {
      await client.query("ROLLBACK");
      return "duplicate";
    }
    // event ?.payload?.subscription?.entity===event &&  event.payload && event.payload.subscription && event.payload.subscription.entity;
    const entity = event?.payload?.subscription?.entity;
    const payment = event?.payload?.payment?.entity;
    const eventTime = event.created_at
      ? new Date(event.created_at * 1000)
      : new Date();

    if (event.event === "payment.failed" && payment?.id) {
      await client.query(
        `INSERT INTO subscription_payments
    (razorpay_payment_id, razorpay_subscription_id, status,
     paid_at, error_code, error_description)
    VALUES ($1, $2, 'failed', NULL, $3, $4)
    ON CONFLICT (razorpay_payment_id) DO NOTHING`,
        [
          payment.id,
          payment.subscription_id,
          payment.error_code ?? null,
          payment.error_description ?? null,
        ],
      );
      await client.query("COMMIT");
      return "payment_failed_recorded";
    }
    const isSuccessfulPayment =
      event.event === "subscription.charged" ||
      (event.event === "payment.captured" && payment?.subscription_id);
    if (isSuccessfulPayment && payment?.id) {
      const paymentInsert = await client.query(
        `INSERT INTO subscription_payments
         (razorpay_payment_id, razorpay_subscription_id, status,paid_at)
         VALUES ($1, $2, $3,NOW())
         ON CONFLICT (razorpay_payment_id) DO NOTHING
         RETURNING razorpay_payment_id`,
        [
          payment.id,
          payment.subscription_id || entity?.id,
          payment.status || "captured",
        ],
      );
    }
    if (entity?.id) {
      const end = entity.current_end
        ? new Date(entity.current_end * 1000)
        : null;
      const eventTime = event.created_at
        ? new Date(event.created_at * 1000)
        : new Date();

      const result = await client.query(
        `UPDATE subscriptions
         SET
           status = CASE
             WHEN $5::timestamptz >= COALESCE(last_event_at, 'epoch'::timestamptz)
             THEN $2
             ELSE status
           END,
           
           last_failed_at = CASE
             WHEN $5::timestamptz >= COALESCE(last_event_at, 'epoch'::timestamptz)
                  AND $2 IN ('pending', 'halted')
             THEN $5
             ELSE last_failed_at
           END,

           current_period_end = CASE
            WHEN $5::timestamptz >= COALESCE(last_event_at, 'epoch'::timestamptz)
           AND $3::timestamptz IS NOT NULL
           THEN $3
           ELSE current_period_end
           END,

           paid_count = CASE
            WHEN $5::timestamptz >= COALESCE(last_event_at, 'epoch'::timestamptz)
           THEN GREATEST(COALESCE(paid_count, 0), $4::int)
           ELSE paid_count
           END,

           last_event_at = GREATEST(
             COALESCE(last_event_at, 'epoch'::timestamptz),
             $5::timestamptz
           ),

           last_synced_at = NOW(),
           updated_at = NOW()

         WHERE razorpay_subscription_id = $1`,
        [
          entity.id,
          String(entity.status),
          end,
          entity.paid_count ?? 0,
          eventTime,
        ],
      );
      if (result.rowCount === 0) {
        await client.query("ROLLBACK");
        return "subscription_not_found";
      }
    }

    await client.query("COMMIT");
    return "processed";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function reconcileSubscriptions() {
  if (PAYMENTMODE !== "razorpay") {
    return;
  }
  try {
    const due = await pool.query(`
    SELECT user_id FROM subscriptions
    WHERE Status IN('created','pending','authenticated','active')
    AND (status<>'created'OR created_at>NOW()-INTERVAL'2days')
    AND(current_period_end IS NULL or current_period_end<NOW()-INTERVEL'2days')
     AND last_synced_at < NOW() - INTERVAL '6 hours'
       ORDER BY last_synced_at
       LIMIT 50`);
    for (const { user_id } of due.rows) {
      try {
        await syncSubscription(user_id);
      } catch (error) {
        console.error(
          `[SUBSCRIPTION] sync failed for user ${user_id}:`,
          error.message,
        );
      }
    }
  } catch (error) {
    console.error("subscriptions reconcile failed");
  }
}
