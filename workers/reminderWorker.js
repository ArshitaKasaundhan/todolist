import { Worker } from "bullmq";
import pool from "../src/config/db.js";
import redisConnection from "../config/redis.js";
const reminderWorker = new Worker(
  "task-reminders",
  async (job) => {
    const { taskId } = job.data;
    const result = await pool.query(
      ` SELECT t.id, t.title, t.remind_at
FROM personal_project_tasks t
JOIN personal_project_sections s ON s.id = t.section_id
JOIN personal_projects p ON p.id = s.project_id
WHERE t.id = $1
  AND t.is_completed = FALSE
  AND t.remind_at IS NOT NULL
  AND t.remind_at <= NOW()`,
      [taskId],
    );
    if (result.rowCount === 0) {
      return;
    }
    const task = result.rows[0];
    console.log(`[REMINDER DUE] Task: ${task.title} | ID: ${task.id}`);
  },
  {
    connection: redisConnection,
    concurrency: 3,
    maxStalledCount: 1,
  },
);
reminderWorker.on("completed", (job) => {
  console.log(`Reminder job completed: ${job.id}`);
});

reminderWorker.on("failed", (job, error) => {
  console.error(
    `[${new Date().toISOString()}]`,
    `Attempt: ${job?.attemptsMade}`,
    `Job: ${job?.id}`,
    error.message,
  );
});

export default reminderWorker;
