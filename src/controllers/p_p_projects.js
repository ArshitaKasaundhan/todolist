import pool from "../config/db.js";
const isValidId = (id) => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;

export async function createProject(req, res) {
  try {
    const {
      name,
      description = null,
      priority = 4,
      status = "active",
      deadline = null,
    } = req.body;
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: " Project Name not found" });
    }
    if (description !== null && description === "string") {
      return res.status(400).json({ error: " Project description not found" });
    }
    if (!Number.isInteger(priority) || priority < 1 || priority > 4) {
      return res.status(400).json({
        error: "priority must be between 1,2,3,4",
      });
    }
    const validstatus = ["active", "completed", "archived"];
    if (!validstatus.includes(status)) {
      return res.status(400).json({
        error: "Invalid project status",
      });
    }
    let parseddealine = null;
    if (deadline !== null) {
      if (deadline === "string" || Number.isNaN(Date.parse(deadline))) {
        return res.status(400).json({
          error: "Invalid deadline",
        });
      }
      parseddealine = new Date(deadline).toISOString();
    }
    const result = await pool.query(
      `INSERT INTO personal_projects
       (user_id,name,description,priority,status, deadline)
       values($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [req.user_id, name.trim(), description, priority, status, parseddealine],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "User not found or you do not have access.",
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

export async function getProject(req, res) {
  try {
    const result = await pool.query(
      `SELECT*
       FROM personal_projects
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC `,
      [req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "User not found ",
      });
    }
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
export async function getSingleProject(req, res) {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({
        error: "Invalid project ID",
      });
    }
    const result = await pool.query(
      `
        SELECT*
         FROM personal_projects
        WHERE id =$1 and user_id =$2
       `,
      [id, req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Project not found",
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
export async function updateProject(req, res) {
  try {
    const { id } = req.params;
    const { name, status, deadline, description, priority } = req.body;
    const updates = [];
    const values = [];
    let index = 1;

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          error: "Invalid project name",
        });
      }
      updates.push(`name = $${index++}`);
      values.push(name.trim());
    }
    if (description !== undefined) {
      if (description !== null && typeof description !== "string") {
        return res.status(400).json({
          error: "Invalid description",
        });
      }
      updates.push(`description = $${index++}`);
      values.push(description?.trim() || null);
    }
    if (priority !== undefined) {
      if (!Number.isInteger(priority) || priority < 1 || priority > 4) {
        return res.status(400).json({
          error: "Priority must be between 1 and 4",
        });
      }
      updates.push(`priority = $${index++}`);
      values.push(priority);
    }
    if (status !== undefined) {
      const validStatuses = ["active", "completed", "archived"];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({
          error: "Invalid project status",
        });
      }
      updates.push(`status = $${index++}`);
      values.push(status);
    }
    if (deadline !== undefined) {
      let parsedDeadline = null;
      if (deadline !== null) {
        if (
          typeof deadline !== "string" ||
          Number.isNaN(Date.parse(deadline))
        ) {
          return res.status(400).json({
            error: "Invalid deadline",
          });
        }
        parsedDeadline = new Date(deadline).toISOString();
      }
      updates.push(`deadline = $${index++}`);
      values.push(parsedDeadline);
    }
    if (updates.length === 0) {
      return res.status(400).json({
        error: "At least one field is required",
      });
    }
    updates.push("updated_at = NOW()");
    values.push(id);
    values.push(req.user_id);
    const result = await pool.query(
      `UPDATE personal_projects
       SET ${updates.join(", ")}
       WHERE id = $${index++} AND user_id = $${index}
       RETURNING *`,
      values,
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Project not found",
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

export async function deleteProject(req, res) {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        error: "Invalid Project ID",
      });
    }

    const result = await pool.query(
      `DELETE FROM personal_projects
       WHERE id=$1 AND user_id=$2
       RETURNING *`,
      [id, req.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Task not found",
      });
    }

    return res.status(200).json({
      message: "Project deleted successfully",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
