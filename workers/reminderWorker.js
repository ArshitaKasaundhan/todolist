import { Worker } from "bullmq";
import pool from "../src/config/db.js";
import redisConnection from "../config/redis.js";
const reminderWorker = new Worker(
  "task-reminders",
  async (job) => {
    const { taskId } = job.data;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await pool.query(
        ` SELECT t.id, t.title, t.remind_at,p.user_id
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
        await client.query("COMMIT");
        return;
      }

      const task = result.rows[0];
      const notifications = await pool.query(
        `INSERT into notifications
      (user_id,task_id,title,message,remind_at)
     VALUES ($1, $2, $3, $4, $5)
   ON CONFLICT (task_id, remind_at)
   WHERE task_id IS NOT NULL AND remind_at IS NOT NULL
   DO NOTHING
   RETURNING id`,
        [
          task.user_id,
          task.id,
          "Task Reminder",
          `Your task ${task.title} is due`,
          task.remind_at,
        ],
      );
      if (notifications.rowCount > 0) {
        console.log(
          `[NOTIFICATION CREATED] ${task.title} | User: ${task.user_id}`,
        );
      } else {
        console.log(`[DUPLICATE PREVENTED] Task: ${task.id}`);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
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
