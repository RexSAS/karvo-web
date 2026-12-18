// Races on the iPhone, as Android 4.0 (ui/racers RaceScreen, StandingsScreen, ResultsRacerScreen): each race with its
// official results read from the organisers' PDF (everyone in it, your athletes in gold), races grouped by circuit with
// its standings, and a page for anyone in the results. Reading photos of the sheet is Android only.
import { parseRaceResults, squadKeys, nameKey, racerKey, sentenceCase, categoryKey, allResults, circuitStandings, yearStandings, yearRanks, cupPoints,
  racerRaces, circuitPlaces } from '../../domain/races.js';
import { disciplineLabel } from '../../domain/racers.js';
import { today } from '../../domain/dates.js';
import { changeRacers } from './athletes.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t, tn, locale, getLang } from './i18n.js';

const CUP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 15v5M8 20h8"/></svg>';
export const raceKey = id => `race:${id}`; // its PDF, in IndexedDB
const racesOf = state => state.snapshot.racers.races ?? [];
const label = d => disciplineLabel(d, getLang());
const day = (d, weekday = 'short', month = 'short') => new Date(d + 'T12:00').toLocaleDateString(locale(), { weekday, day: 'numeric', month, year: 'numeric' });
const join = (...parts) => [...new Set(parts.map(p => p == null ? '' : String(p)).filter(p => p.trim()))].join(' · ');
const raceName = r => r.name || label(r.discipline) || t('athRace');
const mineOf = state => new Set(state.snapshot.racers.squad.flatMap(x => [...squadKeys(x.name)]));
const statusLabel = s => ['', t('athRaceDns'), t('athRaceDnf'), t('athRaceDsq')][s] ?? '';
const newest = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
const key = (v, l, gold) => `<div><b${gold ? ' style="color:var(--gold)"' : ''}>${esc(String(v))}</b><span>${esc(l)}</span></div>`;

/** The Races view: a foldable group per circuit (the one with the newest race first, no circuit last) with its standings and races. */
export function racesHtml(state) {
  const groups = new Map(), sel = state.athSel;
  newest(racesOf(state)).forEach(r => { const k = r.circuit.trim(); groups.set(k, [...(groups.get(k) ?? []), r]); });
  if (!groups.size) return `<div class="m-empty"><img class="kevin" src="img/kevin-athletes.svg" alt="" width="200" height="193">${esc(t('athRacesEmpty'))}</div>`;
  return [...groups].sort(([a], [b]) => (a === '') - (b === '')).map(([circuit, list]) => fold('races:' + circuit, circuit || t('athRacesNoCircuit'), list.length, groups.size === 1, state.raceFolds ??= {},
    (circuit && list.some(r => r.results.length) ? `<button class="m-standings" data-standings="${esc(circuit)}">${CUP}<b>${esc(t('athStandings'))}</b></button>` : '')
    + list.map(r => `<button class="m-sess held" data-race="${r.id}" ${sel ? `aria-pressed="${sel.has(r.id)}"` : ''}><span><b>${esc(raceName(r))}</b><small>${esc(join(day(r.date), r.place, label(r.discipline)))}</small></span></button>`).join(''))).join('');
}

/** A foldable group; [folds] remembers what was opened or closed while its page lives. */
const fold = (id, title, count, open, folds, html) =>
  `<details class="m-group" data-fold="${esc(id)}" ${folds[id] ?? open ? 'open' : ''}><summary><b>${esc(title)}</b><em>${esc(String(count))}</em></summary>${html}</details>`;
export const wireFolds = (el, folds) => el.querySelectorAll('[data-fold]').forEach(d => { d.ontoggle = () => { folds[d.dataset.fold] = d.open; }; });

/** A category's birth years, oldest first; none when there's only one (its column would repeat the overall). */
const yearsOf = rows => { const y = [...new Set(rows.map(r => r.year).filter(Boolean))].sort(); return y.length > 1 ? y : []; };
const yearHeader = years => years.length ? `<div class="m-res head"><i></i><span></span><em>${esc(t('athRaceTotal'))}</em>${years.map(y => `<u>${y}</u>`).join('')}<s></s></div>` : '';

/** One line of results or standings: placing, name (gold for your athletes), detail, time or points; then a column per birth year, filled in their own. */
function row({ lead, name, detail, value = '', extra = null, gold = false, years = [], year, rank, points, attrs = '' }) {
  const tag = attrs ? 'button' : 'div';
  return `<${tag} class="m-res${gold ? ' mine' : ''}" ${attrs}><i>${esc(String(lead))}</i><span><b>${esc(name)}</b>${detail ? `<small>${esc(detail)}</small>` : ''}</span>
    <em>${esc(String(value))}${extra != null && extra !== '' ? `<small>${esc(String(extra))}</small>` : ''}</em>${years.map(y => `<u>${y === year && rank != null ? `${rank}°<small>${points ?? ''}</small>` : ''}</u>`).join('')}${years.length ? '<s>pt</s>' : ''}</${tag}>`;
}

/** A race: who and where, your athletes first, then everyone by category (yours open). */
export function renderRace(view, state, actions) {
  const r = racesOf(state).find(x => x.id === state.page.id);
  if (!r) { view.innerHTML = ''; return; }
  const mine = mineOf(state), ours = r.results.filter(x => mine.has(nameKey(x.name))), best = Math.min(...ours.map(x => x.position ?? Infinity));
  const long = day(r.date, 'long', 'long'), fact = (l, v) => v?.trim() ? `<div class="fact"><span>${esc(l)}</span><b>${esc(v)}</b></div>` : '';
  const pt = x => x.points == null ? null : `${x.points} pt`;
  const cats = new Map();
  r.results.forEach(x => cats.set(x.category, [...(cats.get(x.category) ?? []), x]));
  view.innerHTML = `<div class="m-card m-summary"><h3>${esc(raceName(r))}</h3><p>${esc(long[0].toUpperCase() + long.slice(1))}</p>
      ${r.results.length ? `<div class="m-keys">${key(r.results.length, t('athDetailRacers'))}${key(ours.length, t('athDetailYours'), true)}${key(isFinite(best) ? `${best}°` : '—', t('athDetailBest'))}</div>` : ''}
      ${fact(t('athTrainingPlace'), r.place)}${fact(t('athRaceCircuit'), r.circuit)}${fact(t('athDisciplineName'), label(r.discipline))}
      ${r.notes ? `<h4>${esc(t('notes'))}</h4><p class="notes">${esc(r.notes)}</p>` : ''}
      <div class="btns">${r.pdf ? `<button class="btn" data-original>${esc(t('athRaceOriginal'))}</button>` : ''}<button class="btn" data-edit>${esc(t('edit'))}</button></div></div>
    ${ours.length ? `<div class="m-card"><h2>${esc(t('athDetailYourAthletes'))}</h2>${[...ours].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.name.localeCompare(b.name)).map(x =>
      row({ lead: x.position ?? statusLabel(x.status), name: x.name, detail: join(x.category, x.note), value: x.time, extra: pt(x), gold: true, attrs: racerAttrs(x) })).join('')}</div>` : ''}
    ${[...cats].map(([category, rows]) => {
      const years = yearsOf(rows), n = rows.filter(x => mine.has(nameKey(x.name))).length, rank = new Map();
      years.forEach(y => { const of = rows.filter(x => x.year === y); yearRanks(of.map(x => x.position)).forEach((k, i) => rank.set(of[i], k)); });
      return `<div class="m-card">${fold(category, category, n ? `${n} · ${rows.length}` : rows.length, n > 0, state.page.folds ??= {}, yearHeader(years) + rows.map(x =>
        row({ lead: x.position ?? statusLabel(x.status), name: x.name, detail: join(x.club, x.year, x.note), value: x.time, extra: years.length ? x.points : pt(x), gold: mine.has(nameKey(x.name)),
          years, year: x.year, rank: rank.get(x), points: cupPoints(rank.get(x)), attrs: racerAttrs(x) })).join(''))}</div>`;
    }).join('')}`;
  wireFolds(view, state.page.folds ?? {});
  wireOpens(view, state, actions);
  view.querySelector('[data-edit]').onclick = () => openRaceForm(r, state, actions);
  view.querySelector('[data-original]')?.addEventListener('click', () => showOriginal(state, r.id));
}

const racerAttrs = x => `data-who="${esc(x.name)}" data-year="${x.year ?? ''}"`;

/** Taps on a race, a circuit or someone in the results open their page (a racer opened from a circuit is about that circuit). */
export function wireOpens(view, state, actions, circuit = null) {
  view.ontouchstart = view.ontouchmove = view.ontouchend = view.oncontextmenu = null;
  view.onclick = e => {
    const b = e.target.closest('[data-race], [data-standings], [data-who]');
    if (!b) return;
    const d = b.dataset;
    if (d.race) actions.openPage({ kind: 'race', id: Number(d.race), from: state.page });
    else if (d.standings) actions.openPage({ kind: 'standings', circuit: d.standings, from: state.page });
    else actions.openPage({ kind: 'racer', name: d.who, year: Number(d.year) || null, circuit, from: state.page });
  };
}

/** A circuit's standings: per category everyone's points added up, with a column for each birth year's own standings. */
export function renderStandings(view, state, actions) {
  const { circuit } = state.page, races = racesOf(state).filter(r => r.circuit.trim() === circuit), results = allResults(races), mine = mineOf(state);
  const n = races.filter(r => r.results.length).length;
  view.innerHTML = `<p class="m-note">${esc(tn('athStandingsRaces', n))}</p>${circuitStandings(results).map(({ category, rows }) => {
    const ours = rows.filter(s => mine.has(nameKey(s.name))).length, years = yearsOf(rows);
    const inYear = new Map(years.flatMap(y => yearStandings(results, category, y)).map(s => [s.key, s]));
    return `<div class="m-card">${fold(category, category, ours ? `${ours} · ${rows.length}` : rows.length, ours > 0, state.page.folds ??= {}, yearHeader(years) + rows.map(s =>
      row({ lead: s.rank, name: s.name, detail: join(s.club, s.year, tn('athStandingsRaces', s.races)), value: s.points, extra: s.best && t('athStandingsBest', s.best), gold: mine.has(nameKey(s.name)),
        years, year: s.year, rank: inYear.get(s.key)?.rank, points: inYear.get(s.key)?.points, attrs: racerAttrs(s) })).join(''))}</div>`;
  }).join('')}`;
  wireFolds(view, state.page.folds ?? {});
  wireOpens(view, state, actions, circuit);
}

/** Someone's circuits and races, newest first: their cards on a racer's page and on an athlete's. [keys]: every way they're spelt. */
function resultCards(races, keys, year) {
  const all = allResults(races), theirs = keys.flatMap(k => racerRaces(all, k)), byId = new Map(races.map(r => [r.id, r])), years = year ? [year] : [];
  const circuits = keys.flatMap(k => circuitPlaces(races, k)).filter((c, i, a) => a.findIndex(x => x.circuit === c.circuit) === i);
  const rows = newest(theirs.map(x => ({ ...x, id: x.raceId, date: byId.get(x.raceId).date })));
  return { theirs: rows, html: (circuits.length ? `<div class="m-card"><h2>${esc(t('athRacerCircuits'))}</h2>${yearHeader(years)}${circuits.map(c =>
      row({ lead: c.rank, name: c.circuit, detail: join(c.category, t('athRacerOfN', c.of)), value: c.points, years, year, rank: c.yearRank, points: c.yearPoints, attrs: `data-standings="${esc(c.circuit)}"` })).join('')}</div>` : '')
    + (rows.length ? `<div class="m-card"><h2>${esc(t('athRaces'))}</h2>${yearHeader(years)}${rows.map(x => {
      const r = byId.get(x.raceId);
      return row({ lead: x.position ?? statusLabel(x.status), name: raceName(r), detail: join(day(r.date), r.place, label(r.discipline), x.category), value: x.time,
        extra: x.points == null ? null : years.length ? x.points : `${x.points} pt`, years, year, rank: x.yearRank, points: x.yearPoints, attrs: `data-race="${r.id}"` });
    }).join('')}</div>` : '') };
}

/** An athlete's circuits and races, found by name in the results ('' when they have none). */
export function athleteResultsHtml(state, athlete) {
  const names = squadKeys(athlete.name), found = allResults(racesOf(state)).filter(x => names.has(nameKey(x.name))).reverse();
  return resultCards(racesOf(state), [...new Set(found.map(x => racerKey(x.name, x.year)))], found[0]?.year ?? athlete.birthYear).html;
}

/** Anyone in the results: club, year, category, their numbers, circuits and races; in one circuit, or over all ("Lifetime"). */
export function renderRacer(view, state, actions) {
  const { name, year, circuit } = state.page, races = racesOf(state).filter(r => !circuit || r.circuit.trim() === circuit);
  const { theirs, html } = resultCards(races, [racerKey(name, year)], year), placings = theirs.map(x => x.position).filter(p => p != null);
  const sum = f => theirs.reduce((n, x) => n + (x[f] ?? 0), 0);
  const athlete = state.snapshot.racers.squad.find(x => squadKeys(x.name).has(nameKey(name)));
  view.innerHTML = `<div class="m-card"><p class="m-ath-who">${esc(join(theirs[0]?.club, year, theirs[0]?.category))}</p>${circuit ? `<p class="m-ath-circuit">${esc(circuit)}</p>` : ''}
      <div class="m-keys">${key(new Set(theirs.map(x => x.raceId)).size, t('athRacerRaces'))}${key(sum('points'), t('athRacerPoints'))}${year ? key(sum('yearPoints'), t('athRacerPointsYear', year)) : key('—', t('athRacerPointsYearNone'))}
        ${key(placings.length ? `${Math.min(...placings)}°` : '—', t('athRacerBest'))}${key(placings.filter(p => p <= 3).length, t('athRacerPodiums'))}${key(placings.filter(p => p === 1).length, t('athRacerWins'))}</div>
      ${circuit || athlete ? `<div class="btns">${circuit ? `<button class="btn" data-lifetime>${esc(t('athRacerLifetime'))}</button>` : ''}${athlete ? `<button class="btn" data-athlete>${esc(t('athRacerOpenAthlete'))}</button>` : ''}</div>` : ''}</div>${html}`;
  wireOpens(view, state, actions);
  view.querySelector('[data-lifetime]')?.addEventListener('click', () => actions.openPage({ kind: 'racer', name, year, circuit: null, from: state.page }));
  view.querySelector('[data-athlete]')?.addEventListener('click', () => actions.openPage({ kind: 'athlete', id: athlete.id, from: state.page }));
}

async function showOriginal(state, id) {
  const s = openSheet(`<div class="m-original"><div class="btns"><button class="btn" data-close>${esc(t('close'))}</button></div><div class="pages"><p class="m-note">${esc(t('athRaceReading'))}</p></div></div>`);
  s.el.querySelector('[data-close]').onclick = s.close;
  const pages = s.el.querySelector('.pages');
  try {
    const blob = await state.store.loadKey(raceKey(id)), { showPdf } = await import('./pdf.js');
    await showPdf(blob, pages);
    pages.querySelector('p').remove();
  } catch (e) { console.error(e); pages.innerHTML = `<p class="m-note">${esc(t('athRaceOriginalFailed'))}</p>`; }
}

/** One of Setup's disciplines when it's the same as the sheet's ("SLALOM SPECIALE" → Slalom, "SLALOM GIGANTE" → Gigante), else as printed. */
export function knownDiscipline(printed, disciplines) {
  const p = categoryKey(printed).replace(/^SLALOM(?=GIGANTE|SUPER)/, '');
  return p && (disciplines.find(d => categoryKey(d) && p.startsWith(categoryKey(disciplineLabel(d, 'it')))) ?? sentenceCase(printed));
}

/** The race form: the fields, and the results read from a PDF (they fill what's still empty and replace the results there). */
export function openRaceForm(race, state, actions) {
  const r = state.snapshot.racers, races = newest(racesOf(state));
  const past = f => [...new Set(races.map(x => x[f].trim()).filter(Boolean))], places = [...new Set([...past('place'), ...r.sessions.map(s => s.place.trim()).filter(Boolean)])];
  const list = (id, xs) => `<datalist id="${id}">${xs.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
  const options = d => ['', ...new Set([...r.disciplines, d].filter(Boolean))].map(x => `<option value="${esc(x)}" ${x === d ? 'selected' : ''}>${esc(x ? label(x) : '—')}</option>`).join('');
  let results = race?.results ?? [], pdf = null;
  const s = openSheet(`<form novalidate><h3>${esc(t(race ? 'athRace' : 'athRaceNew'))}</h3>
    <button type="button" class="btn" data-pdf></button><p class="m-note" data-state role="status"></p>
    <label for="rc-date">${esc(t('date'))}</label><input type="date" id="rc-date" value="${esc(race?.date ?? today())}">
    <label for="rc-name">${esc(t('athRaceName'))}</label><input id="rc-name" maxlength="60" list="rc-names" autocomplete="off" placeholder="${esc(t('athRaceNameHint'))}" value="${esc(race?.name ?? '')}">${list('rc-names', past('name'))}
    <label for="rc-circuit">${esc(t('athRaceCircuit'))}</label><input id="rc-circuit" maxlength="60" list="rc-circuits" autocomplete="off" placeholder="${esc(t('athRaceCircuitHint'))}" value="${esc(race?.circuit ?? '')}">${list('rc-circuits', past('circuit'))}
    <label for="rc-place">${esc(t('athTrainingPlace'))}</label><input id="rc-place" list="rc-places" autocomplete="off" value="${esc(race?.place ?? '')}">${list('rc-places', places)}
    <label for="rc-disc">${esc(t('athDisciplineName'))}</label><select class="m-input" id="rc-disc">${options(race?.discipline ?? '')}</select>
    <label for="rc-notes">${esc(t('notes'))}</label><textarea id="rc-notes" rows="2">${esc(race?.notes ?? '')}</textarea>
    <div class="btns">${race ? `<button type="button" class="btn danger" data-del>${esc(t('delete'))}</button>` : ''}<button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary" data-save>${esc(t('save'))}</button></div></form>`);
  const $ = q => s.el.querySelector(q), mine = mineOf(state);
  const say = (text = results.length ? t('athRaceFound', results.length, results.filter(x => mine.has(nameKey(x.name))).length) : t('athRaceImportHint')) => {
    $('[data-state]').textContent = text;
    $('[data-pdf]').textContent = t(results.length ? 'athRaceReplace' : 'athRaceFromPdf');
  };
  const busy = on => { $('[data-pdf]').disabled = $('[data-save]').disabled = on; };
  say();
  $('[data-pdf]').onclick = () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/pdf,.pdf' });
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      busy(true); say(t('athRaceReading'));
      let found;
      try { const { readGlyphs } = await import('./pdf.js'); found = parseRaceResults(await readGlyphs(file)); }
      catch (e) { console.error(e); busy(false); return say(t(navigator.onLine ? 'athRaceImportFailed' : 'athRaceOffline')); }
      busy(false);
      if (!found) return say(t('athRaceImportFailed'));
      pdf = file;
      results = found.results.map(x => ({ ...x, category: sentenceCase(x.category) }));
      const title = sentenceCase(found.title).slice(0, 60), fill = (q, v) => { if (!$(q).value.trim()) $(q).value = v; };
      fill('#rc-name', title); fill('#rc-circuit', title); fill('#rc-place', found.place);
      if (found.date) $('#rc-date').value = found.date;
      if (!$('#rc-disc').value && found.discipline) $('#rc-disc').innerHTML = options(knownDiscipline(found.discipline, r.disciplines));
      say();
    };
    input.click();
  };
  $('[data-cancel]').onclick = s.close;
  $('[data-del]')?.addEventListener('click', async () => {
    if (!confirm(t('athRaceDeleteQuestion'))) return;
    s.close();
    await changeRacers(state, x => ({ ...x, races: x.races.filter(q => q.id !== race.id) }));
    if (!racesOf(state).some(q => q.id === race.id)) actions.back();
  });
  $('form').onsubmit = async e => {
    e.preventDefault();
    const v = q => $(q).value.trim(), date = v('#rc-date');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return $('#rc-date').focus();
    const next = { id: race?.id ?? Date.now() /* never reused: a kept copy may still point at an older PDF */, date, name: v('#rc-name'), place: v('#rc-place'), discipline: $('#rc-disc').value, circuit: v('#rc-circuit'), notes: v('#rc-notes'), results };
    s.close();
    // The PDF first, so "Show original" only shows with something to show; without room for it the results still go in.
    const kept = pdf ? await state.store.saveKey(raceKey(next.id), pdf).then(() => true, () => false) : race?.pdf ?? false;
    await changeRacers(state, x => ({ ...x, races: race ? x.races.map(q => q.id === race.id ? { ...next, pdf: kept } : q) : [...(x.races ?? []), { ...next, pdf: kept }] }));
    if (!race && next.circuit) (state.raceFolds ??= {})['races:' + next.circuit] = true;
    if (!race) actions.openPage({ kind: 'race', id: next.id, from: null });
  };
}
