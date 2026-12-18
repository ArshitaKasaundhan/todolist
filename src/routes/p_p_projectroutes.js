import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createProject,
  getProject,
  updateProject,
  deleteProject,
  getSingleProject,
} from "../controllers/p_p_projects.js";
const router = express.Router();
router.use(requireAuth);

router.post("/personal/projects", createProject);
router.get("/personal/projects", getProject);
router.patch("/personal/projects/:id", updateProject);
router.delete("/personal/projects/:id", deleteProject);
router.get("/personal/projects/:id", getSingleProject);

export default router;
