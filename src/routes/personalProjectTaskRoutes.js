import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createTask,
  getTasks,
  updateTask,
  deleteTask,
} from "../controllers/personal_projects_tasks.js";
const router = express.Router();
router.use(requireAuth);

router.post("/sections/:sectionId/tasks", createTask);
router.get("/sections/:sectionId/tasks", getTasks);
router.patch("/tasks/:id", updateTask);
router.delete("/tasks/:id", deleteTask);

export default router;
