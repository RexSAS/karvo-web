// Same rules and error order as Android LessonValidation.kt.
export const MAX_DURATION_MINUTES = 1440;

/** Hours/minutes input box → whole number ≥ 0 (blank = 0), or NaN. */
export const parseDurationField = text => text.trim() === '' ? 0 : /^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;

/** [dayMinutes]: how long the other lessons of its day are, in all. */
export function validateLesson(student, hours, minutes, dayMinutes = 0) {
  const total = hours * 60 + minutes, errors = [];
  if (minutes > 59) errors.push('MinutesOver59');
  if (total === 0) errors.push('DurationZero');
  if (total > MAX_DURATION_MINUTES) errors.push('DurationTooLong');
  else if (total > 0 && total + dayMinutes > MAX_DURATION_MINUTES) errors.push('DayTooLong');
  if (!student.trim()) errors.push('StudentBlank');
  return errors;
}

/**
 * validateLesson's dayMinutes for a lesson of [minutes] on [date]; [old] is the lesson it changes. 0 when it adds nothing
 * to its day, so a lesson of a day already over 24 hours can still be corrected or shortened.
 */
export const otherMinutes = (lessons, date, minutes, old = null) => (old && old.date === date && minutes <= old.durationMinutes ? 0
  : lessons.filter(l => l.date === date && l.id !== old?.id).reduce((n, l) => n + l.durationMinutes, 0));
