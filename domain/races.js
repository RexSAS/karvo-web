// Races (Android domain/RaceResultsPdf.kt): official results PDFs, as timing services hand them to trainers, read into
// results; and the circuits' standings. A PDF has a header (title, place, date, discipline), then per category
// ("BABY - FEMMINILE") the finishers with placing, bib, FISI code, name, year, committee, club code, club, time and
// circuit points, then who didn't start, didn't finish or was disqualified. Its text comes out with stray spaces inside
// words, so it's rebuilt from where each glyph sits: a small gap is the same word, a word-sized gap a space, a wide gap
// (or a non-printing separator glyph) a new column. Photos of the sheet (Android's OCR) aren't read here.
//
// A race: { id, date, name, place, discipline, circuit, notes, results: [{ category, position, bib, name, year, club, time, points, status, note }] }

/** How a racer's race ended: an index, as Android stores it. */
export const FINISHED = 0, DNS = 1, DNF = 2, DSQ = 3;

const SPACE_GAP = 2.5, COLUMN_GAP = 6, SAME_LINE = 2; // pt

/** glyphs: { page, x, y (downwards), width, text } in PDF points → every page's lines, top to bottom, each as its columns. */
export function glyphLines(glyphs) {
  const pages = new Map();
  glyphs.forEach(g => { if (!pages.has(g.page)) pages.set(g.page, []); pages.get(g.page).push(g); });
  return [...pages].sort(([a], [b]) => a - b).flatMap(([, page]) => {
    const rows = [];
    page.sort((a, b) => a.y - b.y).forEach(g => { const last = rows.at(-1); if (last && g.y - last[0].y < SAME_LINE) last.push(g); else rows.push([g]); });
    return rows.map(row => {
      const fields = [];
      let cur = '', end = null;
      const close = () => { if (cur.trim()) fields.push(cur.trim()); cur = ''; end = null; };
      for (const g of row.sort((a, b) => a.x - b.x)) {
        if (!g.text.trim()) continue; // spaces are judged by the gaps, the PDF's own are unreliable
        if (/[\uFFFD\p{Cc}\p{Co}]/u.test(g.text)) { close(); continue; }
        if (end != null) { const gap = g.x - end; if (gap > COLUMN_GAP) close(); else if (gap > SPACE_GAP) cur += ' '; }
        cur += g.text; end = g.x + g.width;
      }
      close();
      return fields;
    }).filter(f => f.length);
  });
}

const digits = s => /^\d+$/.test(s), letters = s => /\p{L}/u.test(s), digitCount = s => (s.match(/\d/g) ?? []).length;
const tight = s => s.toUpperCase().replaceAll(' ', '');
const CATEGORY = /^[\p{L}']+-(MASCHIL|FEMMINIL|MASCHI|FEMMIN)\p{L}*$/iu;
const DISCIPLINES = ['SLALOM', 'GIGANTE', 'SUPER', 'DISCESA', 'PARALLELO', 'COMBINATA', 'CROSS'];
const isDiscipline = h => DISCIPLINES.some(d => tight(h).includes(d));
const words = f => f.flatMap(x => x.split(' ')).filter(Boolean);

/** A category heading: words only (a stray one- or two-digit number aside), ending in a sex. */
function isCategory(f) {
  const w = words(f);
  return !w.some(x => /\d/.test(x) && !/^\d{1,2}$/.test(x)) && CATEGORY.test(w.filter(x => !digits(x)).join(''));
}

/** Reads a results PDF's glyphs → { title, discipline, place, date, results }, or null when it has no result rows. */
export function parseRaceResults(glyphs) {
  const lines = glyphLines(glyphs).map(f => f.map(x => x.replaceAll(',', '.').replaceAll('’', "'")));
  const end = lines.findIndex(f => f.some(x => x.startsWith('Codex') || x.startsWith('POS')));
  const header = lines.slice(0, end > 0 ? end : 4);
  // The discipline's line ("SLALOM SPECIALE"); the title is two lines above it (a circuit's own line between), or the first.
  const at = header.findIndex(f => f.some(isDiscipline));
  let discipline = '';
  if (at >= 0) {
    const f = header[at], i = f.findIndex(isDiscipline), rest = f.slice(i + 1), stop = rest.findIndex(x => !/^[\p{Lu} ]+$/u.test(x));
    discipline = [f[i], ...rest.slice(0, stop < 0 ? rest.length : stop)].join(' ');
  }
  const title = (lines[at >= 2 ? at - 2 : 0] ?? []).join(' ');
  // "LOCALITA' | Nevegal"
  const local = lines.find(f => f[0].toUpperCase().startsWith('LOCAL'));
  const place = local ? local[0].split(' ').slice(1).join(' ') || local[1] || '' : '';
  // The footer's day (01-02-2026) or the header's (1/ 2/2026).
  let date = null;
  for (const f of lines) {
    const m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/.exec(f.join('').replaceAll(' ', ''));
    if (!m) continue;
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, d = new Date(iso + 'T00:00Z');
    if (!isNaN(d) && d.toISOString().startsWith(iso)) date = iso;
    break;
  }
  const results = [];
  let category = '', status = FINISHED;
  for (const f of lines) {
    const line = tight(f.join(' '));
    if (isCategory(f)) { category = tidyCategory(words(f).filter(w => !digits(w)).join(' ')); status = FINISHED; continue; }
    if (line.startsWith('NONPARTIT')) { status = DNS; continue; }
    if (line.startsWith('NONARRIVAT')) { status = DNF; continue; }
    if (line.startsWith('SQUALIFICAT')) { status = DSQ; continue; }
    const r = category && resultRow(f, category, status);
    if (!r) continue;
    // No placing on a finisher: a tie (same time as above, same placing), else the next.
    const above = results.findLast(x => x.category === category && x.position != null);
    if (r.status === FINISHED && r.position == null && above) r.position = above.time === r.time ? above.position : above.position + 1;
    results.push(r);
  }
  return results.length ? { title, discipline, place, date, results } : null;
}

/** A racer's row: [placing,] bib, code, name, year, committee, club code, club, [time, points | note]. */
function resultRow(fields, category, status) {
  const f = words(fields); // whatever columns they came in: "3 752642", "45. 91"
  const yearAt = f.findIndex((x, i) => i >= 2 && /^(19|20)\d{2}$/.test(x) && f.slice(0, i).some(letters));
  if (yearAt < 0) return null;
  // The name: the words before the year, back to the numbers.
  const nameEnd = f.slice(0, yearAt).findLastIndex(letters);
  let nameStart = nameEnd;
  while (nameStart > 0 && letters(f[nameStart - 1])) nameStart--;
  const numbers = f.slice(0, nameStart);
  if (!numbers.length || !numbers.every(digits)) return null;
  // Placing and bib, then the FISI code (4+ digits). Who didn't start, finish or was disqualified has no placing: their
  // first number is the bib. A finisher's are placing and bib, or just the bib when the placing is a tie's blank.
  const codeAt = numbers.findIndex(x => x.length >= 4), lead = codeAt < 0 ? numbers : numbers.slice(0, codeAt);
  const placed = status === FINISHED && lead.length >= 2;
  const bib = (placed ? lead[1] : lead[0]) ?? null;
  // After the year: the committee (VE), the club code, the club's words, then time and points or a note.
  let i = yearAt + 1;
  if (i < f.length && /^\p{L}{1,3}$/u.test(f[i])) i++;
  while (i < f.length && digits(f[i])) i++;
  const clubStart = i;
  while (i < f.length && letters(f[i]) && digitCount(f[i]) < 2 && !f[i].toUpperCase().startsWith('PORTA')) i++;
  const rest = f.slice(i), noteAt = rest.findIndex(x => letters(x) && digitCount(x) < 2);
  const [time, points] = timeAndPoints(noteAt < 0 ? rest : rest.slice(0, noteAt));
  return { category, position: placed ? Number(lead[0]) : null, bib: bib && Number(bib), name: f.slice(nameStart, nameEnd + 1).join(' '), year: Number(f[yearAt]),
    club: f.slice(clubStart, i).join(' '), time, points, status: status === FINISHED && !time ? DNF : status, note: noteAt < 0 ? '' : rest.slice(noteAt).join(' ') };
}

/** The time and points from the numbers after the club, however they were drawn: "45.91 100", "47. 18 40", "1'03.34 8", "1 03 34". */
export function timeAndPoints(list) {
  const g = list.flatMap(w => w.split(/[.'’]/)).filter(digits), n = x => x == null ? null : Number(x);
  if (g.length >= 2 && g[0].length === 1 && g[1].length === 4) return [`${g[0]}'${g[1].slice(0, 2)}.${g[1].slice(2)}`, n(g[2])];
  if (g.length >= 3 && g[0].length === 1 && g[1].length === 2 && g[2].length === 2 && Number(g[1]) < 60) return [`${g[0]}'${g[1]}.${g[2]}`, n(g[3])];
  if (g.length >= 2 && g[0].length <= 2 && g[1].length === 2) return [`${g[0]}.${g[1]}`, n(g[2])];
  return ['', null];
}

/** FISI's age groups and sexes, to mend a category drawn with odd spaces ("SUPERBABY-FEMMINILE" → "SUPER BABY - FEMMINILE"). */
const CATEGORY_WORDS = new Map(['SUPER BABY', 'BABY', 'CUCCIOLI', 'RAGAZZI', 'ALLIEVI', 'ASPIRANTI', 'GIOVANI', 'SENIOR', 'MASTER', 'CHILDREN', 'PULCINI', 'FEMMINILE', 'MASCHILE'].map(w => [tight(w), w]));
const tidyCategory = c => c.split('-').map(p => CATEGORY_WORDS.get(tight(p)) ?? p.trim()).join(' - ');

/** The World Cup points table most circuits use: 1st 100, 2nd 80 … 30th 1. */
const CUP_POINTS = [100, 80, 60, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const cupPoints = position => position == null ? null : CUP_POINTS[position - 1] ?? null;

// ── Who is who ──────────────────────────────────────────────────────────────────────────────────────────────────────

const nameWords = name => name.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/['’`]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** A results name reduced to compare: its letters in order, lowercase, no accents, apostrophes or spaces. */
export const nameKey = name => nameWords(name).join('');

/** Every nameKey a squad member's name can appear as in results: their words in any order ("Nora Dal Pra" is "DAL PRA Nora"). */
export function squadKeys(name) {
  const orders = w => w.length <= 1 ? [w] : w.flatMap((x, i) => orders(w.filter((_, j) => j !== i)).map(o => [x, ...o]));
  return new Set(orders(nameWords(name).slice(0, 5)).map(o => o.join(''))); // 5! orders at most
}
/** Who a result is, the way the standings tell racers apart: same letters (in any order), same year. */
export const racerKey = (name, year) => `${[...nameKey(name)].sort().join('')}|${year ?? ''}`;
/** A category reduced to compare across races ("SUPERBABY - FEMMINILE" = "SUPER BABY - FEMMINILE"). */
export const categoryKey = c => c.toUpperCase().replace(/[^\p{L}]/gu, '');
/** "SUPER BABY - FEMMINILE" → "Super baby - Femminile"; also for titles and places. */
export const sentenceCase = s => s.trim().split(' - ').map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' - ');

// ── Standings ───────────────────────────────────────────────────────────────────────────────────────────────────────

function groupBy(list, key) { const m = new Map(); list.forEach(x => { const k = key(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); }); return m; }

/** Every result with its race's id, oldest race first, so a racer's latest club and spelling come last. */
export const allResults = races => [...races].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).flatMap(r => r.results.map(x => ({ ...x, raceId: r.id })));

/** Placings among one year's racers, from their placings overall (in order): 1, 2, 3 …, a tie sharing one and the next skipping; null stays null. */
export function yearRanks(positions) {
  let counted = 0, lastPos = null, rank = 0;
  return positions.map(p => { if (p == null) return null; counted++; if (p !== lastPos) rank = counted; lastPos = p; return rank; });
}

/** Only [year]'s racers, each race's category ranked again among them, with the cup table's points for that rank. */
export const forYear = (results, year) => [...groupBy(results.filter(r => r.year === year), r => `${r.raceId}|${categoryKey(r.category)}`).values()].flatMap(rows => {
  const sorted = [...rows].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || 0), ranks = yearRanks(sorted.map(r => r.position));
  return sorted.map((r, i) => ({ ...r, position: ranks[i], points: cupPoints(ranks[i]) }));
});

/** Standings per category, in order of appearance: each racer's points over all their races, most first (then the better best placing);
 *  rank: the same points share one. Rows: { key, name, year, club, points, races, best, rank }. */
export const circuitStandings = results => [...groupBy(results, r => categoryKey(r.category)).values()].map(inCategory => {
  const rows = [...groupBy(inCategory, r => racerKey(r.name, r.year))].map(([key, mine]) => {
    const { name, year, club } = mine.at(-1), placed = mine.map(r => r.position).filter(p => p != null);
    return { key, name, year, club, points: mine.reduce((n, r) => n + (r.points ?? 0), 0), races: new Set(mine.map(r => r.raceId)).size, best: placed.length ? Math.min(...placed) : null };
  }).sort((a, b) => b.points - a.points || (a.best ?? 1e9) - (b.best ?? 1e9) || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1; });
  return { category: inCategory[0].category, rows };
});

/** One category's standings among the racers born in [year]. */
export const yearStandings = (results, category, year) => circuitStandings(forYear(results.filter(r => categoryKey(r.category) === categoryKey(category)), year))[0]?.rows ?? [];

/** [key]'s results (oldest first), each with their placing and cup points among their birth year. */
export const racerRaces = (results, key) => results.filter(r => racerKey(r.name, r.year) === key).map(r => {
  const mine = r.year == null ? null : forYear(results.filter(x => x.raceId === r.raceId && categoryKey(x.category) === categoryKey(r.category)), r.year)
    .find(x => racerKey(x.name, x.year) === key);
  return { ...r, yearRank: mine?.position ?? null, yearPoints: mine?.points ?? null };
});

/** [key]'s place in each circuit they raced in, overall and among their year. */
export const circuitPlaces = (races, key) => [...groupBy(races.filter(r => r.circuit.trim()), r => r.circuit.trim())].flatMap(([circuit, list]) => {
  const results = allResults(list), cat = circuitStandings(results).find(c => c.rows.some(r => r.key === key));
  if (!cat) return [];
  const me = cat.rows.find(r => r.key === key), inYear = me.year == null ? null : yearStandings(results, cat.category, me.year).find(r => r.key === key);
  return [{ circuit, category: cat.category, rank: me.rank, of: cat.rows.length, points: me.points, yearRank: inYear?.rank ?? null, yearPoints: inYear?.points ?? null }];
});
