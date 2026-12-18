// The Athletes tables of a Karvo CSV, as Android domain/RacersCsv.kt: after the lessons, each after a blank line under
// its own header, the squad, the disciplines, the sessions with who was there (by name), the races and their results
// (each tied to its race by day and name). The lessons stay the first table, so a file without Athletes is unchanged.
// Videos stay out (the backups' business). Files move both ways between Android and the iPhone.
import { csvField, csvTables, BackupFormatError } from './csv.js';
import { nextId } from './racers.js';

const CRLF = '\r\n';
export const RACERS_CSV_HEADER = 'racer,birth_year,notes,section';
const RACERS_CSV_HEADER_V1 = 'racer,birth_year,notes';
const DISCIPLINES_CSV_HEADER = 'discipline';
const TRAININGS_CSV_HEADER = 'training_date,place,discipline,notes,confirmed,present';
const RACES_CSV_HEADER = 'race_date,race,place,discipline,circuit,notes';
const RACE_RESULTS_CSV_HEADER = 'race_date,race,category,position,bib,name,birth_year,club,time,points,status,note';
export const STATUS_WORDS = ['finished', 'dns', 'dnf', 'dsq'];
const MAX_NAME = 40;
const key = s => (s ?? '').trim().toLowerCase();
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));

/** The Athletes tables, to append to lessonsToCsv's output. */
export function racersToCsv(r) {
  let out = '';
  const row = (...f) => { out += f.map(v => csvField(String(v ?? ''))).join(',') + CRLF; };
  const names = new Map(r.squad.map(x => [x.id, x.name]));
  out += CRLF + RACERS_CSV_HEADER + CRLF;
  [...r.squad].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())).forEach(x => row(x.name, x.birthYear ?? '', x.notes, x.section ?? ''));
  out += CRLF + DISCIPLINES_CSV_HEADER + CRLF;
  r.disciplines.forEach(d => row(d));
  out += CRLF + TRAININGS_CSV_HEADER + CRLF;
  [...r.sessions].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).forEach(s => row(s.date, s.place, s.discipline, s.notes ?? '', s.confirmed ? 'yes' : 'no',
    s.present.map(id => names.get(id)).filter(Boolean).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join('; ')));
  const races = [...(r.races ?? [])].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  out += CRLF + RACES_CSV_HEADER + CRLF;
  races.forEach(x => row(x.date, x.name, x.place, x.discipline, x.circuit, x.notes));
  out += CRLF + RACE_RESULTS_CSV_HEADER + CRLF;
  races.forEach(x => (x.results ?? []).forEach(q => row(x.date, x.name, q.category, q.position ?? '', q.bib ?? '', q.name, q.year ?? '', q.club, q.time, q.points ?? '',
    STATUS_WORDS[q.status] ?? STATUS_WORDS[0], q.note)));
  return out;
}

/** The Athletes tables of a Karvo CSV, or null for a lessons-only file. All or nothing: a bad row throws BackupFormatError. */
export function parseRacersCsv(text) {
  const tables = csvTables(text).slice(1);
  if (!tables.length) return null;
  const squad = [], disciplines = [], sessions = [], races = new Map();
  const expect = (r, n) => { if (r.fields.length !== n) throw new BackupFormatError(r.line, `Expected ${n} fields, found ${r.fields.length}`); };
  const date = (r, s) => { if (!isDate(s.trim())) throw new BackupFormatError(r.line, `Invalid date "${s}"`); return s.trim(); };
  const number = (r, s, what) => { const v = s.trim(); if (!v) return null; if (!/^-?\d+$/.test(v)) throw new BackupFormatError(r.line, `Invalid ${what} "${v}"`); return Number(v); };
  for (const [header, ...rows] of tables) {
    switch (header.fields.join(',')) {
      case RACERS_CSV_HEADER: case RACERS_CSV_HEADER_V1: rows.forEach(r => {
        expect(r, header.fields.length);
        const name = r.fields[0].trim();
        if (!name || name.length > MAX_NAME) throw new BackupFormatError(r.line, `Invalid racer "${name}"`);
        squad.push({ name, birthYear: number(r, r.fields[1], 'birth year'), notes: r.fields[2].trim(), section: (r.fields[3] ?? '').trim().slice(0, MAX_NAME) });
      }); break;
      case DISCIPLINES_CSV_HEADER: rows.forEach(r => {
        expect(r, 1);
        if (!r.fields[0].trim()) throw new BackupFormatError(r.line, 'Missing discipline');
        disciplines.push(r.fields[0].trim());
      }); break;
      case TRAININGS_CSV_HEADER: rows.forEach(r => {
        expect(r, 6);
        const c = r.fields[4].trim().toLowerCase();
        const confirmed = ['yes', 'true', '1'].includes(c) ? true : ['no', 'false', '0', ''].includes(c) ? false : null;
        if (confirmed == null) throw new BackupFormatError(r.line, `Invalid confirmed "${r.fields[4]}"`);
        sessions.push({ date: date(r, r.fields[0]), place: r.fields[1].trim(), discipline: r.fields[2].trim(), notes: r.fields[3].trim(), confirmed,
          present: r.fields[5].split(';').map(x => x.trim()).filter(Boolean) });
      }); break;
      case RACES_CSV_HEADER: rows.forEach(r => {
        expect(r, 6);
        const day = date(r, r.fields[0]), name = r.fields[1].trim();
        races.set(`${day}|${key(name)}`, { date: day, name, place: r.fields[2].trim(), discipline: r.fields[3].trim(), circuit: r.fields[4].trim(), notes: r.fields[5].trim(), results: [] });
      }); break;
      case RACE_RESULTS_CSV_HEADER: rows.forEach(r => {
        expect(r, 12);
        const race = races.get(`${date(r, r.fields[0])}|${key(r.fields[1])}`);
        if (!race) throw new BackupFormatError(r.line, `Result of an unknown race "${r.fields[1]}"`);
        const name = r.fields[5].trim();
        if (!name) throw new BackupFormatError(r.line, 'Missing name');
        const status = STATUS_WORDS.indexOf(r.fields[10].trim().toLowerCase());
        if (status < 0) throw new BackupFormatError(r.line, `Invalid status "${r.fields[10]}"`);
        race.results.push({ category: r.fields[2].trim(), position: number(r, r.fields[3], 'position'), bib: number(r, r.fields[4], 'bib'), name,
          year: number(r, r.fields[6], 'birth year'), club: r.fields[7].trim(), time: r.fields[8].trim(), points: number(r, r.fields[9], 'points'), status, note: r.fields[11].trim() });
      }); break;
      default: throw new BackupFormatError(header.line, 'Unknown table');
    }
  }
  return { squad, disciplines, sessions, races: [...races.values()] };
}

/**
 * Adds [incoming] to [existing] like lessons, only what's missing (Android planRacersImport): athletes and disciplines
 * by name (any case); sessions unless one with the same day, place and discipline is there; races unless one with the
 * same day and name is. A name in a session's attendance that isn't in the squad joins it. Returns the new data and what it added.
 */
export function mergeRacers(existing, incoming) {
  const squad = [...existing.squad], byName = new Map(squad.map(x => [key(x.name), x.id]));
  const add = x => { if (byName.has(key(x.name))) return 0; const id = nextId(squad); squad.push({ notes: '', section: '', birthYear: null, ...x, id }); byName.set(key(x.name), id); return 1; };
  let athletes = incoming.squad.reduce((n, x) => n + add(x), 0);
  athletes += incoming.sessions.flatMap(s => s.present).reduce((n, name) => n + add({ name: name.slice(0, MAX_NAME) }), 0);
  const haveD = new Set(existing.disciplines.map(key)), disciplines = [...existing.disciplines];
  incoming.disciplines.forEach(d => { if (!haveD.has(key(d))) { haveD.add(key(d)); disciplines.push(d); } });
  const haveS = new Set(existing.sessions.map(s => `${s.date}|${key(s.place)}|${key(s.discipline)}`)), sessions = [...existing.sessions];
  let added = 0;
  incoming.sessions.forEach(s => {
    const k = `${s.date}|${key(s.place)}|${key(s.discipline)}`;
    if (haveS.has(k)) return;
    haveS.add(k); added++;
    sessions.push({ ...s, id: nextId(sessions), present: [...new Set(s.present.map(n => byName.get(key(n))))] });
  });
  const races = [...(existing.races ?? [])], haveR = new Set(races.map(x => `${x.date}|${key(x.name)}`));
  incoming.races.forEach(x => { if (!haveR.has(`${x.date}|${key(x.name)}`)) { haveR.add(`${x.date}|${key(x.name)}`); races.push({ ...x, id: nextId(races) }); } });
  return { racers: { ...existing, squad, disciplines, sessions, races }, added: athletes + added + (races.length - (existing.races ?? []).length) };
}
