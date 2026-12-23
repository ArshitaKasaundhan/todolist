import { QueueEvents } from "bullmq";
import redisConnection from "../config/redis.js";
const reminderQueueEvents = new QueueEvents("task-reminders", {
  connection: redisConnection,
});
reminderQueueEvents.on("completed", ({ jobId }) => {
  console.log(`[QUEUE EVENT] Job completed: ${jobId}`);
});
reminderQueueEvents.on("completed", ({ jobId, failedReason }) => {
  console.log(`[QUEUE EVENT] Job failed: ${jobId}`);
  console.log(`Reason: ${failedReason}`);
});
export default reminderQueueEvents;
