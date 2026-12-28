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

// ── The iPhone's own Athletes (as Android 4.0): kept in the snapshot as
// racers: { on, squad: [{id, name, birthYear, notes, section}], disciplines: [name],
//           sessions: [{id, date, place, discipline, notes, confirmed, present: [racerId]}], videos: [{id, racerId, trainingId, takenAt}] }

/** Android's default disciplines (values/ and values-it/), in the same order: a default one shows in the app's language. */
export const DEFAULT_DISCIPLINES = {
  en: ['Slalom', 'Slalom · free skiing', 'Slalom · training', 'Giant slalom', 'Giant slalom · free skiing', 'Giant slalom · training', 'Super-G', 'Super-G · free skiing', 'Stubbies', 'Ski cross'],
  it: ['Slalom', 'Slalom · campo libero', 'Slalom · addestramento', 'Gigante', 'Gigante · campo libero', 'Gigante · addestramento', 'Super-G', 'Super-G · campo libero', 'Flipper', 'Ski cross'],
};

/** A stored discipline as shown in [lang]: a default one (stored in either language) translated, a user's one as written. */
export function disciplineLabel(name, lang) {
  for (const list of Object.values(DEFAULT_DISCIPLINES)) {
    const i = list.indexOf(name);
    if (i >= 0) return (DEFAULT_DISCIPLINES[lang] ?? DEFAULT_DISCIPLINES.en)[i];
  }
  return name;
}

/** Fresh Athletes data, the default disciplines in [lang]. */
export const emptyRacers = lang => ({ on: true, squad: [], disciplines: [...(DEFAULT_DISCIPLINES[lang] ?? DEFAULT_DISCIPLINES.en)], sessions: [], videos: [] });

/** After today: planned (attendance taken on the day). On its day or later and not saved since: to confirm. Else held. */
export const sessionStatus = (s, today) => s.date > today ? 'planned' : s.confirmed ? 'held' : 'confirm';

/** A session as saved from its form: after today it's planned (no attendance yet), otherwise saving confirms it. */
export function savedSession(s, today, squadIds) {
  const planned = s.date > today;
  return { ...s, place: (s.place ?? '').trim(), notes: (s.notes ?? '').trim(), confirmed: !planned,
    present: planned ? [] : [...new Set(s.present ?? [])].filter(id => squadIds.includes(id)) };
}

/** An athlete's held sessions, newest first, each with whether they came; and the counts. */
export function racerAttendance(racerId, heldSessions) {
  const rows = heldSessions.map(s => [s, s.present.includes(racerId)]);
  const attended = rows.filter(([, on]) => on).length;
  return { rows, attended, missed: rows.length - attended, pct: rows.length ? Math.round(100 * attended / rows.length) : 0 };
}

/** The squad grouped by section, as Android: no section first (as ""), then the sections by name; names sorted. */
export function bySection(squad) {
  const m = new Map();
  [...squad].sort((a, b) => a.name.localeCompare(b.name)).forEach(r => { const k = (r.section ?? '').trim(); m.set(k, [...(m.get(k) ?? []), r]); });
  return [...m].sort(([a], [b]) => (b === '') - (a === '') || a.localeCompare(b));
}

/** A typed section name; one already in use, whatever its capitals, keeps its own spelling (as Android). */
export function sectionNamed(squad, name) {
  const typed = name.trim(), same = s => s.toLowerCase() === typed.toLowerCase();
  return squad.map(r => (r.section ?? '').trim()).find(same) ?? typed;
}

/** The squad with the section [from] called [to]; the name of another section joins it. */
export function renameSection(squad, from, to) {
  const inIt = r => (r.section ?? '').trim() === from;
  const name = sectionNamed(squad.filter(r => !inIt(r)), to);
  return squad.map(r => (inIt(r) ? { ...r, section: name } : r));
}

/** What a linked PC gets (as Android racersJson): nothing while Athletes is off. */
export const racersForPc = r => r?.on ? { squad: r.squad, disciplines: r.disciplines,
  sessions: r.sessions.map(({ id, date, place, discipline, confirmed, present }) => ({ id, date, place, discipline, confirmed, present })),
  videos: (r.videos ?? []).map(({ id, racerId, trainingId, takenAt }) => ({ id, racerId, trainingId, takenAt })) } : undefined;

/** The next free id in a list of { id }. */
export const nextId = list => Math.max(0, ...list.map(x => x.id)) + 1;
