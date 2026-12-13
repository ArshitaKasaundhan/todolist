import pg from "pg";
import "dotenv/config";
import { CATAGORIES, PAYMENT_MODE, DIRECTIONS } from "../../../Expense tracker/constants.js";
const { Pool } = pg;
const sqlList = (list) =>
  list.map((item) => `'${String(item).replaceAll("'", "''")}'`).join(", ");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
// it is basic initDb function  which export
export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users(
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL 
    )`);
  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      is_completed BOOLEAN NOT NULL DEFAULT FALSE
    )
  `);
  await pool.query(`
  UPDATE tasks
  SET task_type = 'personal'
  WHERE task_type IS NULL
`);

  await pool.query(`
  ALTER TABLE tasks
  ALTER COLUMN task_type SET DEFAULT 'personal',
  ALTER COLUMN task_type SET NOT NULL
`);
  await pool.query(`
  ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 4
`);
  await pool.query(`
  ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ
`);
  await pool.query(`
  ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS remind_at TIMESTAMPTZ
`);
  
  await pool.query(`
    CREATE TABLE IF NOT EXISTS subscriptions (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      razorpay_subscription_id TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'created',
      current_period_end TIMESTAMPTZ,
      cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
      paid_count INTEGER NOT NULL DEFAULT 0,
      last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS webhook_events(
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL ,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`
  ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS short_url TEXT,
  ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_failed_at TIMESTAMPTZ
`);
  await pool.query(`
  CREATE TABLE IF NOT EXISTS subscription_payments (
    razorpay_payment_id TEXT PRIMARY KEY,
    razorpay_subscription_id TEXT NOT NULL,
    status TEXT NOT NULL,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);
  await pool.query(`
ALTER TABLE subscription_payments
ALTER COLUMN paid_at DROP NOT NULL
`);
  await pool.query(`
ALTER TABLE subscription_payments
ADD COLUMN IF NOT EXISTS error_code TEXT,
ADD COLUMN IF NOT EXISTS error_description TEXT
`);
}

export default pool;
