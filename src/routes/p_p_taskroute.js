import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createTask,
  getTasks,
  updateTask,
  deleteTask,
  searchTasks,
} from "../controllers/p_p_tasks.js";
const router = express.Router();
router.use(requireAuth);

router.post("/personal/sections/:sectionId/tasks", createTask);
router.get("/personal/sections/:sectionId/tasks", getTasks);
router.patch("/personal/tasks/:id", updateTask);
router.delete("/personal/tasks/:id", deleteTask);
router.get("/personal/tasks/search", requireAuth, searchTasks);
export default router;
