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
const port = process.env.PORT || 3000;

async function startServer() {
  try {
    await initDb();
    await connectRedis();
    await import("./workers/reminderWorker.js");
    app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  } catch (error) {
    console.error("Database initialization failed:", error);
    process.exit(1);
  }
}

startServer();
