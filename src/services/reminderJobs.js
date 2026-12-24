import reminderQueue from "../../queues/reminderQueue.js";
export async function scheduleTaskReminder(task) {
  const jobId = `task-reminder-${task.id}`;

  const existingJob = await reminderQueue.getJob(jobId);
  if (existingJob) {
    await existingJob.remove();
  }
  if (task.is_completed || !task.remind_at) {
    return;
  }
  const delay = Math.max(0, new Date(task.remind_at).getTime() - Date.now());
  await reminderQueue.add(
    "task-reminder",
    { taskId: task.id },
    {
      jobId,
      delay,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 5000,
      },
      removeOnComplete: true,
      removeOnFail: {
        age: 24 * 3600,
        count: 5000,
      },
    },
  );
}
export async function removeTaskReminder(taskId) {
  const job = await reminderQueue.getJob(`task-reminder-${taskId}`);
  if (job) {
    await job.remove();
  }
}
