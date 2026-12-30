// Lessons tab: the season's months newest first with their hours, search and filters, selecting, and the add/edit/delete sheet.
import { payOf, rateTest, rateCss } from '../../domain/rates.js';
import { seasonOf, seasonLabel } from '../../domain/seasons.js';
import { lessonsInScope } from './overview.js';
import { rateMarkHtml, rateFlagsHtml, readRateFlag, rateChipsHtml } from '../rates.js';
import { formatHours, monthOf, today } from '../../domain/dates.js';
import { otherMinutes, validateLesson, parseDurationField } from '../../domain/validate.js';
import { filterLessons, properName } from '../../domain/stats.js';
import { paidStatus } from '../../domain/paid.js';
import { upcomingDays, MAX_EVENT } from '../../domain/events.js';
import { esc, fixNameLive } from '../html.js';
import { newsCardsHtml } from './news.js';
import { openSummary } from './summary.js';
import { studentKey } from '../../domain/stats.js';
import { openSheet } from './sheet.js';
import { t, tn, locale } from './i18n.js';

const monthTitle = m => new Date(m + '-15').toLocaleString(locale(), { month: 'long', year: 'numeric' });
const dayTitle = d => new Date(d + 'T12:00').toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';


// Set when a hold or a swipe ends: the click the browser sends after it must not also open or tick the lesson.
// Outside renderLessons because selecting redraws the list between the hold and that click.
let swallow = false;
const swallowNext = () => { swallow = true; setTimeout(() => { swallow = false; }, 400); };

// Alpine Glass: each lesson is a stretch of its month's trail, in its rate's colour (glacier blue with no rate).
const trailColor = (pay, l) => { const r = pay.rateOf(l); return r ? rateCss(r.color) : 'var(--primary)'; };

export function renderLessons(view, state, actions) {
  const { snapshot, search, searchOpen, rateFilter, paidFilter, selected } = state;
  const pay = payOf(snapshot), onRate = pay.rates.length > 1 ? rateTest(pay, rateFilter) : null, scope = lessonsInScope(state);
  const list = filterLessons(scope, search, paidFilter, onRate).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const months = [...new Set(list.map(l => monthOf(l.date)))];
  // Each chip counts what it would show with the rest of the search and filters.
  const paidChip = (v, mark) => `<button type="button" class="chip ${v ? 'paid' : 'unpaid'}" data-paid="${v}" aria-pressed="${paidFilter === v}">${mark}${esc(t(v ? 'filterPaid' : 'filterUnpaid'))}<span class="n">${filterLessons(scope, search, v, onRate).length}</span></button>`;
  const chips = paidChip(false, '<i class="dot"></i>') + paidChip(true, CHECK)
    + rateChipsHtml(pay, onRate ? rateFilter : null, id => filterLessons(scope, search, paidFilter, rateTest(pay, id)).length);
  const active = (paidFilter != null) + (onRate ? 1 : 0);
  const soon = upcomingDays(snapshot.events, today(), 3);
  const when = n => (n === 0 ? t('today') : n === 1 ? t('tomorrow') : t('inDays', n));
  const eventsCard = search.trim() || active || selected ? '' : `${newsCardsHtml(state.meta)}<div class="m-card m-events"><div class="m-events-head"><h2>${esc(t('events'))}</h2><button class="btn small" data-event-new>${esc(t('addEvent'))}</button></div>
    ${soon.length ? soon.map(d => d.events.map((e, i) => `<button class="m-event-row" data-event="${e.id}"><span class="d">${i ? '' : esc(when(d.inDays))}</span><span>${esc(e.text)}</span></button>`).join('')).join('')
      : `<p class="m-note">${esc(t('noEventsSoon'))}</p>`}</div>`;
  // Selecting (hold a lesson): a bar with the count, Change rate (2+ rates) and Delete replaces the search; every lesson shows its rate's dot.
  const top = selected
    ? `<div class="m-selbar"><button class="m-icon" data-sel-cancel aria-label="${esc(t('cancel'))}">✕</button><strong>${esc(t('selectedCount', selected.size))}</strong>
      ${pay.rates.length > 1 ? `<button class="btn small" data-sel-rate ${selected.size ? '' : 'disabled'}>${esc(t('changeRate'))}</button>` : ''}
      <button class="btn small danger" data-sel-del ${selected.size ? '' : 'disabled'}>${esc(t('delete'))}</button></div>`
    // Searching (the magnifier in the header): the field, then the Not paid / Paid chips and the rate chips, as on Android.
    : `${searchOpen ? `<div class="m-searchrow"><input class="m-search" type="search" placeholder="${esc(t('search'))}" value="${esc(search)}" aria-label="${esc(t('search'))}"></div>
      <div class="chips m-chips">${chips}</div>` : ''}${eventsCard}`;
  const dot = l => { const r = pay.rateOf(l); return r ? `<span class="rate-dot" style="background:${rateCss(r.color)}" role="img" aria-label="${esc(r.title)}"></span>` : ''; };
  let lastSeason = null;
  view.innerHTML = `${top}
    ${months.length ? months.map(m => {
      const ls = list.filter(l => monthOf(l.date) === m), y = seasonOf(m + '-01', snapshot.seasonStartMonth);
      // Lifetime: a divider where a season begins.
      const divider = state.lifetime && y.startYear !== lastSeason ? `<div class="m-divider">${esc(t('season', seasonLabel(y)))}</div>` : '';
      lastSeason = y.startYear;
      return `${divider}<div class="m-month"><span>${esc(monthTitle(m))}</span><span>${formatHours(ls.reduce((s, l) => s + l.durationMinutes, 0))}</span></div>
        ${ls.map(l => `<button class="m-row ${selected ? 'selecting' : ''}" data-id="${l.id}" style="--trail:${trailColor(pay, l)}" ${selected ? `aria-pressed="${selected.has(l.id)}"` : ''}>${selected ? `<span class="tick">${CHECK}</span>` : ''}<span class="who">${esc(l.student)}</span><span class="dur">${selected ? dot(l) : rateMarkHtml(pay, l)}${formatHours(l.durationMinutes)}</span>
          <span class="when">${esc(dayTitle(l.date))}</span>${l.notes ? `<span class="note">${esc(l.notes)}</span>` : ''}</button>`).join('')}`;
    }).join('') : snapshot.lessons.length ? `<div class="m-empty">${esc(t('noResults'))}</div>`
      // No lessons at all: Kevin asleep in the snow (the SVG carries its own small animation).
      : `<div class="m-empty"><img class="kevin" src="img/kevin-sleepy.svg" alt="" width="200" height="193">${esc(t('noLessons'))}</div>`}`;
  const input = view.querySelector('.m-search');
  if (input) input.oninput = () => actions.setSearch(input.value);
  // The count of lessons shown sits under the title, as on Android.
  document.querySelector('.m-head .m-sub').textContent = list.length ? tn('lessonCount', list.length) : '';
  const byId = id => snapshot.lessons.find(l => l.id === Number(id));
  // Hold a lesson to start selecting; swipe one left to right to delete it. A finished gesture swallows the click after it.
  let g = null;
  view.ontouchstart = e => {
    const row = e.target.closest('.m-row'); if (!row || selected) { g = null; return; }
    const p = e.touches[0];
    g = { row, x: p.clientX, y: p.clientY, dx: 0, swiping: false, hold: setTimeout(() => { g = null; swallow = true; navigator.vibrate?.(10); actions.select(Number(row.dataset.id)); }, 500) };
  };
  view.ontouchmove = e => {
    if (!g) return;
    const p = e.touches[0], dx = p.clientX - g.x, dy = p.clientY - g.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearTimeout(g.hold);
    if (!g.swiping && dx > 12 && dx > Math.abs(dy) * 1.5) g.swiping = true;
    if (!g.swiping) { if (Math.abs(dy) > 10) g = null; return; }
    g.dx = Math.max(0, dx);
    g.row.style.transform = `translateX(${g.dx}px)`;
    g.row.classList.toggle('m-swipe-del', g.dx > g.row.offsetWidth * .35);
  };
  view.ontouchend = view.ontouchcancel = () => {
    if (swallow) swallowNext(); // a hold just ended: drop its click, but not a later tap
    if (!g) return;
    clearTimeout(g.hold);
    const { row, dx, swiping } = g; g = null;
    if (!swiping) return;
    swallowNext();
    const del = dx > row.offsetWidth * .35;
    row.style.transition = 'transform .2s'; row.style.transform = '';
    setTimeout(() => { row.style.transition = ''; row.classList.remove('m-swipe-del'); }, 200);
    if (del) actions.deleteLessons([Number(row.dataset.id)]).catch(() => alert(t('saveFailed')));
  };
  view.oncontextmenu = e => { if (e.target.closest('.m-row')) e.preventDefault(); };
  view.onclick = e => {
    if (swallow) { swallow = false; return; }
    const p = e.target.closest('[data-paid]');
    if (p) { const v = p.dataset.paid === 'true'; return actions.setPaidFilter(paidFilter === v ? null : v); }
    const r = e.target.closest('[data-rate-filter]');
    if (r) { const id = Number(r.dataset.rateFilter); return actions.setRateFilter(onRate && rateFilter === id ? null : id); }
    if (e.target.closest('[data-sel-cancel]')) return actions.select(null);
    if (e.target.closest('[data-sel-del]')) return actions.deleteSelected();
    if (e.target.closest('[data-sel-rate]')) return actions.rateSelected();
    const x = e.target.closest('[data-news-close]');
    if (x) return actions.closeNews(x.dataset.newsClose);
    const place = e.target.closest('[data-open]');
    if (place) return actions.openPlace(place.dataset.open);
    const n = e.target.closest('[data-event],[data-event-new]');
    if (n) return actions.editEvent(n.dataset.event ? Number(n.dataset.event) : null);
    const b = e.target.closest('.m-row');
    if (b) selected ? actions.select(Number(b.dataset.id)) : openLessonSummary(byId(b.dataset.id), state, actions);
  };
}

export const DEFAULT_PICKS = [60, 90, 120, 180], MAX_PICKS = 5;

/** Add or edit one lesson; onSave/onDelete return promises (the sheet stays open with the error if they fail).
 *  picks: the hour shortcuts (minutes); onPicks(list) saves them after + or holding one to delete it. */
/** A lesson to read (Android LessonDetails): who, when, how long, at which rate, whether it's paid, the lessons with this
 * student so far; the pencil opens the form. */
export function openLessonSummary(lesson, state, actions) {
  const pay = payOf(state.snapshot), rate = pay.rateOf(lesson), lang = locale();
  const withThem = state.snapshot.lessons.filter(l => studentKey(l.student) === studentKey(lesson.student));
  const day = new Date(lesson.date + 'T12:00').toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  openSummary({
    title: lesson.student, subtitle: day.charAt(0).toUpperCase() + day.slice(1), notes: lesson.notes,
    tiles: [[formatHours(lesson.durationMinutes), t('detailDuration')],
      ...(pay.rates.length > 1 && rate ? [[rate.title, t('detailRate'), rateCss(rate.color)]] : []),
      lesson.paidOn ? [t('paid'), new Date(lesson.paidOn + 'T12:00').toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }), 'var(--gold)']
        : [t('notPaid'), t('detailPayment'), 'var(--partly, #E8A0A0)']],
    facts: withThem.length ? [[t('detailWithStudent', lesson.student), `${tn('lessonCount', withThem.length)} · ${formatHours(withThem.reduce((n, l) => n + l.durationMinutes, 0))}`]] : [],
    onEdit: () => actions.edit(lesson),
  });
}

/**
 * The hour shortcuts: tap one to [set] the hours; + keeps those typed ([get]) as a new one; hold one to delete it.
 * [last]: the length to outline in gold, given a button of its own if it isn't a shortcut. Returns the redraw.
 */
export function wirePicks(el, { picks, onPicks, get, set, last = null, onError }) {
  const chip = p => `<button type="button" class="chip${p === last ? ' last' : ''}" data-pick="${p}" aria-pressed="${p === get()}"${p === last ? ` aria-label="${esc(`${formatHours(p)}, ${t('lastTime')}`)}"` : ''}>${formatHours(p)}</button>`;
  const draw = () => {
    el.innerHTML = [...(last && !picks.includes(last) ? [last] : []), ...picks].map(chip).join('')
      + (picks.length < MAX_PICKS ? `<button type="button" class="chip" data-pick-add aria-label="${esc(t('addShortcut'))}" title="${esc(t('addShortcut'))}">+</button>` : '');
  };
  draw();
  let hold = null, held = false;
  el.ontouchstart = e => {
    const b = e.target.closest('[data-pick]'); held = false;
    if (!b || !picks.includes(Number(b.dataset.pick))) return;
    hold = setTimeout(() => {
      held = true; navigator.vibrate?.(10);
      if (confirm(t('deleteShortcut', formatHours(Number(b.dataset.pick))))) { picks = picks.filter(p => p !== Number(b.dataset.pick)); onPicks(picks); draw(); }
    }, 500);
  };
  el.ontouchmove = el.ontouchend = () => clearTimeout(hold);
  el.oncontextmenu = e => e.preventDefault();
  el.onclick = e => {
    if (held) { held = false; return; }
    const b = e.target.closest('[data-pick]');
    if (b) { set(Number(b.dataset.pick)); draw(); return; }
    if (e.target.closest('[data-pick-add]')) {
      const v = get();
      if (!(v > 0 && v <= 24 * 60)) { onError(t('shortcutInvalid')); return; }
      if (!picks.includes(v)) { picks = [...picks, v]; onPicks(picks); }
      onError(''); draw();
    }
  };
  return draw;
}

export function openLessonSheet({ lesson = null, names, pay, onSave, onDelete, picks = DEFAULT_PICKS, onPicks = () => {}, lessons = [] }) {
  const s = openSheet(`<form novalidate>
    <h3>${esc(t(lesson ? 'editLesson' : 'newLesson'))}</h3>
    <label for="ml-date">${esc(t('date'))}</label><input type="date" id="ml-date" value="${esc(lesson?.date ?? today())}"><p class="m-note gold" data-paid-note hidden></p>
    <label for="ml-student">${esc(t('student'))}</label><input id="ml-student" list="ml-names" autocomplete="off" autocapitalize="words" value="${esc(lesson?.student ?? '')}">
    <datalist id="ml-names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="m-picks" role="group" aria-label="${esc(t('hourShortcuts'))}"></div>
    <div class="two">
      <div><label for="ml-h">${esc(t('hours'))}</label><input id="ml-h" type="number" inputmode="numeric" min="0" max="24" value="${lesson ? Math.floor(lesson.durationMinutes / 60) : 1}"></div>
      <div><label for="ml-m">${esc(t('minutes'))}</label><input id="ml-m" type="number" inputmode="numeric" min="0" max="59" step="5" value="${lesson ? lesson.durationMinutes % 60 : 0}"></div>
    </div>
    ${rateFlagsHtml(pay, lesson, t)}
    <label for="ml-notes">${esc(t('notes'))}</label><textarea id="ml-notes" rows="2">${esc(lesson?.notes ?? '')}</textarea>
    <div class="err" role="alert"></div>
    <div class="btns">
      ${lesson ? `<button type="button" class="btn danger" data-del>${esc(t('delete'))}</button>` : ''}
      <button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button>
      <button class="btn primary">${esc(t('save'))}</button>
    </div></form>`);
  const $ = q => s.el.querySelector(q), err = $('.err');
  const run = async fn => { try { await fn(); s.close(); } catch (e) { err.textContent = e.message; } };
  $('[data-cancel]').onclick = s.close;
  // As on Android: an unpaid lesson going into a month already marked paid makes that month unpaid again; say so.
  const paidNote = () => {
    const d = $('#ml-date').value, m = d && monthOf(d), others = lessons.filter(l => monthOf(l.date) === m && l.id !== lesson?.id);
    const show = !lesson?.paidOn && others.length > 0 && paidStatus(others) === 'PAID';
    $('[data-paid-note]').hidden = !show;
    if (show) $('[data-paid-note]').textContent = t('paidMonthNote', monthTitle(m));
  };
  paidNote();
  $('#ml-date').addEventListener('change', paidNote);
  const h = $('#ml-h'), m = $('#ml-m');
  h.oninput = m.oninput = wirePicks($('.m-picks'), {
    picks, onPicks, get: () => parseDurationField(h.value) * 60 + parseDurationField(m.value),
    set: v => { h.value = Math.floor(v / 60); m.value = v % 60; }, onError: text => { err.textContent = text; },
  });
  fixNameLive($('#ml-student'));
  $('[data-del]')?.addEventListener('click', () => { if (confirm(t('deleteConfirm'))) run(() => onDelete(lesson.id)); });
  $('form').onsubmit = e => {
    e.preventDefault();
    const student = $('#ml-student').value, h = parseDurationField($('#ml-h').value), m = parseDurationField($('#ml-m').value), date = $('#ml-date').value;
    if (Number.isNaN(h) || Number.isNaN(m)) { err.textContent = t('useWholeNumbers'); return; }
    const errors = validateLesson(student, h, m, otherMinutes(lessons, date, h * 60 + m, lesson));
    if (!date) { err.textContent = t('pickDate'); return; }
    if (errors.length) { err.textContent = errors.map(x => t(x)).join(' · '); return; }
    run(() => onSave({ ...(lesson ?? { paidOn: null }), date, student: properName(student.trim()), durationMinutes: h * 60 + m, notes: $('#ml-notes').value.trim() || null,
      rateId: readRateFlag(s.el, lesson?.rateId ?? null) }));
  };
  return s;
}

/** Add (event = null) or edit one event. */
export function openEventSheet({ event = null, date = today(), onSave, onDelete }) {
  const s = openSheet(`<form novalidate><h3>${esc(t(event ? 'editEvent' : 'newEvent'))}</h3>
    <label for="me-date">${esc(t('date'))}</label><input type="date" id="me-date" value="${esc(event?.date ?? date)}">
    <label for="me-text">${esc(t('event'))}</label><textarea id="me-text" rows="3" maxlength="${MAX_EVENT}" placeholder="${esc(t('eventPlaceholder'))}">${esc(event?.text ?? '')}</textarea>
    <p class="m-note">${esc(t('eventHint'))}</p>
    <div class="err" role="alert"></div>
    <div class="btns">${event ? `<button type="button" class="btn danger" data-del>${esc(t('delete'))}</button>` : ''}
      <button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary">${esc(t('save'))}</button></div></form>`);
  const $ = q => s.el.querySelector(q);
  const run = async fn => { try { await fn(); s.close(); } catch (e) { $('.err').textContent = e.message; } };
  $('[data-cancel]').onclick = s.close;
  $('[data-del]')?.addEventListener('click', () => { if (confirm(t('deleteEventConfirm'))) run(() => onDelete(event.id)); });
  $('form').onsubmit = e => {
    e.preventDefault();
    const date = $('#me-date').value, text = $('#me-text').value.trim();
    if (!date) { $('.err').textContent = t('pickDate'); return; }
    if (!text) { $('.err').textContent = t('writeEvent'); return; }
    run(() => onSave({ date, text }));
  };
  return s;
}
