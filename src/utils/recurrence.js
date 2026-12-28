export function calculateNextDueDate({
  currentDueAt,
  completedAt,
  recurrenceType,
  recurrenceInterval = 1,
  recurrenceMode = "scheduled",
}) {
  if (!currentDueAt || !recurrenceType) {
    return null;
  }
  const baseDate =
    recurrenceMode === "completion"
      ? new Date(completedAt)
      : new Date(currentDueAt);

  if (Number.isNaN(baseDate.getTime())) {
    throw new Error("Invalid recurrence date");
  }

  switch (recurrenceType) {
    case "daily":
      baseDate.setUTCDate(baseDate.getUTCDate() + recurrenceInterval);
      break;

    case "weekly":
      baseDate.setUTCDate(baseDate.getUTCDate() + 7 * recurrenceInterval);
      break;

    case "monthly": {
      const originalDay = baseDate.getUTCDate();

      baseDate.setUTCDate(1);
      baseDate.setUTCMonth(baseDate.getUTCMonth() + recurrenceInterval);

      const lastDay = new Date(
        Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + 1, 0),
      ).getUTCDate();

      baseDate.setUTCDate(Math.min(originalDay, lastDay));
      break;
    }

    default:
      throw new Error("Invalid recurrence type");
  }

  return baseDate;
}
