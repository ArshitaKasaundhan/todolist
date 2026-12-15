import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createSubTask,
  getSubTasks,
  updateSubTask,
  deleteSubTask,
} from "../controllers/personal_project_subtasks.js";
const router = express.Router();
router.use(requireAuth);

router.post("/tasks/:tasksId/subtasks", createSubTask);
router.get("/tasks/:tasksId/subtasks", getSubTasks);
router.patch("/subtasks/:id", updateSubTask);
router.delete("/subtasks/:id", deleteSubTask);

export default router;
