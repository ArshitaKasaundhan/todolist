import pool from "../config/db.js";
import {
  scheduleTaskReminder,
  removeTaskReminder,
} from "../services/reminderJobs.js";
import { calculateNextDueDate } from "../utils/recurrence.js";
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
    const { sectionId } = req.params;
    const {
      title,
      description = null,
      priority = 4,
      due_at = null,
      remind_at = null,
      recurrence_type,
      recurrence_interval = 1,
      recurrence_mode = "completion",
    } = req.body;
    if (!isValidId(sectionId)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "title not found" });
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
    const remind = parseFutureDate(remind_at, "remind_at");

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
    if (
      recurrence_type !== undefined &&
      !["daily", "weekly", "monthly"].includes(recurrence_type)
    ) {
      return res.status(400).json({
        error: "Invalid recurrence type",
      });
    }

    if (!Number.isInteger(recurrence_interval) || recurrence_interval < 1) {
      return res.status(400).json({
        error: "Invalid recurrence interval",
      });
    }

    if (!["scheduled", "completion"].includes(recurrence_mode)) {
      return res.status(400).json({
        error: "Invalid recurrence mode",
      });
    }

    if (recurrence_type && !due_at) {
      return res.status(400).json({
        error: "Due date is required for recurring tasks",
      });
    }
    const result = await pool.query(
      `INSERT INTO personal_project_tasks
       (section_id,title,description,priority, due_at, remind_at,recurrence_type,recurrence_interval,recurrence_mode)
       SELECT s.id, $2, $3, $4, $5, $6,$7,$8,$9
       FROM personal_project_sections s
       JOIN personal_projects p ON p.id = s.project_id
       WHERE s.id = $1 AND p.user_id = $10
       RETURNING *`,
      [
        sectionId,
        title.trim(),
        description,
        priority,
        due.value,
        remind.value,
        recurrence_type || null,
        recurrence_interval,
        recurrence_type ? recurrence_mode : null,
        req.user_id,
      ],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Section not found or you do not have access to this project",
      });
    }
    await scheduleTaskReminder(result.rows[0]);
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
    const {
      is_completed,
      priority,
      sort,
      order,
      limit = "10",
      page = "1",
    } = req.query;
    if (!isValidId(sectionId)) {
      return res.status(400).json({ error: "Invalid section ID" });
    }
    if (
      is_completed !== undefined &&
      !["true", "false"].includes(is_completed)
    ) {
      return res.status(400).json({
        error: "Invalid completion filter",
      });
    }
    if (priority !== undefined && !["1", "2", "3", "4"].includes(priority)) {
      return res.status(400).json({
        error: "Invalid priority",
      });
    }
    const allowedSort = ["due_at", "priority", "created_at"];

    if (sort !== undefined && !allowedSort.includes(sort)) {
      return res.status(400).json({
        error: "Invalid sort field",
      });
    }
    const sortOrder = (order || "asc").toLowerCase();
    if (!["asc", "desc"].includes(sortOrder)) {
      return res.status(400).json({
        error: "Invalid sort order",
      });
    }
    const sortField = sort || "created_at";
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      return res.status(400).json({
        error: "Invalid page or limit",
      });
    }
    const offset = (pageNumber - 1) * limitNumber;
    const conditions = ["s.id = $1", "p.user_id = $2"];
    const values = [sectionId, req.user_id];

    if (is_completed !== undefined) {
      values.push(is_completed === "true");
      conditions.push(`t.is_completed = $${values.length}`);
    }
    if (priority !== undefined) {
      values.push(Number(priority));
      conditions.push(`t.priority = $${values.length}`);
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
       WHERE ${conditions.join(" AND ")}
       ORDER BY t.${sortField} ${sortOrder.toUpperCase()} NULLS LAST,
                t.id ASC
                LIMIT $${values.length + 1}
   OFFSET $${values.length + 2} `,
      [...values, limitNumber, offset],
    );
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total_tasks
   FROM personal_project_tasks t
   JOIN personal_project_sections s ON s.id = t.section_id
   JOIN personal_projects p ON p.id = s.project_id
   WHERE ${conditions.join(" AND ")}`,
      values,
    );

    const totalTasks = countResult.rows[0].total_tasks;
    const totalPages = Math.ceil(totalTasks / limitNumber);
    return res.status(200).json({
      tasks: result.rows,
      pagination: {
        totalTasks,
        totalPages,
        currentPage: pageNumber,
        limit: limitNumber,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

export async function updateTask(req, res) {
  const { id } = req.params;
  const { is_completed, due_at, remind_at } = req.body;
  if (!isValidId(id)) {
    return res.status(400).json({ error: "Invalid task ID" });
  }

  if (is_completed !== undefined) {
    if (typeof is_completed !== "boolean") {
      return res.status(400).json({
        error: "Invalid completion status",
      });
    }
  }
  if (due_at !== undefined) {
    const due = parseFutureDate(due_at, "due_at");
    if (!due.ok) {
      return res.status(400).json({ error: due.error });
    }
  }
  if (remind_at !== undefined) {
    const remind = parseFutureDate(remind_at, "remind_at");
    if (!remind.ok) {
      return res.status(400).json({ error: remind.error });
    }
  }
  const updates = [];
  const values = [];
  let client;
  let transactionStarted = false;
  try {
    if (
      is_completed === undefined &&
      due_at === undefined &&
      remind_at === undefined
    ) {
      return res.status(400).json({
        error: "At least one field is required",
      });
    }

    client = await pool.connect();

    await client.query("BEGIN");
    transactionStarted = true;

    const ownership = await client.query(
      `SELECT t.id,t.title,t.due_at,t.remind_at,t.is_completed,t.recurrence_type,
       t.recurrence_interval,t.recurrence_mode
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE t.id = $1 
       AND p.user_id = $2
       FOR UPDATE OF t`,
      [id, req.user_id],
    );
    if (ownership.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(404).json({
        error: "Task not found",
      });
    }
    const existingTask = ownership.rows[0];
    const isBeingCompleted =
      is_completed === true && existingTask.is_completed === false;
    let nextDueAt = null;
    if (isBeingCompleted && existingTask.recurrence_type) {
      nextDueAt = calculateNextDueDate({
        currentDueAt: existingTask.due_at,
        completedAt: new Date(),
        recurrenceType: existingTask.recurrence_type,
        recurrenceInterval: existingTask.recurrence_interval,
        recurrenceMode: existingTask.recurrence_mode || "completion",
      });
    }
    const finalDueAt =
      due_at !== undefined
        ? parseFutureDate(due_at, "due_at")
        : { ok: true, value: existingTask.due_at };

    const finalRemindAt =
      remind_at !== undefined
        ? parseFutureDate(remind_at, "remind_at")
        : { ok: true, value: existingTask.remind_at };

    // consolidating validation logic
    if (
      finalDueAt.value &&
      finalRemindAt.value &&
      new Date(finalRemindAt.value) >= new Date(finalDueAt.value)
    ) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({
        error: "Reminder time must be before due date",
      });
    }
    if (isBeingCompleted && nextDueAt) {
      values.push(false);
      updates.push(`is_completed = $${values.length}`);
      values.push(nextDueAt);
      updates.push(`due_at = $${values.length}`);
      updates.push("completed_at = NOW()");
    } else if (is_completed !== undefined) {
      values.push(is_completed);
      updates.push(`is_completed = $${values.length}`);
      if (is_completed === true) {
        updates.push("completed_at = NOW()");
      } else {
        updates.push("completed_at = NULL");
      }
    }

    if (due_at !== undefined && !(isBeingCompleted && nextDueAt)) {
      values.push(finalDueAt.value);
      updates.push(`due_at = $${values.length}`);
    }

    if (remind_at !== undefined) {
      values.push(finalRemindAt.value);
      updates.push(`remind_at = $${values.length}`);
    }

    values.push(id, req.user_id);
    updates.push("updated_at = NOW()");
    const result = await client.query(
      `UPDATE personal_project_tasks t
       SET ${updates.join(", ")}
       FROM personal_project_sections s
       JOIN personal_projects p ON p.id = s.project_id
       WHERE t.id = $${values.length - 1}
         AND t.section_id = s.id
         AND p.user_id = $${values.length}
       RETURNING t.*`,
      values,
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Task not found",
      });
    }
    if (isBeingCompleted) {
      await client.query(
        `INSERT INTO task_completion_history
    (task_id, task_title, previous_due_at, completed_at,next_due_at)
    VALUES ($1, $2, $3, NOW(),$4)`,
        [id, existingTask.title, existingTask.due_at, nextDueAt],
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;
    await scheduleTaskReminder(result.rows[0]);
    return res.status(200).json(result.rows[0]);
  } catch (error) {
    if (transactionStarted && client) {
      try {
        await client.query("ROLLBACK");
        transactionStarted = false;
      } catch (rollbackError) {
        console.error("Rollback failed:", rollbackError);
      }
    }
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  } finally {
    if (client) {
      client.release();
    }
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
    await removeTaskReminder(id);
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
export async function searchTasks(req, res) {
  try {
    const { q } = req.query;
    if (typeof q !== "string" || !q.trim()) {
      return res.status(400).json({
        error: "Search query is required",
      });
    }
    const result = await pool.query(
      `SELECT
        t.*,
        s.name AS section_name,
        p.id AS project_id,
        p.name AS project_name
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE p.user_id = $1
         AND t.title ILIKE $2
       ORDER BY t.created_at DESC`,
      [req.user_id, `%${q.trim()}%`],
    );
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
export async function getOverdueTasks(req, res) {
  try {
    const result = await pool.query(
      `SELECT
         t.*,
         s.name AS section_name,
         p.id AS project_id,
         p.name AS project_name
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE p.user_id = $1
         AND t.is_completed = FALSE
         AND t.due_at IS NOT NULL
         AND t.due_at <= NOW()
       ORDER BY t.due_at ASC`,
      [req.user_id],
    );

    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
export async function getTaskStats(req, res) {
  try {
    const result = await pool.query(
      `SELECT
         COUNT(*)::int AS total_tasks,
         COUNT(*) FILTER (WHERE t.is_completed = TRUE)::int AS completed_tasks,
         COUNT(*) FILTER (WHERE t.is_completed = FALSE)::int AS pending_tasks,
         COUNT(*) FILTER (
           WHERE t.is_completed = FALSE
             AND t.due_at IS NOT NULL
             AND t.due_at <= NOW()
         )::int AS overdue_tasks
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE p.user_id = $1`,
      [req.user_id],
    );
    const stats = result.rows[0];
    const completionPercentage =
      stats.total_tasks === 0
        ? 0
        : Math.round((stats.completed_tasks / stats.total_tasks) * 100);
    return res.status(200).json({
      ...stats,
      completion_percentage: completionPercentage,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

export async function getUpcomingTasks(req, res) {
  try {
    const result = await pool.query(
      `SELECT t.*,
         s.name AS section_name,
         p.id AS project_id,
         p.name AS project_name
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE p.user_id = $1
         AND t.is_completed = FALSE
         AND t.due_at IS NOT NULL
         AND t.due_at > NOW()
       ORDER BY t.due_at ASC`,
      [req.user_id],
    );
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
export async function getRemainderTasks(req, res) {
  try {
    const result = await pool.query(
      `SELECT t.*,
         s.name AS section_name,
         p.id AS project_id,
         p.name AS project_name
       FROM personal_project_tasks t
       JOIN personal_project_sections s ON s.id = t.section_id
       JOIN personal_projects p ON p.id = s.project_id
       WHERE p.user_id = $1
         AND t.is_completed = FALSE
         AND t.remind_at IS NOT NULL
         AND t.remind_at <= NOW()
       ORDER BY t.due_at ASC`,
      [req.user_id],
    );
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}
