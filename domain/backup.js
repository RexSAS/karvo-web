// The complete backup (docs/superpowers/specs/2026-12-18-iphone-backup-design.md): everything in the phone's data and the
// settings worth keeping, in one versioned format for the copies on the iPhone and the file. Not in it: the PC links
// (secrets: the PC is linked again), the videos themselves and the races' original PDFs (size).
import { normalizeEvents } from './events.js';
import { normalizeRates } from './rates.js';

const FORMAT = 1;
export const MAX_COPIES = 2;
const SETTINGS = ['lang', 'look', 'quickPicks', 'badgeMark'];
const DATA = ['lessons', 'rates', 'rateCents', 'seasonStartMonth', 'events', 'racers'];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));

export const makeBackup = (data, meta, at = new Date()) => ({ karvo: 'backup', format: FORMAT, createdAt: at.toISOString(), data: pick(data, DATA), settings: pick(meta, SETTINGS) });

const hasAthletes = d => !!(d?.racers && (d.racers.squad.length || d.racers.sessions.length || d.racers.races?.length));
/** Anything worth a backup: an empty app never makes one. */
export const hasData = d => !!(d?.lessons?.length || d?.events?.length || hasAthletes(d));
export { hasAthletes };

/** No lessons and no athletes: a new phone, which a backup may fill. Its few notes, if any, are kept. */
export const isFresh = d => !d?.lessons?.length && !hasAthletes(d);

/**
 * What a PC can give back: the phone's last complete backup ([full]) with the PC's own copy on top, since a CSV imported
 * there or an older backup put back there is newer. Without one (an Android phone) what the PC does have, without videos.
 */
export const backupFromPc = ({ full, ...s }, at = new Date()) => {
  const racers = full ? full.data.racers : s.racers && { ...s.racers, on: true, videos: [] };
  return { ...makeBackup({ ...s, racers: racers ?? undefined }, full?.settings ?? {}, at), createdAt: full?.createdAt ?? s.syncedAt ?? at.toISOString() };
};

/** What a backup holds, to show before restoring it. */
export const contents = ({ data: d }) => ({ lessons: d.lessons.length, events: d.events?.length ?? 0, athletes: d.racers?.squad.length ?? 0, sessions: d.racers?.sessions.length ?? 0, races: d.racers?.races?.length ?? 0 });

/** Why a backup can't be read: 'newer' (made by a later Karvo), 'csv' (a CSV export) or 'damaged'. */
export class BackupError extends Error { constructor(reason) { super(reason); this.reason = reason; } }

const bad = () => { throw new BackupError('damaged'); };
const list = v => v == null ? [] : Array.isArray(v) ? v : bad();
const id = v => Number.isInteger(v) ? v : bad();
const int = v => Number.isInteger(v) ? v : null;
const str = v => typeof v === 'string' ? v : '';
const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : bad();

// Field by field, and only the known ones: a file comes from outside, and ids and numbers go into the pages as they are.
// A field added to the app's data must be added here too (test/fullBackup.test.js compares a round trip).
const lesson = l => ({ id: id(l.id), date: day(l.date), student: str(l.student).trim() || bad(), durationMinutes: l.durationMinutes > 0 ? id(l.durationMinutes) : bad(),
  notes: str(l.notes) || null, paidOn: l.paidOn ? day(l.paidOn) : null, rateId: int(l.rateId) });
const result = x => ({ category: str(x.category), position: int(x.position), bib: int(x.bib), name: str(x.name), year: int(x.year), club: str(x.club), time: str(x.time), points: int(x.points), status: int(x.status) ?? 0, note: str(x.note) });
const racers = r => ({ on: r.on === true,
  squad: list(r.squad).map(x => ({ id: id(x.id), name: str(x.name), birthYear: int(x.birthYear), notes: str(x.notes), section: str(x.section) })),
  disciplines: list(r.disciplines).map(str).filter(Boolean),
  sessions: list(r.sessions).map(s => ({ id: id(s.id), date: day(s.date), place: str(s.place), discipline: str(s.discipline), notes: str(s.notes), confirmed: s.confirmed === true, present: list(s.present).map(id) })),
  videos: list(r.videos).map(v => ({ id: id(v.id), racerId: id(v.racerId), trainingId: id(v.trainingId), takenAt: id(v.takenAt), type: str(v.type) })),
  races: list(r.races).map(x => ({ id: id(x.id), date: day(x.date), name: str(x.name), place: str(x.place), discipline: str(x.discipline), circuit: str(x.circuit), notes: str(x.notes), results: list(x.results).map(result), pdf: x.pdf === true })) });

/** Text (a file) or an object → a checked backup; anything wrong throws BackupError and nothing is used. */
export function readBackup(input) {
  let b = input;
  if (typeof input === 'string') {
    if (/^\ufeff?date,student,/.test(input)) throw new BackupError('csv');
    try { b = JSON.parse(input); } catch { bad(); }
  }
  if (b?.karvo !== 'backup' || !Number.isInteger(b.format) || isNaN(Date.parse(b.createdAt))) bad();
  if (b.format > FORMAT) throw new BackupError('newer');
  try {
    const d = b.data, month = d.seasonStartMonth, s = b.settings ?? {};
    const data = normalizeRates(normalizeEvents({ lessons: list(d.lessons).map(lesson),
      ...(d.rates ? { rates: list(d.rates).map(r => ({ id: id(r.id), title: str(r.title), cents: id(r.cents), color: id(r.color), isDefault: r.isDefault === true })) } : {}),
      rateCents: int(d.rateCents), seasonStartMonth: month >= 1 && month <= 12 ? id(month) : 12,
      events: list(d.events).map(e => ({ id: id(e.id), date: day(e.date), text: str(e.text) })), ...(d.racers ? { racers: racers(d.racers) } : {}) }));
    const settings = { ...(['en', 'it'].includes(s.lang) ? { lang: s.lang } : {}), ...(['glass', 'night', 'classic'].includes(s.look) ? { look: s.look } : {}),
      ...(Array.isArray(s.quickPicks) && s.quickPicks.every(n => Number.isInteger(n) && n > 0) ? { quickPicks: s.quickPicks } : {}),
      ...(typeof s.badgeMark === 'string' ? { badgeMark: s.badgeMark } : {}) };
    return { karvo: 'backup', format: FORMAT, createdAt: b.createdAt, data, settings };
  } catch { return bad(); }
}

/**
 * The copies on the iPhone, newest first: { day, list: [{ id, reason, backup }] }. reason: 'day' (before the day's first
 * change), 'import', 'restore' or 'update' (before it). Never an empty one, never the same as the newest.
 */
export function addCopy(copies, data, meta, reason, at = new Date()) {
  const { day: last = null, list: old = [] } = copies ?? {}, d = `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;
  if (reason === 'day' && last === d) return copies;
  const next = { day: reason === 'day' ? d : last, list: old }, backup = makeBackup(data ?? {}, meta, at);
  if (!hasData(data) || (old[0] && JSON.stringify(old[0].backup.data) === JSON.stringify(backup.data))) return next;
  return { ...next, list: [{ id: at.getTime(), reason, backup }, ...old].slice(0, MAX_COPIES) };
}
