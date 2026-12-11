// import postgre and dotenv file for env
import pg from "pg";
import "dotenv/config";
// take Pool class from pg packets
import { CATAGORIES, PAYMENT_MODE, DIRECTIONS } from "./constants.js";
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
  await pool.query(
    `CREATE TABLE IF NOT EXISTS expenses(
     id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     category TEXT NOT NULL CHECK(category IN(${sqlList(CATAGORIES)})),
     amount NUMERIC(12,2) NOT NULL CHECK(amount>0),
     payement_mode TEXT NOT NULL CHECK(payement_mode IN(${sqlList(PAYMENT_MODE)})),
     note TEXT,
     CREATED_AT TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  );
  await pool.query(
    `CREATE TABLE IF NOT EXISTS loans(
id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
name TEXT NOT NULL,
friend_name TEXT NOT NULL,
directions TEXT NOT NULL CHECK(directions IN(${sqlList(DIRECTIONS)})),
amount NUMERIC(12,2) NOT NULL CHECK(amount>0),
amount_paid NUMERIC(12,2) NOT NULL ,
loan_date DATE NOT NULL,
note TEXT,
created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`,
  );
  await pool.query(`
  CREATE TABLE IF NOT EXISTS upcoming_expenses(
  ID INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN(${sqlList(CATAGORIES)})),
  amount NUMERIC(12,2) NOT NULL  CHECK(amount>0),
  due_date DATE NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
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
ALTER TABLE subscription_payments,
ALTER COLUMN paid_at DROP NOT NULL
`);
  await pool.query(`
ALTER TABLE subscription_payments,
ADD COLUMN IF NOT EXISTS error_code TEXT,
ADD COLUMN IF NOT EXISTS error_description TEXT
`);
}

export default pool;
