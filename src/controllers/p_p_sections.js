import pool from "../config/db.js";
const isValidId = (id) => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;

export async function createSection(req, res) {
  try {
    const { projectId } = req.params;
    const { name } = req.body;
    if (!isValidId(projectId)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name not found" });
    }

    const result = await pool.query(
      `INSERT INTO personal_project_sections 
      (project_id, name, position)
      SELECT p.id, $2,
      COALESCE(
  (SELECT MAX(position) + 1
   FROM personal_project_sections
   WHERE project_id = p.id),
  0)
       FROM personal_projects p
       WHERE p.id = $1 AND p.user_id = $3
    RETURNING*`,
      [projectId, name.trim(), req.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "project not found or you do not have access to this project",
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

export async function getSection(req, res) {
  try {
    const { projectId } = req.params;

    if (!isValidId(projectId)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    const result = await pool.query(
      `SELECT s.*
       FROM personal_project_sections s
       JOIN personal_projects p ON p.id = s.project_id
       WHERE s.project_id = $1 AND p.user_id = $2
       ORDER BY s.position ASC, s.id ASC`,
      [projectId, req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Section not found",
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

export async function updateSection(req, res) {
  try {
    const { id } = req.params;
    const { name } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }

    const result = await pool.query(
      `UPDATE personal_project_sections s
       SET name = $1
       FROM personal_projects p
       WHERE s.id = $2
         AND s.project_id = p.id
         AND p.user_id = $3
       RETURNING s.*`,
      [name.trim(), id, req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Section not found",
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
export async function deleteSection(req, res) {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        error: "Invalid Section ID",
      });
    }

    const result = await pool.query(
      `DELETE FROM personal_project_sections s
       USING personal_projects p
       WHERE s.id = $1
         AND s.project_id = p.id
         AND p.user_id = $2
       RETURNING s.id`,
      [id, req.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Section not found",
      });
    }

    return res.status(200).json({
      message: "Section deleted successfully",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
export async function reorderSection(req, res) {
  const client = await pool.connect();
  try {
    const { projectId } = req.params;
    const { sectionIds } = req.body;
    if (!isValidId(projectId)) {
      return res.status(400).json({ error: "ProjectId doesnot exist" });
    }
    if (
      !Array.isArray(sectionIds) ||
      !sectionIds.every(isValidId) ||
      new Set(sectionIds).size != sectionIds.length
    ) {
      return res.status(400).json({
        error: "Invalid ids ",
      });
    }
    await client.query("BEGIN");
    const project = await pool.query(
      `
      SELECT id 
             FROM personal_projects
      WHERE id=$1 AND user_id=$2
      FOR UPDATE `,
      [projectId, req.user_id],
    );
    if (project.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Project not found " });
    }
    const existing = await pool.query(
      `
      SELECT id
      FROM personal_project_sections
      WHERE project_id=$1
      ORDER BY position,id`,
      [projectId],
    );
    if (existing.rowCount == 0) {
      return res.status(404).json({ error: "Sections are missing" });
    }
    const existingIds = existing.rows.map((row) => String(row.id));
    const requiredIds = sectionIds.map(String);
    if (
      existingIds.length !== requiredIds.length ||
      !existingIds.every((id) => requiredIds.includes(id))
    ) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error:
          "Section IDs must include all sections of this project exactly once",
      });
    }
    for (const [index, sectionId] of sectionIds.entries()) {
      await pool.query(
        ` UPDATE personal_project_sections
         SET position = $1
         WHERE id = $2 AND project_id = $3
        `,
        [index, sectionId, projectId],
      );
    }
    await client.query("COMMIT");

    return res.status(200).json({
      message: "Sections reordered successfully",
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    return res.status(500).json({ error: "Internal server error" });
  } finally {
    client.release();
  }
}
