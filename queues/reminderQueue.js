import { Queue } from "bullmq";
import redisConnection from "../config/redis.js";

const reminderQueue = new Queue("task-reminders", {
  connection: redisConnection,
});

reminderQueue.on("error", (error) => {
  console.error("Reminder queue error:", error);
});

export default reminderQueue;
