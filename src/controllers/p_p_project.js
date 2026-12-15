import pool from "../config/db.js";
const isValidId = (id) => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;

export async function createSections(req, res) {
  try {
    const { projectId } = req.params;
    const { name, priority = 0 } = req.body;
    if (!isValidId(projectId)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name not found" });
    }

    if (!Number.isInteger(position) || position < 1 || position > 4) {
      return res.status(400).json({
        error: "position must be between 1,2,3,4",
      });
    }
    
    const result = await pool.query(
      `INSERT INTO personal_project_sections
       (project_id,name)
       SELECT s.id, $2, $3, $4, $5, $6
       FROM personal_project_sections s
       JOIN personal_projects p ON p.id = s.project_id
       WHERE s.id = $1 AND p.user_id = $7
       RETURNING *`,
      [
        sectionId,
        title.trim(),
        description,
        priority,
        due.value,
        remind.value,
        req.user_id,
      ],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Section not found or you do not have access to this project",
      });
    }
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

export async function getTasks(req, res) {
  try {
    const { sectionId } = req.params;

    if (!isValidId(sectionId)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    const result = await pool.query(
      `SELECT t.*,
       (
         t.is_completed = FALSE
         AND t.due_at IS NOT NULL
         AND t.due_at <= NOW()
       ) AS is_overdue
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE s.id = $1 AND p.user_id = $2
       ORDER BY t.is_completed ASC,
                t.due_at ASC NULLS LAST,
                t.priority ASC,
                t.id`,
      [sectionId, req.user_id],
    );

    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

export async function updateTask(req, res) {
  try {
    const { id } = req.params;
    const { is_completed } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ error: "Invalid task ID" });
    }

    if (typeof is_completed !== "boolean") {
      return res.status(400).json({
        error: "Invalid completion status",
      });
    }

    const result = await pool.query(
      `UPDATE personal_project_tasks t
       SET is_completed = $1,
           updated_at = NOW()
       FROM personal_project_sections s
       JOIN personal_projects p ON p.id = s.project_id
       WHERE t.id = $2
         AND t.section_id = s.id
         AND p.user_id = $3
       RETURNING t.*`,
      [is_completed, id, req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Task not found",
      });
    }

    return res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
export async function deleteTask(req, res) {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        error: "Invalid task ID",
      });
    }

    const result = await pool.query(
      `DELETE FROM personal_project_tasks t
       USING personal_project_sections s,
             personal_projects p
       WHERE t.id = $1
         AND t.section_id = s.id
         AND s.project_id = p.id
         AND p.user_id = $2
       RETURNING t.id`,
      [id, req.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Task not found",
      });
    }

    return res.status(200).json({
      message: "Task deleted successfully",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
