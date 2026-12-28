// The rules of the New lessons page, as Android's NewLessonsViewModel and LessonDao.saveDay.
import { addDays } from './dates.js';
import { properName, studentKey } from './stats.js';

const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.id - a.id;

/** The seven days offered: the last week up to today or, for a date outside it, that day with three on either side. */
export function stripDays(date, today) {
  const end = date > addDays(today, -7) && date <= today ? today : addDays(date, 3);
  return Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
}

/** The student's most recent lesson, whatever the case of the name; null without one. */
export const lastWith = (lessons, name) =>
  name.trim() ? lessons.filter(l => studentKey(l.student) === studentKey(name)).sort(newestFirst)[0] ?? null : null;

/** Known names starting with what's typed, latest first, without the one already typed in full. */
export function suggestNames(lessons, input) {
  const typed = studentKey(input);
  if (!typed) return [];
  const names = new Map();
  for (const l of [...lessons].sort(newestFirst)) if (!names.has(studentKey(l.student))) names.set(studentKey(l.student), properName(l.student.trim()));
  return [...names].filter(([key]) => key.startsWith(typed) && key !== typed).map(([, name]) => name).slice(0, 5);
}

/** A day's rows brought up to date with its saved lessons: gone ones out, new ones in, unsaved ones ({ draft }) where they are. */
export function followDay(items, day, newItem) {
  const byId = new Map(day.map(l => [l.id, l]));
  const now = items.flatMap(it => !it.saved ? [it] : byId.has(it.saved.id) ? [{ ...it, saved: byId.get(it.saved.id) }] : []);
  for (const lesson of [...day].sort(newestFirst)) {
    if (now.some(it => it.saved?.id === lesson.id)) continue;
    const before = now.findIndex(it => it.saved && it.saved.id < lesson.id);
    now.splice(before >= 0 ? before : now.reduce((at, it, i) => it.saved ? i + 1 : at, 0), 0, newItem(lesson));
  }
  // Moved around elsewhere (the linked PC): the saved ones take their own places again in the new order.
  const inOrder = now.filter(it => it.saved).sort((a, b) => b.saved.id - a.saved.id);
  return now.map(it => it.saved ? inOrder.shift() : it);
}

/**
 * Adds the new lessons (no id) of one or more days and stores them in this order, top of the list first. Lists sort a day by id,
 * newest first, so these lessons' own ids are handed out again; nothing else in a lesson changes. ids: those of the new ones.
 */
export function saveDay(lessons, order) {
  let next = Math.max(0, ...lessons.map(l => l.id)) + 1;
  const now = order.flatMap(l => {
    if (!l.id) return [{ lesson: { ...l, id: next++ }, added: true }];
    const saved = lessons.find(x => x.id === l.id);
    return saved ? [{ lesson: saved, added: false }] : [];
  });
  const old = new Set(now.map(x => x.lesson.id)), ids = [...old].sort((a, b) => b - a);
  return {
    lessons: [...lessons.filter(l => !old.has(l.id)), ...now.map((x, i) => ({ ...x.lesson, id: ids[i] }))],
    ids: ids.filter((_, i) => now[i].added),
  };
}
