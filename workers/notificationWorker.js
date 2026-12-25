import { Worker } from "bullmq";
import redisConnection from "../config/redis.js";
import { cleanupOldNotifications } from "../src/services/notificationCleanup.js";
const notificationCleanupWorker = new Worker(
  "notification-cleanup",
  async (job) => {
    const deletedCount = await cleanupOldNotifications();
    console.log(`[CLEANUP WORKER] Job: ${job.id} | Deleted: ${deletedCount}`);
    return { deletedCount };
  },
  {
    connection: redisConnection,
    concurrency: 1,
  },
);

notificationCleanupWorker.on("completed", (job) => {
  console.log(`Cleanup job completed: ${job.id}`);
});

notificationCleanupWorker.on("failed", (job, error) => {
  console.error(`[CLEANUP FAILED] Job: ${job?.id} | ${error.message}`);
});

export default notificationCleanupWorker;
