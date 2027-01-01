import express from "express";
import {
  getNotifications,
  markNotificationAsRead,
  getUnreadCount,
} from "../controllers/notification.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

router.get("/", requireAuth, getNotifications);
router.patch("/:id/read", requireAuth, markNotificationAsRead);
router.get("/unread-count", requireAuth, getUnreadCount);
export default router;
