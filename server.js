import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import pool, { initDb } from "./src/config/db.js";
import connectRedis from "./src/config/redis.js";
import authRoutes from "./src/routes/authRoutes.js";
import p_p_projects from "./src/routes/p_p_projectroutes.js";
import p_p_sections from "./src/routes/p_p_sectionroutes.js";
import p_p_taskroute from "./src/routes/p_p_taskroute.js";
import p_p_subtasks from "./src/routes/p_p_subtasksroutes.js";
import { requireAuth } from "./src/middleware/auth.js";
import subscriptionRoutes from "./src/routes/subscriptionRoutes.js";
import { razorpayWebhook } from "./src/controllers/subscriptionControllers.js";
import notificationRoutes from "./src/routes/notificationRoutes.js";
import notificationCleanupQueue from "./queues/notificationQueues.js";
import { cleanupOldNotifications } from "./src/services/notificationCleanup.js";
const app = express();
app.use(cookieParser());
app.post(
  "/webhooks/razorpay",
  express.raw({ type: "application/json", limit: "1mb" }),
  razorpayWebhook,
);
app.use(express.json());

app.use(express.static("public"));

app.use("/auth", authRoutes);
app.use("/subscriptions", requireAuth, subscriptionRoutes);
app.use("/api", p_p_projects);
app.use("/api", p_p_sections);
app.use("/api", p_p_taskroute);
app.use("/api", p_p_subtasks);
app.use("/api/notifications", notificationRoutes);
if (process.env.NODE_ENV !== "production") {
  app.post("/__test/notifications/cleanup", requireAuth, async (req, res) => {
    try {
      const deletedCount = await cleanupOldNotifications();

      return res.status(200).json({
        success: true,
        message: "Notification cleanup completed",
        deleted_count: deletedCount,
      });
    } catch (error) {
      console.error("Cleanup test error:", error);
      return res.status(500).json({
        success: false,
        message: "Cleanup failed",
      });
    }
  });
}
const port = process.env.PORT || 3000;
let server;
let reminderWorker;
let reminderQueueEvents;
let notificationCleanupWorker;
async function startServer() {
  try {
    await initDb();
    await connectRedis();
    await notificationCleanupQueue.upsertJobScheduler(
      "notification-cleanup-daily",
      {
        every: 24 * 60 * 60 * 1000,
      },
      {
        name: "cleanup-old-notification",
        data: {},
        opts: {
          removeOnComplete: true,
          removeOnFail: {
            age: 24 * 3600,
            count: 1000,
          },
        },
      },
    );
    console.log("Daily notification cleanup scheduled");
    const cleanupWorkerModule = await import("./workers/notificationWorker.js");
    notificationCleanupWorker = cleanupWorkerModule.default;

    const workerModule = await import("./workers/reminderWorker.js");
    reminderWorker = workerModule.default;
    const queueEventsModule = await import("./queues/reminderQueueEvent.js");
    server = app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  } catch (error) {
    console.error("Database initialization failed:", error);
    process.exit(1);
  }
}

startServer();
async function shutdown(signal) {
  console.log(`${signal} recived.Shutting down.....`);
  reminderQueueEvents = queueEventsModule.default;
  if (server) {
    server.close(async () => {
      console.log("HTTP server closed");
      if (reminderWorker) {
        try {
          await reminderWorker.close();
          console.log("BullMQ worker closed");
        } catch (error) {
          console.error("REMAINDER WORKER", error);
        }
      }
      if (reminderQueueEvents) {
        await reminderQueueEvents.close();
        console.log("BullMQ QueueEvents closed");
      }
      try {
        await pool.end();
        console.log("Database pool closed");
      } catch (error) {
        console.error("DATABASE ERROR", error);
      }

      process.exit(0);
    });
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
