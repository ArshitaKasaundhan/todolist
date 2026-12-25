import pool from "../config/db.js";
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
