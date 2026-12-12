import pool from "../config/db.js";
const task_types = ["personal", "professional"];
const isValidId = (id) => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;
function parseFutureDate(value, name) {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: `${name} is not a valid date` };
  }

  if (date <= new Date()) {
    return { ok: false, error: `${name} must be in the future` };
  }

  return { ok: true, value: date.toISOString() };
}
export async function createTask(req, res) {
  try {
    const {
      title,
      priority = 4,
      task_type,
      due_at = null,
      remainder_time = null,
    } = req.body;
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "title not found" });
    }
    if (!task_types.includes(task_type)) {
      return res.status(400).json({
        message: "please choose the choice",
      });
    }

    if (!Number.isInteger(priority) || priority < 1 || priority > 4) {
      return res.status(400).json({
        error: "priority must be between 1,2,3,4",
      });
    }
    const due = parseFutureDate(due_at, "due_date");

    if (!due.ok) {
      return res.status(400).json({ error: due.error });
    }
    const remind = parseFutureDate(remainder_time, "remind_at");

    if (!remind.ok) {
      return res.status(400).json({ error: remind.error });
    }

    if (
      due.value &&
      remind.value &&
      new Date(remind.value) >= new Date(due.value)
    ) {
      return res.status(400).json({
        error: "Reminder time must be before due date",
      });
    }

    const result = await pool.query(
      `INSERT INTO tasks
       (title, task_type, priority, due_at, remind_at, userId)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [title.trim(), task_type, priority, due.value, remind.value, req.userId],
    );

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
    const result = await pool.query(
      `SELECT *,
       (is_completed = FALSE AND due_at IS NOT NULL AND due_at <= NOW()) AS is_overdue
       FROM tasks
       WHERE userId = $1
       ORDER BY is_completed ASC, due_at ASC NULLS LAST, priority ASC, id`,
      [req.userId],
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
      `UPDATE tasks
       SET is_completed = $1
       WHERE id = $2 AND userId = $3
       RETURNING *`,
      [is_completed, id, req.userId],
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
      `DELETE FROM tasks
       WHERE id = $1 AND userId = $2
       RETURNING id`,
      [id, req.userId],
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
