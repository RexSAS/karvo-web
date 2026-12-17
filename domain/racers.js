// The Racers page's numbers, as Android RacersStats.kt. `racers` is the phone's snapshot field:
// { squad: [{id, name, birthYear, notes}], disciplines: [name], sessions: [{id, date, place, discipline, confirmed, present: [racerId]}] }
import { addMonths } from './dates.js';
import { seasonMonths, seasonOf } from './seasons.js';

/** Confirmed sessions (held, attendance saved), newest first: what Statistics and a racer's page count. */
export const held = racers => racers.sessions.filter(s => s.confirmed).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

const byCountThenName = key => (a, b) => b[1] - a[1] || key(a[0]).toLowerCase().localeCompare(key(b[0]).toLowerCase());

/** [discipline, sessions] most first, then by name; "" is the sessions without one. */
export function disciplineCounts(sessions) {
  const m = new Map();
  sessions.forEach(s => m.set(s.discipline, (m.get(s.discipline) ?? 0) + 1));
  return [...m].sort(byCountThenName(d => d));
}

/** [racer, sessions attended] for every racer in the squad, most first, then by name. */
export function racerCounts(squad, sessions) {
  const n = new Map();
  sessions.forEach(s => s.present.forEach(id => n.set(id, (n.get(id) ?? 0) + 1)));
  return squad.map(r => [r, n.get(r.id) ?? 0]).sort(byCountThenName(r => r.name));
}

/** Racers at a session on average, one decimal ("" with no sessions). */
export const averageAttendance = sessions =>
  sessions.length ? (sessions.reduce((t, s) => t + s.present.length, 0) / sessions.length).toFixed(1) : '';

/** Months of `sessions`, oldest first: [month 'YYYY-MM', sessions held that month, Map racerId → sessions they were at]. */
/** Held sessions per month and discipline: Map ym → Map discipline → sessions. */
export function monthlyDisciplines(sessions) {
  const m = new Map();
  sessions.forEach(s => {
    const per = m.get(s.date.slice(0, 7)) ?? new Map();
    per.set(s.discipline, (per.get(s.discipline) ?? 0) + 1);
    m.set(s.date.slice(0, 7), per);
  });
  return m;
}

export function monthlyCounts(sessions, startMonth = null) {
  const m = new Map();
  // With startMonth: every month from the first session to the end of the latest one's season, the empty ones as 0.
  if (startMonth && sessions.length) {
    const yms = sessions.map(s => s.date.slice(0, 7)).sort();
    const from = yms[0], to = seasonMonths(seasonOf(yms.at(-1) + '-01', startMonth))[11];
    for (let ym = from; ym <= to; ym = addMonths(ym, 1)) m.set(ym, [ym, 0, new Map()]);
  }
  sessions.forEach(s => {
    const ym = s.date.slice(0, 7), e = m.get(ym) ?? [ym, 0, new Map()];
    e[1]++;
    s.present.forEach(id => e[2].set(id, (e[2].get(id) ?? 0) + 1));
    m.set(ym, e);
  });
  return [...m.values()].sort((a, b) => a[0].localeCompare(b[0]));
}
