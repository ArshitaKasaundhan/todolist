import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createTask,
  getTasks,
  updateTask,
  deleteTask,
  searchTasks,
  getOverdueTasks,
  getTaskStats,
  getUpcomingTasks,
  getRemainderTasks,
} from "../controllers/p_p_tasks.js";
const router = express.Router();
router.use(requireAuth);

router.post("/personal/sections/:sectionId/tasks", createTask);
router.get("/personal/sections/:sectionId/tasks", getTasks);
router.get("/personal/tasks/search", requireAuth, searchTasks);
router.get("/personal/tasks/overdue", requireAuth, getOverdueTasks);
router.get("/personal/tasks/stats", getTaskStats);
router.get("/personal/tasks/upcoming", getUpcomingTasks);
router.get("/personal/tasks/reminders", getRemainderTasks);
router.patch("/personal/tasks/:id", updateTask);
router.delete("/personal/tasks/:id", deleteTask);

export default router;
