import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createSubTask,
  getSubTasks,
  updateSubTask,
  deleteSubTask,
} from "../controllers/p_p_subtasks.js";
const router = express.Router();
router.use(requireAuth);

router.post("/personal/tasks/:tasksId/subtasks", createSubTask);
router.get("/personal/tasks/:tasksId/subtasks", getSubTasks);
router.patch("/personal/subtasks/:id", updateSubTask);
router.delete("/personal/subtasks/:id", deleteSubTask);

export default router;
