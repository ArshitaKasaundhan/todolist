import { Queue } from "bullmq";
import redisConnection from "../config/redis.js";
const notificationCleanupQueue = new Queue("notification-cleanup", {
  connection: redisConnection,
});
notificationCleanupQueue.on("error", (error) => {
  console.error("Notification cleanup queue error:", error);
});
export default notificationCleanupQueue;
