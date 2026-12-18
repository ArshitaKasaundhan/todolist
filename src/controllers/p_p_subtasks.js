import pool from "../config/db.js";
const isValidId = (id) => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;

export async function createSubTask(req, res) {
  try {
    const { taskId } = req.params;
    const { title, position } = req.body;
    if (!isValidId(taskId)) {
      return res.status(400).json({ error: "Invalid task ID" });
    }
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "title not found" });
    }

    const result = await pool.query(
      `INSERT INTO personal_project_subtasks
       (task_id,title,position)
       SELECT t.id, $2,
              COALESCE(
                (SELECT MAX(st.position) + 1
                 FROM personal_project_subtasks st
                 WHERE st.task_id = t.id),
                0
              )
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id=t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE t.id = $1 AND user_id = $3
       RETURNING *`,
      [taskId, title.trim(), req.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "subtasks not found or you do not have access to this project",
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

export async function getSubTasks(req, res) {
  try {
    const { taskId } = req.params;

    if (!isValidId(taskId)) {
      return res.status(400).json({ error: "Invalid task ID" });
    }
    const result = await pool.query(
      `SELECT st.*,
         (st.is_completed = FALSE)AS is_pending
       FROM personal_project_subtasks st
       JOIN personal_project_tasks t ON t.id=st.task_id
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE s.id = $1 AND p.user_id = $2
       ORDER BY st.is_completed ASC,
                st.position ASC,
                st.id`,
      [taskId, req.user_id],
    );

    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

export async function updateSubTask(req, res) {
  try {
    const { id } = req.params;
    const { is_completed } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ error: "Invalid task ID" });
    }

    const ownership = await pool.query(
      `SELECT st.id
       FROM personal_project_subtasks st
       JOIN personal_project_tasks t ON t.id=st.task_id
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE st.id = $1 AND p.user_id = $2`,
      [id, req.user_id],
    );
    if (ownership.rowCount === 0) {
      return res.status(404).json({
        error: "Task not found",
      });
    }
    if (typeof is_completed !== "boolean") {
      return res.status(400).json({
        error: "Invalid completion status",
      });
    }
    const result = await pool.query(
      `UPDATE personal_project_subtasks st
       SET is_completed = $1
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id=t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE st.id = $2
       AND st.task_id=t.id
         AND t.section_id = s.id
         AND p.user_id = $3
       RETURNING st.*`,
      [is_completed, id, req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "SubTask not found",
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
export async function deleteSubTask(req, res) {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        error: "Invalid task ID",
      });
    }

    const result = await pool.query(
      `DELETE FROM personal_project_subtasks st
       USING personal_project_tasks t,
        personal_project_sections s,
             personal_projects p
       WHERE st.id = $1
       AND st.task_id=t.id
         AND t.section_id = s.id
         AND s.project_id = p.id
         AND p.user_id = $2
       RETURNING st.id`,
      [id, req.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "SubTask not found",
      });
    }

    return res.status(200).json({
      message: "SubTask deleted successfully",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
