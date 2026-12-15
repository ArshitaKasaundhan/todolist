import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import pool, { initDb } from "./src/config/db.js";
import connectRedis from "./src/config/redis.js";
import authRoutes from "./src/routes/authRoutes.js";
import personalProjectTaskRoutes from "./src/routes/personalProjectTaskRoutes.js";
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
app.use("/api", personalProjectTaskRoutes);

const port = process.env.PORT || 3000;

async function startServer() {
  try {
    await initDb();
    await connectRedis();
    app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  } catch (error) {
    console.error("Database initialization failed:", error);
    process.exit(1);
  }
}

startServer();
