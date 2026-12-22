// Statistics for the bottom row; student matching follows Android Stats.kt.
import { monthOf, weekdayIndex, addMonths } from './dates.js';
import { seasonMonths, seasonOf, seasonLabel } from './seasons.js';

const TOP = 4;
export const studentKey = name => name.trim().toLowerCase();

/** As Android properName: "ROSSI MARIO" → "Rossi Mario"; mixed case ("McDonald") and capitals of one or two letters ("JP") stay. */
export function properName(name) {
  const word = /[\p{L}\p{M}]+/gu, caps = w => w === w.toUpperCase();
  if (!(name.match(word) ?? []).some(w => w.length > 2 && caps(w))) return name;
  return name.replace(word, w => caps(w) ? w[0] + w.slice(1).toLowerCase() : w);
}

/** As Android liveName: properName while a field changes, at once for pasted text, at the end of the word for typed text. */
export function liveName(old, now) {
  let start = 0, end = 0;
  while (start < old.length && start < now.length && old[start] === now[start]) start++;
  while (end < old.length - start && end < now.length - start && old.at(-1 - end) === now.at(-1 - end)) end++;
  const added = now.slice(start, now.length - end);
  return added.length > 1 || /[^\p{L}]/u.test(added) ? properName(now) : now;
}

/** As Android filterLessons: student or notes contain the query (any case) and, when paid is true/false, that paid state. */
/** onRate: null, or a test for the rate filter (domain/rates.js rateTest). */
export function filterLessons(lessons, query, paid = null, onRate = null) {
  const q = query.trim().toLowerCase();
  return lessons.filter(l => (!q || l.student.toLowerCase().includes(q) || (l.notes ?? '').toLowerCase().includes(q))
    && (paid == null || !!l.paidOn === paid) && (!onRate || onRate(l)));
}

/** One entry per student (case/space-insensitive), named by the most recent lesson; minutes desc, then name. */
export function students(lessons) {
  const groups = new Map();
  for (const l of lessons) {
    const g = groups.get(studentKey(l.student)) ?? { latest: l, minutes: 0 };
    g.minutes += l.durationMinutes;
    if (l.date > g.latest.date || (l.date === g.latest.date && l.id > g.latest.id)) g.latest = l;
    groups.set(studentKey(l.student), g);
  }
  return [...groups.values()].map(g => ({ name: g.latest.student.trim(), minutes: g.minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}

export function seasonStats(lessons, season) {
  const months = seasonMonths(season), inS = lessons.filter(l => months.includes(monthOf(l.date)));
  const all = students(inS), weekdayMinutes = Array(7).fill(0);
  inS.forEach(l => { weekdayMinutes[weekdayIndex(l.date)] += l.durationMinutes; });
  return {
    minutes: inS.reduce((s, l) => s + l.durationMinutes, 0),
    lessonCount: inS.length,
    perMonth: months.map(month => ({ month, minutes: inS.filter(l => monthOf(l.date) === month).reduce((s, l) => s + l.durationMinutes, 0) })),
    top: all.slice(0, TOP),
    otherMinutes: all.slice(TOP).reduce((s, x) => s + x.minutes, 0),
    weekdayMinutes,
  };
}

/** Every lesson ever: totals, hours per season (oldest first), top students and weekdays. */
export function lifetimeStats(lessons, startMonth) {
  const all = students(lessons), weekdayMinutes = Array(7).fill(0), bySeason = new Map();
  lessons.forEach(l => {
    weekdayMinutes[weekdayIndex(l.date)] += l.durationMinutes;
    const k = seasonOf(l.date, startMonth).startYear;
    bySeason.set(k, (bySeason.get(k) ?? 0) + l.durationMinutes);
  });
  const years = [...bySeason.keys()].sort((a, b) => a - b);
  const perSeason = years.length ? Array.from({ length: years.at(-1) - years[0] + 1 }, (_, i) => years[0] + i)
    .map(y => ({ label: seasonLabel({ startYear: y, startMonth }), minutes: bySeason.get(y) ?? 0 })) : [];
  return {
    minutes: lessons.reduce((s, l) => s + l.durationMinutes, 0), lessonCount: lessons.length, perSeason,
    top: all.slice(0, TOP), otherMinutes: all.slice(TOP).reduce((s, x) => s + x.minutes, 0), weekdayMinutes,
  };
}

const sumMin = ls => ls.reduce((s, l) => s + l.durationMinutes, 0);
const inS = (date, season) => seasonMonths(season).includes(monthOf(date));

/** Last season's minutes up to the same date a year ago (Android computeSeasons); null when last season had no lessons. */
export function lastSeasonToDate(lessons, today, startMonth) {
  const cur = seasonOf(today, startMonth), prev = { startYear: cur.startYear - 1, startMonth };
  const items = lessons.filter(l => inS(l.date, prev));
  if (!items.length) return null;
  // 29 Feb a year back becomes 28 Feb, as Java's minusYears does.
  const y = Number(today.slice(0, 4)) - 1, md = today.slice(5) === '02-29' ? '02-28' : today.slice(5);
  return sumMin(items.filter(l => l.date <= `${y}-${md}`));
}

/** Android computeStudent: everything about one student (studentKey), or null when they have no lessons. */
export function studentDetail(lessons, key, today, startMonth) {
  const theirs = lessons.filter(l => studentKey(l.student) === key);
  if (!theirs.length) return null;
  const byDate = (a, b) => a.date.localeCompare(b.date) || a.id - b.id, sorted = [...theirs].sort(byDate);
  const total = sumMin(theirs), n = theirs.length, season = seasonOf(today, startMonth);
  const months = [...new Set(sorted.map(l => monthOf(l.date)))].reverse();
  return {
    name: sorted.at(-1).student.trim(), totalMinutes: total, lessonCount: n,
    averageMinutes: Math.floor((total * 2 + n) / (2 * n)), // half-up
    firstLesson: sorted[0].date, lastLesson: sorted.at(-1).date,
    lastSixMonths: Array.from({ length: 6 }, (_, i) => addMonths(monthOf(today), i - 5))
      .map(month => ({ month, minutes: sumMin(theirs.filter(l => monthOf(l.date) === month)) })),
    season, thisSeasonMinutes: sumMin(theirs.filter(l => inS(l.date, season))),
    lastSeasonMinutes: sumMin(theirs.filter(l => inS(l.date, { startYear: season.startYear - 1, startMonth }))),
    months: months.map(month => {
      const ls = theirs.filter(l => monthOf(l.date) === month).sort(byDate).reverse();
      return { month, minutes: sumMin(ls), lessons: ls };
    }),
  };
}

/**
 * Android seasonWelcome: the card for the first open in a new season, or null. welcomedSeason null (fresh app or first
 * run of this version) shows nothing; the caller then stores today's season start year either way.
 */
export function seasonWelcome(lessons, today, startMonth, welcomedSeason) {
  const season = seasonOf(today, startMonth);
  if (welcomedSeason == null || welcomedSeason >= season.startYear || !lessons.length) return null;
  const last = { startYear: season.startYear - 1, startMonth }, inLast = lessons.filter(l => inS(l.date, last));
  const months = [...new Set(inLast.map(l => monthOf(l.date)))];
  return {
    season, last, minutes: sumMin(inLast), lessonCount: inLast.length,
    students: new Set(inLast.map(l => studentKey(l.student))).size,
    unpaidMonths: months.filter(m => inLast.some(l => monthOf(l.date) === m && !l.paidOn)).length,
  };
}
