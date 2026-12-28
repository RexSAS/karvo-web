// Athletes on the iPhone, as Android 4.0 (ui/racers): for instructors who also coach a team. Switched on in Settings,
// it adds a tab with Sessions and Statistics, a Setup page (athletes with sections, disciplines) and a page per athlete.
// The data lives in the snapshot's `racers` (domain/racers.js) and rides along in backups and to a linked PC.
import { held, disciplineCounts, racerCounts, averageAttendance, monthlyCounts, sessionStatus, savedSession, racerAttendance,
  bySection, sectionNamed, renameSection, disciplineLabel, nextId } from '../../domain/racers.js';
import { colorsOf, donut, grid } from '../racers.js';
import { today } from '../../domain/dates.js';
import { openSheet } from './sheet.js';
import { openSummary, PENCIL } from './summary.js';
import { esc } from '../html.js';
import { t, tn, locale, getLang } from './i18n.js';
import { racesHtml, raceKey, wireFolds, athleteResultsHtml, wireOpens } from './races.js';
import { sessionVideosHtml, racerVideosHtml, wireVideos, videoKey } from './videos.js';

export const ATHLETE_ICON = '<svg viewBox="0 0 50 50" fill="currentColor"><path d="M44.17 18.64c2.12 0 3.83-1.73 3.83-3.86s-1.71-3.85-3.83-3.85c-2.11 0-3.82 1.72-3.82 3.85s1.72 3.86 3.82 3.86m-1.08 26.44L2.79 21.22L2 22.58l40.28 23.87c1.85 1.11 4.23.5 5.33-1.37l-1.34-.81a2.313 2.313 0 0 1-3.19.81zm3.88-17.91l-6.85-4.03l-.79-10.34a4.18 4.18 0 0 0-1.76-3.03L27.7 3.88a5.03 5.03 0 0 0-7.04 1.4c-.86 1.29-1.1 2.92-.68 4.24l2.68 8.84l-8.08 2.6a3.16 3.16 0 0 0-1.93 2.54c-.21 1.72 1.06 2.86 2.77 3.06c.39.05.65-.07 1.01-.16l11.03-3.68c.81-.3 1.69-1.11 1.78-1.81c.06-.51.23-.95.12-1.25l-1.68-6.05l6.63 3.98l.8 5.8c.07 1.01.53 1.74 1.3 2.18l8.67 5.11c.95.53 2.15.17 2.67-.8c.53-.96.17-2.18-.78-2.7z"/></svg>';

const label = d => d.trim() ? disciplineLabel(d, getLang()) : t('athRacersStatsNoDiscipline');
const WORDS = () => ({ locale: locale(), label, disciplines: t('athDisciplinesWord') });
const dayLong = d => { const s = new Date(d + 'T12:00').toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
const dayShort = d => new Date(d + 'T12:00').toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const sub = s => [s.place, s.discipline && label(s.discipline)].filter(x => x?.trim()).join(' · ');
const born = r => r.birthYear ? t('athRacerBorn', r.birthYear) : '';

/** Changes the Athletes data (one save; a failed one says so). A video whose session or athlete is gone goes too, and
 *  its recording, like a deleted race's PDF, leaves the iPhone. */
export function changeRacers(state, fn) {
  let dropped = [];
  return state.source.apply(s => {
    const r = fn(s.racers), sess = new Set(r.sessions.map(x => x.id)), squad = new Set(r.squad.map(x => x.id));
    const videos = (r.videos ?? []).filter(v => sess.has(v.trainingId) && squad.has(v.racerId));
    const races = new Set((r.races ?? []).map(x => x.id));
    dropped = [...(s.racers.videos ?? []).filter(v => !videos.some(x => x.id === v.id)).map(v => videoKey(v.id)),
      ...(s.racers.races ?? []).filter(x => !races.has(x.id)).map(x => raceKey(x.id))];
    return { ...s, racers: { ...r, videos } };
  }).then(() => dropped.forEach(k => state.store.removeKey(k).catch(() => {})), () => alert(t('saveFailed')));
}

// ── The tab: Sessions | Races | Statistics ─────────────────────────────────────────────────────────────────────────────────

export function renderAthletes(view, state, actions) {
  const r = state.snapshot.racers, sel = state.athSel, onRaces = state.athView === 'races';
  const pills = `<div class="m-seg" role="tablist">${[['sessions', t('athRacersSessions')], ['races', t('athRaces')], ['stats', t('athRacersStatistics')]].map(([k, l]) =>
    `<button role="tab" data-ath-view="${k}" aria-selected="${(state.athView ?? 'sessions') === k}">${esc(l)}</button>`).join('')}</div>`;
  if ((state.athView ?? 'sessions') === 'stats') view.innerHTML = pills + statsHtml(r);
  else {
    const now = today(), sessions = [...r.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    view.innerHTML = (sel ? `<div class="m-selbar"><button class="m-icon" data-sel-cancel aria-label="${esc(t('cancel'))}">✕</button><strong>${esc(t('selectedCount', sel.size))}</strong>
      <button class="btn small" data-sel-edit ${sel.size ? '' : 'disabled'}>${esc(t('edit'))}</button><button class="btn small danger" data-sel-del ${sel.size ? '' : 'disabled'}>${esc(t('delete'))}</button></div>` : pills)
      + (onRaces ? racesHtml(state) : sessions.length ? sessions.map(s => {
        const st = sessionStatus(s, now);
        return `<button class="m-sess ${st}" data-s="${s.id}" ${sel ? `aria-pressed="${sel.has(s.id)}"` : ''}><span><b>${esc(dayShort(s.date))}</b>${sub(s) ? `<small>${esc(sub(s))}</small>` : ''}</span>
          <em>${esc(st === 'planned' ? t('athTrainingProgrammed') : st === 'confirm' ? t('athTrainingToConfirm') : t('athTrainingPresent', s.present.length))}</em></button>`;
      }).join('') : `<div class="m-empty"><img class="kevin" src="img/kevin-athletes.svg" alt="" width="200" height="193">${esc(t('athTrainingsEmpty'))}</div>`);
  }
  if (onRaces) wireFolds(view, state.raceFolds ?? {});
  // Hold a session or a race to select (then tap to add or remove), as on Android.
  let hold = null;
  view.ontouchstart = e => { const b = e.target.closest('.m-sess'); if (!b || sel) return; hold = setTimeout(() => { hold = 'done'; actions.athSelect(Number(b.dataset.s ?? b.dataset.race)); }, 500); };
  view.ontouchmove = view.ontouchend = () => { if (hold !== 'done') clearTimeout(hold); };
  view.oncontextmenu = e => { if (e.target.closest('.m-sess')) e.preventDefault(); };
  view.onclick = e => {
    if (hold === 'done') { hold = null; return; }
    const v = e.target.closest('[data-ath-view]');
    if (v) { state.athView = v.dataset.athView; return actions.render(); }
    if (e.target.closest('[data-sel-cancel]')) return actions.athSelect(null);
    if (e.target.closest('[data-sel-del]')) {
      if (!confirm(onRaces ? tn('athRacesDelete', sel.size) : t('athTrainingDeleteQuestion'))) return;
      const ids = [...sel]; actions.athSelect(null);
      const list = onRaces ? 'races' : 'sessions';
      return changeRacers(state, x => ({ ...x, [list]: x[list].filter(s => !ids.includes(s.id)) }));
    }
    if (e.target.closest('[data-sel-edit]')) return openMassEdit(state, actions, onRaces ? 'races' : 'sessions');
    const s = e.target.closest('[data-s]');
    if (s) return sel ? actions.athSelect(Number(s.dataset.s)) : openSessionSummary(Number(s.dataset.s), state, actions);
    const race = e.target.closest('[data-race]'), circuit = e.target.closest('[data-standings]');
    if (race) return sel ? actions.athSelect(Number(race.dataset.race)) : actions.openPage({ kind: 'race', id: Number(race.dataset.race) });
    if (circuit && !sel) return actions.openPage({ kind: 'standings', circuit: circuit.dataset.standings });
    const a = e.target.closest('[data-r]');
    if (a) actions.openPage({ kind: 'athlete', id: Number(a.dataset.r) });
  };
}

/** The selected sessions' or races' place, discipline (and a race's circuit) changed at once; an empty field stays as it is. */
function openMassEdit(state, actions, list) {
  const r = state.snapshot.racers, ids = [...state.athSel];
  const s = openSheet(`<form novalidate><h3>${esc(t('selectedCount', ids.length))}</h3><p class="m-note">${esc(t('athMassHint'))}</p>
    ${list === 'races' ? `<label for="am-circuit">${esc(t('athRaceCircuit'))}</label><input id="am-circuit" data-f="circuit" maxlength="60" autocomplete="off">` : ''}
    <label for="am-place">${esc(t('athTrainingPlace'))}</label><input id="am-place" data-f="place" autocomplete="off">
    <label for="am-disc">${esc(t('athDisciplineName'))}</label><select class="m-input" id="am-disc" data-f="discipline"><option value="">—</option>${r.disciplines.map(d => `<option value="${esc(d)}">${esc(label(d))}</option>`).join('')}</select>
    <div class="btns"><button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('save'))}</button></div></form>`);
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const set = Object.fromEntries([...s.el.querySelectorAll('[data-f]')].map(f => [f.dataset.f, f.value.trim()]).filter(([, v]) => v));
    s.close(); actions.athSelect(null);
    changeRacers(state, x => ({ ...x, [list]: x[list].map(q => ids.includes(q.id) ? { ...q, ...set } : q) }));
  };
}

function statsHtml(r) {
  const h = held(r);
  const key = (v, l) => `<div><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`;
  const counts = disciplineCounts(h), byRacer = racerCounts(r.squad, h);
  return `<div class="m-card"><div class="m-keys">${key(h.length, t('athRacersStatsSessions'))}${key(r.squad.length, t('athRacersStatsRacers'))}${key(averageAttendance(h), t('athRacersStatsAvg'))}</div></div>
    ${h.length ? `<div class="m-card"><h2>${esc(t('athDisciplines'))}</h2>${donut(counts, colorsOf(counts), WORDS())}</div>
      <div class="m-card"><h2>${esc(t('athAttendanceByMonth'))}</h2><div class="m-athgrid">${grid(monthlyCounts(h), byRacer, null, WORDS())}</div></div>`
      : `<div class="m-card"><p class="m-note">${esc(t('athNoHeld'))}</p></div>`}`;
}

// ── A session: its summary, its form ───────────────────────────────────────────────────────────────────────────────

/** A session to read (Android SessionDetails): date, place and discipline, present and absent, who came, notes. */
export function openSessionSummary(id, state, actions) {
  const r = state.snapshot.racers, s = r.sessions.find(x => x.id === id);
  if (!s) return;
  const st = sessionStatus(s, today()), here = r.squad.filter(x => s.present.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
  const sh = openSummary({
    title: dayLong(s.date), subtitle: sub(s) || t('athTraining'), badge: st === 'planned' ? t('athDetailPlanned') : st === 'confirm' ? t('athTrainingToConfirm') : '',
    tiles: st === 'held' ? [[String(here.length), t('athDetailPresent'), 'var(--gold)'], [String(r.squad.length - here.length), t('athDetailAbsent')]] : [],
    html: st === 'planned' ? `<p class="m-note">${esc(t('athTrainingProgrammedNote'))}</p>`
      : st === 'held' && here.length ? `<h4>${esc(t('athDetailWhoCame'))}</h4><div class="m-pills">${here.map(x => `<span>${esc(x.name)}</span>`).join('')}</div>${sessionVideosHtml(r, s)}` : '',
    notes: s.notes, onEdit: () => openSessionForm(s, state),
  });
  wireVideos(sh.el, state, s.id, () => { sh.close(); openSessionSummary(id, state, actions); });
}

/** The session form (Android TrainingScreen): after today it's planned (no attendance); saving one on its day confirms it. */
export function openSessionForm(session, state) {
  const r = state.snapshot.racers, now = today();
  const places = [...new Set(r.sessions.map(s => s.place.trim()).filter(Boolean))].sort();
  const present = new Set(session?.present ?? []);
  const groups = bySection(r.squad);
  const check = x => `<label class="m-check"><input type="checkbox" value="${x.id}" ${present.has(x.id) ? 'checked' : ''}><span>${esc(x.name)}</span><small>${esc(born(x))}</small></label>`;
  const list = !r.squad.length ? `<p class="m-note">${esc(t('athSquadEmpty'))}</p>` : groups.length === 1 && groups[0][0] === '' ? groups[0][1].map(check).join('')
    : groups.map(([k, xs]) => `<details class="m-fold-sec"${xs.some(x => present.has(x.id)) || !session ? ' open' : ''}><summary>${esc(k || t('athRacersNoSection'))} <small>${xs.length}</small></summary>${xs.map(check).join('')}</details>`).join('');
  const s = openSheet(`<form novalidate>
    <h3>${esc(t(session ? 'athTrainingEdit' : 'athTrainingNew'))}</h3>
    <label for="as-date">${esc(t('date'))}</label><input type="date" id="as-date" value="${esc(session?.date ?? now)}">
    <label for="as-place">${esc(t('athTrainingPlace'))}</label><input id="as-place" list="as-places" autocomplete="off" value="${esc(session?.place ?? '')}">
    <datalist id="as-places">${places.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <label for="as-disc">${esc(t('athDisciplineName'))}</label>
    ${r.disciplines.length ? `<select class="m-input" id="as-disc"><option value="">—</option>${[...new Set([...r.disciplines, session?.discipline].filter(Boolean))].map(d =>
      `<option value="${esc(d)}" ${session?.discipline === d ? 'selected' : ''}>${esc(label(d))}</option>`).join('')}</select>` : `<p class="m-note">${esc(t('athTrainingNoDisciplines'))}</p>`}
    <div data-att><div class="m-att-head"><label>${esc(t('athTrainingAttendance'))}</label><span data-count></span><button type="button" class="btn small" data-all>${esc(t('athSelectAll'))}</button></div>${list}</div>
    <p class="m-note" data-planned hidden>${esc(t('athTrainingProgrammedNote'))}</p>
    <label for="as-notes">${esc(t('notes'))}</label><textarea id="as-notes" rows="2">${esc(session?.notes ?? '')}</textarea>
    <div class="btns">${session ? `<button type="button" class="btn danger" data-del>${esc(t('delete'))}</button>` : ''}<button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary" data-save></button></div></form>`);
  const $ = q => s.el.querySelector(q), boxes = () => [...s.el.querySelectorAll('[data-att] input')];
  const update = () => {
    const planned = $('#as-date').value > now;
    $('[data-att]').hidden = planned; $('[data-planned]').hidden = !planned;
    $('[data-count]').textContent = r.squad.length ? t('athTrainingPresentCount', boxes().filter(b => b.checked).length, r.squad.length) : '';
    // A planned session on its day: saving it confirms it.
    $('[data-save]').textContent = t(session && !planned && !session.confirmed ? 'athTrainingConfirm' : 'save');
  };
  $('#as-date').oninput = update;
  s.el.addEventListener('change', update);
  $('[data-all]').onclick = () => { const all = boxes().every(b => b.checked); boxes().forEach(b => { b.checked = !all; }); update(); };
  update();
  $('[data-cancel]').onclick = s.close;
  $('[data-del]')?.addEventListener('click', () => {
    if (!confirm(t('athTrainingDeleteQuestion'))) return;
    s.close(); changeRacers(state, x => ({ ...x, sessions: x.sessions.filter(y => y.id !== session.id) }));
  });
  $('form').onsubmit = e => {
    e.preventDefault();
    const date = $('#as-date').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return $('#as-date').focus();
    s.close();
    changeRacers(state, x => {
      const next = savedSession({ id: session?.id ?? nextId(x.sessions), date, place: $('#as-place').value, discipline: $('#as-disc')?.value ?? '',
        notes: $('#as-notes').value, present: boxes().filter(b => b.checked).map(b => Number(b.value)) }, today(), x.squad.map(q => q.id));
      return { ...x, sessions: session ? x.sessions.map(y => y.id === session.id ? next : y) : [...x.sessions, next] };
    });
  };
}

// ── Setup: the athletes (with sections) and the disciplines ─────────────────────────────────────────────────────────

export function renderSetup(view, state, actions) {
  const r = state.snapshot.racers, sel = state.athSel;
  const groups = bySection(r.squad), flat = groups.length === 1 && groups[0][0] === '';
  view.innerHTML = `${sel ? `<div class="m-selbar"><button class="m-icon" data-sel-cancel aria-label="${esc(t('cancel'))}">✕</button><strong>${esc(t('selectedCount', sel.size))}</strong>
      <button class="btn small" data-sel-section ${sel.size ? '' : 'disabled'}>${esc(t('athPutInSection'))}</button></div>` : ''}
    <div class="m-card"><h2>${esc(t('athSquadMembers'))}</h2>
      ${r.squad.length ? groups.map(([k, xs]) => `${flat ? '' : k && !sel ? `<h4 class="m-sec"><button data-sec="${esc(k)}" aria-label="${esc(`${k}, ${t('athSectionRename')}`)}">${esc(k)}${PENCIL}</button></h4>` : `<h4 class="m-sec">${esc(k || t('athRacersNoSection'))}</h4>`}${xs.map(x =>
        `<button class="m-mrow m-athrow" data-r="${x.id}" ${sel ? `aria-pressed="${sel.has(x.id)}"` : ''}><span class="name">${esc(x.name)}</span><span class="sub">${esc(born(x))}</span>
          ${x.notes ? `<span class="sub note">${esc(x.notes)}</span>` : ''}</button>`).join('')}`).join('') + (r.squad.length > 1 && !sel ? `<p class="m-note">${esc(t('athHoldHint'))}</p>` : '')
      : `<p class="m-note">${esc(t('athSquadEmpty'))}</p>`}
      <div class="row"><button class="btn small" data-add-racer>+ ${esc(t('athRacerAdd'))}</button></div></div>
    <div class="m-card"><h2>${esc(t('athDisciplines'))}</h2>
      ${r.disciplines.length ? r.disciplines.map((d, i) => `<button class="m-mrow" data-d="${i}"><span class="name">${esc(label(d))}</span></button>`).join('') : `<p class="m-note">${esc(t('athDisciplinesEmpty'))}</p>`}
      <div class="row"><button class="btn small" data-add-disc>+ ${esc(t('athDisciplineAdd'))}</button></div></div>`;
  let hold = null;
  view.ontouchstart = e => { const b = e.target.closest('[data-r]'); if (!b || sel) return; hold = setTimeout(() => { hold = 'done'; actions.athSelect(Number(b.dataset.r)); }, 500); };
  view.ontouchmove = view.ontouchend = () => { if (hold !== 'done') clearTimeout(hold); };
  view.oncontextmenu = e => { if (e.target.closest('[data-r]')) e.preventDefault(); };
  view.onclick = e => {
    if (hold === 'done') { hold = null; return; }
    if (e.target.closest('[data-sel-cancel]')) return actions.athSelect(null);
    if (e.target.closest('[data-sel-section]')) return openSectionPicker(state, actions);
    const b = e.target.closest('[data-r]');
    if (b) return sel ? actions.athSelect(Number(b.dataset.r)) : openRacerForm(r.squad.find(x => x.id === Number(b.dataset.r)), state);
    const sec = e.target.closest('[data-sec]');
    if (sec) return openSectionForm(sec.dataset.sec, state);
    if (e.target.closest('[data-add-racer]')) return openRacerForm(null, state);
    const d = e.target.closest('[data-d]');
    if (d) return openDisciplineForm(Number(d.dataset.d), state);
    if (e.target.closest('[data-add-disc]')) openDisciplineForm(null, state);
  };
}

const sections = r => bySection(r.squad).map(([k]) => k).filter(Boolean);
/** [current]: the section to start on; null = the athletes are in different ones, kept unless another is chosen. */
const sectionField = (r, current) => `<label for="ar-sec">${esc(t('athRacerSection'))}</label>
  <select class="m-input" id="ar-sec">${current == null ? '<option data-keep selected>—</option>' : ''}<option value="">${esc(t('athRacersNoSection'))}</option>${sections(r).map(k =>
    `<option value="${esc(k)}" ${k === current ? 'selected' : ''}>${esc(k)}</option>`).join('')}<option data-new>${esc(t('athRacerSectionNew'))}…</option></select>
  <input id="ar-secnew" aria-label="${esc(t('athRacerSectionNew'))}" placeholder="${esc(t('athRacerSectionHint'))}" maxlength="30" autocapitalize="sentences" hidden>`;
const chosenSection = el => el.querySelector('#ar-sec').selectedOptions[0];
const wireSection = el => { const sel = el.querySelector('#ar-sec'), box = el.querySelector('#ar-secnew'); sel.onchange = () => { box.hidden = !('new' in chosenSection(el).dataset); if (!box.hidden) box.focus(); }; };
/** The section chosen or typed; undefined = leave each athlete's own, null = a new one still without its name (the field gets the focus). */
function readSection(el, r) {
  const o = chosenSection(el), box = el.querySelector('#ar-secnew');
  if ('keep' in o.dataset) return undefined;
  if (!('new' in o.dataset)) return o.value;
  if (!box.value.trim()) { box.focus(); return null; }
  return sectionNamed(r.squad, box.value);
}

/** A section's name, changed for all its athletes; the name of another section joins the two. */
function openSectionForm(old, state) {
  const s = openSheet(`<form novalidate><h3>${esc(t('athSectionRename'))}</h3>
    <label for="as-name">${esc(t('athRacerSection'))}</label><input id="as-name" maxlength="30" autocapitalize="sentences" placeholder="${esc(t('athRacerSectionHint'))}" value="${esc(old)}">
    <div class="btns"><button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('save'))}</button></div></form>`);
  const box = s.el.querySelector('#as-name');
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const name = box.value.trim();
    if (!name) return box.focus();
    s.close();
    if (name !== old) changeRacers(state, x => ({ ...x, squad: renameSection(x.squad, old, name) }));
  };
}

/** An athlete's form: name (40 at most), birth year, section, notes; Delete takes them out of every session too. */
function openRacerForm(racer, state) {
  const r = state.snapshot.racers, year = new Date().getFullYear();
  const s = openSheet(`<form novalidate><h3>${esc(t(racer ? 'athRacerEdit' : 'athRacerAdd'))}</h3>
    <label for="ar-name">${esc(t('athRacerName'))}</label><input id="ar-name" maxlength="40" autocapitalize="words" value="${esc(racer?.name ?? '')}">
    <label for="ar-year">${esc(t('athRacerBirthYear'))}</label><input id="ar-year" type="number" inputmode="numeric" min="1920" max="${year}" value="${racer?.birthYear ?? ''}">
    ${sectionField(r, (racer?.section ?? '').trim())}
    <label for="ar-notes">${esc(t('athRacerNotes'))}</label><textarea id="ar-notes" rows="2" placeholder="${esc(t('athRacerNotesHint'))}">${esc(racer?.notes ?? '')}</textarea>
    <div class="btns">${racer ? `<button type="button" class="btn danger" data-del>${esc(t('delete'))}</button>` : ''}<button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('save'))}</button></div></form>`);
  const $ = q => s.el.querySelector(q);
  wireSection(s.el);
  $('[data-cancel]').onclick = s.close;
  $('[data-del]')?.addEventListener('click', () => {
    if (!confirm(t('athSquadDeleteQuestion', racer.name))) return;
    s.close();
    changeRacers(state, x => ({ ...x, squad: x.squad.filter(q => q.id !== racer.id), sessions: x.sessions.map(q => ({ ...q, present: q.present.filter(id => id !== racer.id) })),
      videos: (x.videos ?? []).filter(v => v.racerId !== racer.id) }));
  });
  $('form').onsubmit = e => {
    e.preventDefault();
    const name = $('#ar-name').value.trim(), y = Number($('#ar-year').value);
    if (!name) return $('#ar-name').focus();
    const section = readSection(s.el, r);
    if (section === null) return;
    const next = { id: racer?.id, name, birthYear: y >= 1920 && y <= year ? y : null, notes: $('#ar-notes').value.trim(), section };
    s.close();
    changeRacers(state, x => ({ ...x, squad: racer ? x.squad.map(q => q.id === racer.id ? { ...q, ...next } : q) : [...x.squad, { ...next, id: nextId(x.squad) }] }));
  };
}

/** The selected athletes into one section (or none), as Android's hold-to-select in Setup. */
function openSectionPicker(state, actions) {
  const r = state.snapshot.racers, ids = [...state.athSel];
  const now = new Set(r.squad.filter(q => ids.includes(q.id)).map(q => (q.section ?? '').trim()));
  const s = openSheet(`<form novalidate><h3>${esc(t('athPutInSection'))}</h3>${sectionField(r, now.size === 1 ? [...now][0] : null)}
    <div class="btns"><button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('save'))}</button></div></form>`);
  wireSection(s.el);
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const section = readSection(s.el, r);
    if (section === null) return;
    s.close(); actions.athSelect(null);
    if (section !== undefined) changeRacers(state, x => ({ ...x, squad: x.squad.map(q => ids.includes(q.id) ? { ...q, section } : q) }));
  };
}

/** A discipline: add, rename (sessions keep their old name, as on Android) or delete. */
function openDisciplineForm(index, state) {
  const r = state.snapshot.racers, old = index == null ? null : r.disciplines[index];
  const s = openSheet(`<form novalidate><h3>${esc(t(old == null ? 'athDisciplineAdd' : 'athDisciplineEdit'))}</h3>
    <label for="ad-name">${esc(t('athDisciplineName'))}</label><input id="ad-name" maxlength="40" placeholder="${esc(t('athDisciplineHint'))}" value="${esc(old == null ? '' : label(old))}">
    <div class="btns">${old != null ? `<button type="button" class="btn danger" data-del>${esc(t('delete'))}</button>` : ''}<button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('save'))}</button></div></form>`);
  const $ = q => s.el.querySelector(q);
  $('[data-cancel]').onclick = s.close;
  $('[data-del]')?.addEventListener('click', () => {
    if (!confirm(t('athSquadDeleteQuestion', label(old)))) return;
    s.close(); changeRacers(state, x => ({ ...x, disciplines: x.disciplines.filter((_, i) => i !== index) }));
  });
  $('form').onsubmit = e => {
    e.preventDefault();
    const name = $('#ad-name').value.trim();
    if (!name) return $('#ad-name').focus();
    s.close();
    if (old != null && name === label(old)) return;
    changeRacers(state, x => ({ ...x, disciplines: old == null ? [...x.disciplines, name] : x.disciplines.map((d, i) => i === index ? name : d) }));
  };
}

// ── An athlete's page ───────────────────────────────────────────────────────────────────────────────────────────────

/** An athlete (Android RacerScreen): who they are, attended and missed, their disciplines, every held session with ✓ / ✕. */
export function renderAthlete(view, state, actions) {
  const r = state.snapshot.racers, x = r.squad.find(q => q.id === state.page.id);
  if (!x) { view.innerHTML = ''; return; }
  const a = racerAttendance(x.id, held(r)), mine = disciplineCounts(a.rows.filter(([, on]) => on).map(([s]) => s));
  const key = (v, l, c) => `<div><b${c ? ` style="color:${c}"` : ''}>${esc(String(v))}</b><span>${esc(l)}</span></div>`;
  view.innerHTML = `<div class="m-card"><p class="m-ath-who">${esc([born(x), x.section].filter(Boolean).join(' · '))}</p>${x.notes ? `<p class="m-note">${esc(x.notes)}</p>` : ''}
      <div class="m-keys">${key(a.attended, t('athRacerAttended'), 'var(--gold)')}${key(a.missed, t('athRacerMissed'))}${key(`${a.pct}%`, t('athRacerAttendance'))}</div></div>
    ${mine.length ? `<div class="m-card"><h2>${esc(t('athDisciplines'))}</h2>${donut(mine, colorsOf(mine), WORDS())}</div>` : ''}
    <div class="m-card"><h2>${esc(t('athSessionsList'))}</h2>${a.rows.length ? a.rows.map(([s, on]) =>
      `<button class="m-mrow" data-s="${s.id}"><span class="name">${esc(dayShort(s.date))}</span><span class="m-mark ${on ? 'in' : 'out'}">${on ? '✓' : '✕'}</span>${sub(s) ? `<span class="sub">${esc(sub(s))}</span>` : ''}</button>`).join('')
      : `<p class="m-note">${esc(t('athNoHeld'))}</p>`}</div>${athleteResultsHtml(state, x)}${racerVideosHtml(r, x.id, sub)}`;
  wireVideos(view, state);
  wireOpens(view, state, actions);
  const opens = view.onclick;
  view.onclick = e => { const s = e.target.closest('[data-s]'); if (s) openSessionSummary(Number(s.dataset.s), state, actions); else opens(e); };
}
