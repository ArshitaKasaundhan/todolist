import pool from "../config/db.js";
export async function getNotifications(req, res) {
  try {
    const result = await pool.query(
      `SELECT id, task_id, title, message, is_read, created_at, read_at
       FROM notifications
       WHERE user_id = $1
         AND created_at >= NOW() - INTERVAL '15 days'
       ORDER BY created_at DESC`,
      [req.user_id],
    );
    return res.status(200).json({
      success: true,
      count: result.rowCount,
      notifications: result.rows,
    });
  } catch (error) {
    console.error("Get notifications error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}
export async function markNotificationAsRead(req, res) {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `UPDATE notifications
       SET is_read = TRUE,
           read_at = NOW()
       WHERE id = $1
         AND user_id = $2
       RETURNING id, is_read, read_at`,
      [id, req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }
    return res.status(200).json({
      success: true,
      notification: result.rows[0],
    });
  } catch (error) {
    console.error("Mark notification as read error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}
export async function getUnreadCount(req, res) {
  try {
    const result = await pool.query(
      `SELECT COUNT(*)::INTEGER AS unread_count
       FROM notifications
       WHERE user_id = $1
         AND is_read = FALSE
         AND created_at >= NOW() - INTERVAL '15 days'`,
      [req.user_id],
    );
    return res.status(200).json({
      success: true,
      unread_count: result.rows[0].unread_count,
    });
  } catch (error) {
    console.error("Get unread count error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}
export async function cleanupOldNotifications() {
  const result = await pool.query(`
    // DELETE FROM notifications
    WHERE created_at < NOW() - INTERVAL '15 days'
  `);

  console.log(
    `[NOTIFICATION CLEANUP] Deleted ${result.rowCount} old notifications`,
  );
  return result.rowCount;
}
