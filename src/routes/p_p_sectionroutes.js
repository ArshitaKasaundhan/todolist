import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  createSection,
  getSection,
  updateSection,
  deleteSection,
  reorderSection,
} from "../controllers/p_p_sections.js";
const router = express.Router();
router.use(requireAuth);

router.post("/personal/projects/:projectId/sections", createSection);
router.get("/personal/projects/:projectId/sections", getSection);
router.patch("/personal/sections/:id", updateSection);
router.delete("/personal/sections/:id", deleteSection);
router.patch("/personal/projects/:projectId/sections/reorder", reorderSection);

export default router;
