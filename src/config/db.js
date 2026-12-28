import pg from "pg";
import "dotenv/config";
const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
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
  ALTER TABLE users
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0
`);
  await pool.query(`
  CREATE TABLE IF NOT EXISTS personal_projects (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    priority INTEGER NOT NULL DEFAULT 4
      CHECK (priority BETWEEN 1 AND 4),
    status TEXT NOT NULL DEFAULT 'active'
      CHECK (status IN ('active', 'completed', 'archived')),
    deadline TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);

  await pool.query(`
  CREATE TABLE IF NOT EXISTS personal_project_sections (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id INTEGER NOT NULL
      REFERENCES personal_projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);
  await pool.query(`
  CREATE TABLE IF NOT EXISTS personal_project_tasks (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    section_id INTEGER NOT NULL
      REFERENCES personal_project_sections(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    priority INTEGER NOT NULL DEFAULT 4
      CHECK (priority BETWEEN 1 AND 4),
    due_at TIMESTAMPTZ,
    remind_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);

  await pool.query(`
  CREATE TABLE IF NOT EXISTS personal_project_subtasks (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id INTEGER NOT NULL
      REFERENCES personal_project_tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);
  await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_personal_projects_user
  ON personal_projects(user_id)
`);

  await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_personal_sections_project
  ON personal_project_sections(project_id)
`);

  await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_personal_tasks_section
  ON personal_project_tasks(section_id)
`);

  await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_personal_subtasks_task
  ON personal_project_subtasks(task_id)
`);
  await pool.query(`
    ALTER TABLE personal_project_tasks
    ADD COLUMN IF NOT EXISTS recurrence_type TEXT,
    ADD COLUMN IF NOT EXISTS recurrence_interval INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS recurrence_mode TEXT
    CHECK (
      recurrence_mode IS NULL
      OR recurrence_mode IN ('scheduled', 'completion')
    ),
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS task_completion_history (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      task_id INTEGER REFERENCES personal_project_tasks(id)
        ON DELETE SET NULL,
      task_title TEXT NOT NULL,
      previous_due_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ NOT NULL,
      next_due_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_task_history_task
    ON task_completion_history(task_id, completed_at DESC)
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
  await pool.query(`
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id INTEGER NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,
    task_id INTEGER
    REFERENCES personal_project_tasks(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ
  )
`);
  await pool.query(`
  ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS remind_at TIMESTAMPTZ
`);
  await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at DESC)
`);

  await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON notifications(user_id, created_at DESC)
  WHERE is_read = FALSE
`);
  await pool.query(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_task_remind
  ON notifications(task_id, remind_at)
  WHERE task_id IS NOT NULL
    AND remind_at IS NOT NULL
`);
}
export default pool;
