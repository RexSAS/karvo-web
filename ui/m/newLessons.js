// New lessons (+ on Lessons), as on Android: a day on one page. Its saved lessons, and new ones each added by answering one
// question at a time; hold to move, slide right to delete, then one Save. It lies over the app and redraws itself.
import { addMonths, daysInMonth, formatHours, monthOf, today, weekdayIndex, addDays } from '../../domain/dates.js';
import { payOf, rateCss } from '../../domain/rates.js';
import { paidStatus } from '../../domain/paid.js';
import { validateLesson } from '../../domain/validate.js';
import { properName } from '../../domain/stats.js';
import { followDay, lastWith, stripDays, suggestNames } from '../../domain/day.js';
import { esc, fixNameLive } from '../html.js';
import { DEFAULT_PICKS, openLessonSummary, wirePicks } from './lessons.js';
import { openSheet } from './sheet.js';
import { t, tn, locale } from './i18n.js';

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BACK = svg('<path d="M15 18l-6-6 6-6"/>'), CROSS = svg('<path d="M6 6l12 12M18 6 6 18"/>'), CHECK = svg('<path d="m5 12 5 5 9-10"/>');
const CALENDAR = svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>');
const BIN = svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>');

const GLIDE = { duration: 340, easing: 'cubic-bezier(.3, 0, .1, 1)' };
const DELETE_AT = .35;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const glide = (el, frames, more) => (still() ? { finished: Promise.resolve() } : el.animate(frames, { ...GLIDE, ...more }));
/** Runs [change] on an element, which then grows or shrinks to its new height. */
function resize(el, change) {
  const from = el.offsetHeight; change();
  const to = el.offsetHeight;
  if (from !== to) glide(el, [{ height: from + 'px', overflow: 'hidden' }, { height: to + 'px', overflow: 'hidden' }]);
}
const slideIn = (el, way) => glide(el, [{ opacity: 0, transform: `translateX(${way * 50}px)` }, { opacity: 1, transform: 'none' }]);

const day = (d, options) => new Date(d + 'T12:00').toLocaleDateString(locale(), options);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const minutesOf = d => Number(d.h || 0) * 60 + Number(d.m || 0);
/** [items]: the rows of its day, for the 24 hours a day holds. */
const errorsOf = (d, items) => validateLesson(d.student, Number(d.h || 0), Number(d.m || 0),
  items.reduce((n, i) => n + (i.draft === d ? 0 : i.draft ? minutesOf(i.draft) : i.saved.durationMinutes), 0));
const lengthErrors = (d, items) => errorsOf(d, items).filter(e => e !== 'StudentBlank');
const withMinutes = (d, n) => Object.assign(d, { h: String(Math.floor(n / 60)), m: String(n % 60) });

let open = false;

/** [kept]: what an earlier page had not saved when iOS closed the app ({ date, asking, drafts: [{ date, at, draft }] }). */
export function openNewLessons(state, actions, kept = null) {
  if (open) return;
  open = true;
  const s = { date: kept?.date ?? today(), items: [], others: new Map(), asking: kept?.asking ?? null, openKey: null, month: null };
  let nextKey = 1, writes = 0, closed = false, snapshot = state.snapshot;
  const el = document.createElement('div');
  el.className = 'm-new'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('newLessons'));
  el.innerHTML = `<div class="m-head"><button class="m-icon" data-leave aria-label="${esc(t('back'))}">${BACK}</button><div class="m-title"><h1>${esc(t('newLessons'))}</h1></div></div>
    <div class="n-page"><div class="n-day"></div><p class="m-note n-paid" hidden></p><div class="n-rows"></div><div class="n-box"></div><p class="n-hint"></p></div>
    <div class="n-save"><button class="btn gold"></button></div>`;
  const $ = q => el.querySelector(q), page = $('.n-page'), rows = $('.n-rows'), box = $('.n-box');

  const pay = () => payOf(snapshot);
  const rate = id => pay().rateOf({ rateId: id });
  // s.others: the rows of the other days that have new lessons, by date; each stays on its day until Save.
  const days = () => [...s.others, [s.date, s.items]];
  const drafts = () => days().flatMap(([, items]) => items.filter(i => i.draft).map(i => i.draft));
  const unsaved = () => drafts().length + (s.asking?.draft.student.trim() ? 1 : 0);
  const questions = () => ['name', 'hours', ...(pay().rates.length > 1 ? ['rate'] : []), 'notes'];

  /** Kept until saved or left, in case iOS closes the app in the background. */
  const remember = () => {
    const left = unsaved() && { date: s.date, asking: s.asking, drafts: days().flatMap(([date, items]) => items.flatMap((i, at) => (i.draft ? [{ date, at, draft: i.draft }] : []))) };
    (left ? state.store.saveKey('newLessons', left) : state.store.removeKey('newLessons')).catch(() => {});
  };

  /* ---- The day ---- */
  function drawDay() {
    const now = today(), withLessons = new Set([...s.others.keys(), ...snapshot.lessons.map(l => l.date)]);
    const cell = (d, named) => `<button class="n-cell${d === now ? ' today' : d > now ? ' ahead' : ''}" data-day="${d}" aria-pressed="${d === s.date}" aria-label="${esc(day(d, { weekday: 'long', day: 'numeric', month: 'long' }))}${withLessons.has(d) ? ', ' + esc(t('dayHasLessons')) : ''}">
      ${named ? `<small>${esc(day(d, { weekday: 'short' }))}</small>` : ''}<span>${Number(d.slice(8))}</span><i class="${withLessons.has(d) ? 'on' : ''}"></i></button>`;
    const name = s.date === now ? t('today') : s.date === addDays(now, -1) ? t('yesterday') : capital(day(s.date, { weekday: 'long' }));
    const date = day(s.date, { day: 'numeric', month: 'long', ...(s.date.slice(0, 4) === now.slice(0, 4) ? {} : { year: 'numeric' }) });
    const days = s.month && [...Array(weekdayIndex(s.month + '-01')).fill('<span></span>'), ...Array.from({ length: daysInMonth(s.month) }, (_, i) => cell(`${s.month}-${String(i + 1).padStart(2, '0')}`))];
    $('.n-day').innerHTML = `<div class="n-title"><h2>${esc(name)} <small>${esc(date)}</small></h2><button class="m-icon" data-cal aria-expanded="${!!s.month}" aria-label="${esc(t('calendar'))}">${CALENDAR}</button></div>
      ${s.month ? `<div class="m-cal-head"><button class="m-cal-nav" data-month="-1" aria-label="${esc(t('previousMonth'))}">‹</button><strong>${esc(day(s.month + '-15', { month: 'long', year: 'numeric' }))}</strong><button class="m-cal-nav" data-month="1" aria-label="${esc(t('nextMonth'))}">›</button></div>
        <div class="n-days">${Array.from({ length: 7 }, (_, i) => `<small aria-hidden="true">${esc(day(addDays('2026-01-05', i), { weekday: 'narrow' }))}</small>`).join('')}${days.join('')}</div>`
        : `<div class="n-days">${stripDays(s.date, now).map(d => cell(d, true)).join('')}</div>`}`;
    // As on the old form: an unpaid lesson going into a month already marked paid makes that month partly paid; say so.
    const month = monthOf(s.date), others = snapshot.lessons.filter(l => monthOf(l.date) === month);
    const paid = others.length > 0 && paidStatus(others) === 'PAID';
    $('.n-paid').hidden = !paid;
    if (paid) $('.n-paid').textContent = t('paidMonthNoteLessons', capital(day(month + '-15', { month: 'long', year: 'numeric' })));
  }
  function setDate(d) {
    s.month = null;
    const way = d > s.date ? 1 : -1, moved = d !== s.date;
    if (moved) {
      if (s.items.some(i => i.draft)) s.others.set(s.date, s.items);
      s.date = d; s.openKey = null;
      s.items = dayRows(d, s.others.get(d)); s.others.delete(d);
    }
    resize($('.n-day'), drawDay);
    if (moved) { drawRows(false); slideIn(rows, way); drawSave(); if (!s.asking || s.asking.q === 'hours') drawBox(); remember(); }
  }
  const dayRows = (d, items = []) => followDay(items, snapshot.lessons.filter(l => l.date === d), saved => ({ key: nextKey++, saved }));
  /** Puts a new lesson on its day, which may not be the one shown. */
  const putOn = (d, at, item) => {
    if (d !== s.date && !s.others.has(d)) s.others.set(d, dayRows(d));
    const items = d === s.date ? s.items : s.others.get(d);
    items.splice(Math.min(at, items.length), 0, item);
  };

  /* ---- Its lessons ---- */
  /** Rows keep their element, so an open one keeps its keyboard while others come, go or move. */
  function drawRows(animated = true) {
    const old = new Map([...rows.children].filter(r => !r.dataset.gone).map(r => [Number(r.dataset.key), r]));
    s.items.forEach((item, i) => {
      let row = old.get(item.key);
      old.delete(item.key);
      const fresh = !row;
      if (fresh) {
        row = document.createElement('div');
        row.className = 'n-row'; row.dataset.key = item.key;
        row.innerHTML = `<span class="n-bin">${BIN}</span><div class="n-slide"><button class="n-main"></button><span class="n-end"></span><div class="n-edit"></div></div>`;
      }
      const at = [...rows.children].filter(r => !r.dataset.gone)[i];
      if (at !== row) rows.insertBefore(row, at ?? null);
      drawRow(item, row);
      if (fresh && animated) glide(row, [{ height: 0, opacity: 0, overflow: 'hidden' }, { height: '64px', opacity: 1, overflow: 'hidden' }]);
    });
    for (const row of old.values()) {
      if (!animated) { row.remove(); continue; }
      row.dataset.gone = 1; row.inert = true;
      glide(row, [{ height: row.offsetHeight + 'px', opacity: 1, overflow: 'hidden' }, { height: 0, opacity: 0, overflow: 'hidden' }]).finished.then(() => row.remove());
    }
    $('.n-hint').textContent = !s.items.length || s.asking ? '' : t(s.items.length > 1 ? 'lessonsHint' : 'lessonsHintOne');
  }
  function drawRow(item, row = rows.querySelector(`[data-key="${item.key}"]`)) {
    const d = item.draft, name = d ? d.student : item.saved.student, r = rate(d ? d.rateId : item.saved.rateId), many = pay().rates.length > 1;
    const about = [many && r?.title, (d ? d.notes : item.saved.notes ?? '').trim().replace(/\n/g, ' ')].filter(Boolean).join(' · ');
    row.style.setProperty('--trail', r ? rateCss(r.color) : 'var(--primary)');
    row.querySelector('.n-main').innerHTML = `<span class="who">${esc(name)}${about ? `<small>${esc(about)}</small>` : ''}</span><span class="dur${d && lengthErrors(d, s.items).length ? ' bad' : ''}">${formatHours(d ? minutesOf(d) : item.saved.durationMinutes)}</span>`;
    const end = row.querySelector('.n-end');
    end.innerHTML = d ? `<button class="m-icon" data-remove aria-label="${esc(t('removeLessonOf', name))}">${CROSS}</button>` : `<span class="n-check" role="img" aria-label="${esc(t('lessonIsSaved'))}">${CHECK}</span>`;
    const edit = row.querySelector('.n-edit'), show = !!d && s.openKey === item.key;
    if (d) row.querySelector('.n-main').setAttribute('aria-expanded', show);
    if (show === !!edit.firstChild) return;
    if (show) drawEdit(item, edit);
    else if (lift) edit.replaceChildren();
    else { const h = edit.offsetHeight; glide(edit, [{ height: h + 'px', opacity: 1, overflow: 'hidden' }, { height: 0, opacity: 0, overflow: 'hidden' }]).finished.then(() => { if (s.openKey !== item.key) edit.replaceChildren(); }); }
  }
  function drawEdit(item, edit) {
    const d = item.draft;
    edit.innerHTML = `<div class="n-glass"><label for="n-e-name">${esc(t('student'))}</label><input id="n-e-name" class="m-input" autocomplete="off" autocapitalize="words" value="${esc(d.student)}">
      ${hoursHtml(d)}${rateChips(d.rateId, null)}<label for="n-e-notes">${esc(t('notes'))}</label><textarea id="n-e-notes" class="m-input" rows="2">${esc(d.notes)}</textarea><div class="m-err" role="alert"></div></div>`;
    const changed = () => { s.items.forEach(i => { if (i.draft) drawRow(i); }); drawSave(); remember(); edit.querySelector('.m-err').textContent = errorsOf(d, s.items).map(e => t(e)).join(' · '); };
    const name = edit.querySelector('#n-e-name');
    fixNameLive(name);
    name.addEventListener('input', () => { d.student = name.value; changed(); });
    wireHours(edit, d, { onChange: changed, onError: m => { edit.querySelector('.m-err').textContent = m; } });
    edit.querySelectorAll('[data-rate]').forEach(b => { b.onclick = () => {
      d.rateId = Number(b.dataset.rate);
      edit.querySelectorAll('[data-rate]').forEach(x => x.setAttribute('aria-pressed', x === b));
      changed();
    }; });
    edit.querySelector('#n-e-notes').oninput = e => { d.notes = e.target.value; changed(); };
    glide(edit, [{ height: 0, opacity: 0, overflow: 'hidden' }, { height: edit.offsetHeight + 'px', opacity: 1, overflow: 'hidden' }]).finished
      .then(() => { const over = edit.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom; if (over > 0) page.scrollBy({ top: over + 12, behavior: still() ? 'auto' : 'smooth' }); });
  }
  function toggle(key) {
    s.openKey = s.openKey === key ? null : key;
    s.items.forEach(i => { if (i.draft) drawRow(i); });
  }
  function remove(item) {
    const at = s.items.indexOf(item), date = s.date;
    if (at < 0) return;
    s.items.splice(at, 1);
    if (s.openKey === item.key) s.openKey = null;
    drawRows(); drawBox(); drawSave(); remember();
    if (item.saved) actions.deleteLessons([item.saved.id]).catch(() => { alert(t('saveFailed')); refresh(); });
    else actions.toast(t('lessonRemoved'), t('undo'), () => {
      if (closed) return;
      putOn(date, at, item);
      drawDay(); drawRows(); drawBox(); drawSave(); remember();
    });
  }
  /** Saved lessons keep a new order at once, new ones on Save. */
  function move(item, to) {
    const before = s.items.filter(i => i.saved).map(i => i.saved);
    s.items.splice(s.items.indexOf(item), 1); s.items.splice(to, 0, item);
    const saved = s.items.filter(i => i.saved), order = saved.map(i => i.saved);
    drawRows(false); remember();
    if (order.every((l, i) => l === before[i])) return;
    // The day's ids are handed out again, highest first (domain/day.js); the rows have theirs at once.
    const ids = order.map(l => l.id).sort((a, b) => b - a);
    saved.forEach((it, i) => { it.saved = { ...it.saved, id: ids[i] }; });
    writes++;
    state.source.saveDay(order).catch(() => alert(t('saveFailed'))).then(() => { writes--; refresh(); });
  }

  /* ---- Hold to move, slide right to delete ---- */
  let g = null, lift = null, swallow = false;
  const swallowNext = () => { swallow = true; setTimeout(() => { swallow = false; }, 400); };
  const drop = () => {
    const { item, row, from, to, others } = lift, dy = row.getBoundingClientRect().top;
    [row, ...others].forEach(r => { r.style.transition = ''; r.style.transform = ''; });
    row.classList.remove('lifted'); lift = null;
    swallowNext();
    if (to !== from) move(item, to);
    glide(row, [{ transform: `translateY(${dy - row.getBoundingClientRect().top}px)` }, { transform: 'none' }], { duration: 200 });
  };
  rows.addEventListener('touchstart', e => {
    const row = e.target.closest('.n-main')?.closest('.n-row');
    if (g) clearTimeout(g.hold);
    if (!row || lift || e.touches.length > 1) { g = null; return; }
    const item = s.items.find(i => i.key === Number(row.dataset.key)), p = e.touches[0];
    if (!item) return;
    g = { row, item, x: p.clientX, y: p.clientY, dx: 0, sliding: false };
    g.hold = setTimeout(() => {
      if (s.items.length < 2 || rows.querySelector('[data-gone]')) return;
      const all = [...rows.children], from = all.indexOf(row);
      lift = { item, row, from, to: from, y: g.y, others: all.filter(r => r !== row) };
      g = null;
      if (s.openKey) { // closed at once: every row is one height while one moves, and the held one stays under the finger
        const top = row.getBoundingClientRect().top;
        toggle(s.openKey);
        page.scrollTop += row.getBoundingClientRect().top - top;
      }
      lift.step = row.offsetHeight;
      navigator.vibrate?.(10);
      row.classList.add('lifted');
      lift.others.forEach(r => { r.style.transition = 'transform .2s'; });
    }, 450);
  }, { passive: true });
  rows.addEventListener('touchmove', e => {
    const p = e.touches[0];
    if (lift) {
      e.preventDefault(); // the page stays still under a held row
      const { row, from, step, others } = lift, n = others.length + 1;
      const dy = Math.max(-from * step, Math.min((n - 1 - from) * step, p.clientY - lift.y)), to = from + Math.round(dy / step);
      lift.to = to;
      row.style.transform = `translateY(${dy}px) scale(1.025)`;
      others.forEach((r, i) => { const at = i < from ? i : i + 1; r.style.transform = at > from && at <= to ? `translateY(${-step}px)` : at < from && at >= to ? `translateY(${step}px)` : ''; });
      return;
    }
    if (!g) return;
    const dx = p.clientX - g.x, dy = p.clientY - g.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearTimeout(g.hold);
    if (!g.sliding && dx > 12 && dx > Math.abs(dy) * 1.5) g.sliding = true;
    if (!g.sliding) { if (Math.abs(dy) > 10) g = null; return; }
    e.preventDefault();
    g.dx = Math.max(0, dx);
    g.row.querySelector('.n-slide').style.transform = `translateX(${g.dx}px)`;
    g.row.style.setProperty('--red', Math.min(1, g.dx / (g.row.offsetWidth * DELETE_AT)));
  }, { passive: false });
  const letGo = e => {
    if (lift) return drop();
    if (!g) return;
    clearTimeout(g.hold);
    const { row, item, dx, sliding } = g; g = null;
    if (!sliding) return;
    swallowNext();
    const slid = row.querySelector('.n-slide'), go = e.type === 'touchend' && dx > row.offsetWidth * DELETE_AT;
    if (go) { glide(slid, [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(100%)' }], { duration: 160, fill: 'forwards' }); return remove(item); }
    slid.style.transform = ''; row.style.removeProperty('--red');
    glide(slid, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200 });
  };
  rows.addEventListener('touchend', letGo); rows.addEventListener('touchcancel', letGo);
  rows.oncontextmenu = e => { if (e.target.closest('.n-main')) e.preventDefault(); };
  rows.onclick = e => {
    if (swallow) { swallow = false; return; }
    const item = s.items.find(i => i.key === Number(e.target.closest('.n-row')?.dataset.key));
    if (!item) return;
    if (e.target.closest('[data-remove]')) return remove(item);
    if (!e.target.closest('.n-main')) return;
    if (item.saved) openLessonSummary(item.saved, state, actions); else toggle(item.key);
  };

  /* ---- Hours and rates, in the questions and in an opened lesson ---- */
  const hoursHtml = d => `<div class="m-picks" role="group" aria-label="${esc(t('hourShortcuts'))}"></div>
    <div class="n-two"><div><label for="n-h">${esc(t('hours'))}</label><input id="n-h" class="m-input" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(d.h)}"></div>
    <div><label for="n-m">${esc(t('minutes'))}</label><input id="n-m" class="m-input" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(d.m)}"></div></div>`;
  function wireHours(at, d, { last = null, onChange, onPick = () => {}, onError }) {
    const h = at.querySelector('#n-h'), m = at.querySelector('#n-m');
    const draw = wirePicks(at.querySelector('.m-picks'), {
      picks: state.meta.quickPicks ?? DEFAULT_PICKS, onPicks: list => actions.setPicks(list), last, get: () => minutesOf(d), onError,
      set: n => { withMinutes(d, n); h.value = d.h; m.value = d.m; onChange(); onPick(); },
    });
    h.oninput = m.oninput = e => { e.target.value = e.target.value.replace(/\D/g, ''); d.h = h.value; d.m = m.value; draw(); onChange(); };
  }
  const rateChips = (chosen, last) => (pay().rates.length < 2 ? '' : `<div class="m-picks" role="group" aria-label="${esc(t('lessonRate'))}">${pay().rates.map(r =>
    `<button type="button" class="chip${r.id === last ? ' last' : ''}" data-rate="${r.id}" aria-pressed="${chosen !== undefined && r === rate(chosen)}"${r.id === last ? ` aria-label="${esc(`${r.title}, ${t('lastTime')}`)}"` : ''}><span class="rate-dot" style="background:${rateCss(r.color)}"></span>${esc(r.title)}</button>`).join('')}</div>`);

  /* ---- "+ Add a lesson", which turns into the questions and back ---- */
  function drawBox() {
    if (s.asking) return drawQuestion();
    box.innerHTML = `<button class="n-add"><b aria-hidden="true">+</b>${esc(t(s.items.length ? 'addAnotherLesson' : 'addALesson'))}</button>`;
    box.querySelector('button').onclick = () => { s.asking = { q: 'name', draft: { student: '', h: '', m: '', notes: '' } }; ask(1); };
  }
  /** Shows the question asked now (or the + box again). Focus comes in the same tap: iOS opens the keyboard only then. */
  function ask(way) {
    resize(box, drawBox);
    const q = box.querySelector('.n-q');
    if (q && way) slideIn(q, way);
    drawRows(); drawSave(); remember();
    glide(box, [{ opacity: .4 }, { opacity: 1 }]).finished.then(() => { if (!closed) page.scrollTo({ top: page.scrollHeight, behavior: still() ? 'auto' : 'smooth' }); });
  }
  function next() {
    const { q, draft } = s.asking, all = questions();
    if (q === 'name') {
      if (!draft.student.trim()) return;
      // A known student keeps the spelling used before.
      draft.student = properName(lastWith(snapshot.lessons, draft.student)?.student.trim() ?? draft.student.trim());
    }
    if (q === 'hours' && lengthErrors(draft, s.items).length) return;
    const after = all[all.indexOf(q) + 1];
    if (after) s.asking.q = after;
    else { s.items.push({ key: nextKey++, draft }); s.asking = null; }
    ask(after ? 1 : 0);
  }
  function drawQuestion() {
    const all = questions();
    if (!all.includes(s.asking.q)) s.asking.q = 'notes'; // the second rate was deleted meanwhile
    const { q, draft: d } = s.asking, at = all.indexOf(q), last = lastWith(snapshot.lessons, d.student);
    const so = q === 'rate' || q === 'notes' ? [d.student, formatHours(minutesOf(d)), q === 'notes' && all.includes('rate') && rate(d.rateId)?.title].filter(Boolean).join(' · ') : '';
    const button = (text, off = false) => `<button class="btn n-next" ${off ? 'disabled' : ''}>${esc(text)}</button>`;
    box.innerHTML = `<form class="n-glass" novalidate><div class="n-top"><button type="button" class="m-icon" data-prev aria-label="${esc(t('previousQuestion'))}" ${at ? '' : 'style="visibility:hidden"'}>${BACK}</button>
        <span class="n-dots" role="img" aria-label="${esc(t('questionNOf', at + 1, all.length))}">${all.map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join('')}</span>
        <button type="button" class="m-icon" data-cancel aria-label="${esc(t('cancelLesson'))}">${CROSS}</button></div>
      <div class="n-q">${so ? `<p class="m-note">${esc(so)}</p>` : ''}<h3>${esc(q === 'name' ? t('askName') : q === 'hours' ? t('askHours', d.student) : q === 'rate' ? t('askRate') : t('askNotes'))}</h3>
      ${q === 'name' ? `<input id="n-name" class="m-input" aria-label="${esc(t('student'))}" placeholder="${esc(t('student'))}" autocomplete="off" autocapitalize="words" enterkeyhint="next" value="${esc(d.student)}"><div class="m-picks" data-names></div>${button(t('tourNext'), !d.student.trim())}`
        : q === 'hours' ? `${hoursHtml(d)}<div class="m-err" role="alert"></div>${button(t('tourNext'))}`
        : q === 'rate' ? rateChips(d.rateId, last ? rate(last.rateId)?.id : null)
        : `<textarea id="n-notes" class="m-input" aria-label="${esc(t('notes'))}" placeholder="${esc(t('notes'))}" rows="3">${esc(d.notes)}</textarea>${button(t(d.notes.trim() ? 'tourDone' : 'noNotes'))}`}</div></form>`;
    const go = box.querySelector('.n-next'), err = box.querySelector('.m-err');
    box.querySelector('form').onsubmit = e => { e.preventDefault(); next(); };
    box.querySelector('[data-prev]').onclick = () => { s.asking.q = all[at - 1]; ask(-1); };
    box.querySelector('[data-cancel]').onclick = () => { s.asking = null; ask(0); };
    if (q === 'name') {
      const input = box.querySelector('#n-name'), names = box.querySelector('[data-names]');
      const suggest = () => { names.innerHTML = suggestNames(snapshot.lessons, input.value).map(n => `<button type="button" class="chip">${esc(n)}</button>`).join(''); };
      fixNameLive(input);
      input.addEventListener('input', () => { d.student = input.value; go.disabled = !d.student.trim(); suggest(); remember(); });
      names.onclick = e => { const b = e.target.closest('button'); if (b) { d.student = b.textContent; next(); } };
      suggest();
      input.focus({ preventScroll: true });
    }
    // "No hours yet" is only worth saying about a lesson that had some.
    const check = () => { const wrong = lengthErrors(d, s.items); go.disabled = wrong.length > 0; err.textContent = wrong.filter(e => e !== 'DurationZero').map(e => t(e)).join(' · '); };
    if (q === 'hours') wireHours(box, d, {
      last: last?.durationMinutes, onPick: next, onError: m => { err.textContent = m; },
      onChange: () => { check(); remember(); },
    });
    if (q === 'hours') check(); // already answered, maybe for another day
    if (q === 'rate') box.querySelectorAll('[data-rate]').forEach(b => { b.onclick = () => { d.rateId = Number(b.dataset.rate); next(); }; });
    if (q === 'notes') box.querySelector('#n-notes').oninput = e => { d.notes = e.target.value; go.textContent = t(d.notes.trim() ? 'tourDone' : 'noNotes'); remember(); };
  }

  /* ---- Save and leave ---- */
  function drawSave() {
    const all = drafts(), b = $('.n-save button'), wrong = days().some(([, items]) => items.some(i => i.draft && errorsOf(i.draft, items).length));
    b.textContent = all.length ? tn('saveLessons', all.length, formatHours(all.reduce((n, d) => n + minutesOf(d), 0))) : t('save');
    b.disabled = !!s.asking || !all.length || wrong;
    $('.n-save').hidden = !!s.asking; // the keyboard needs the room, and Save waits for the answers anyway
  }
  $('.n-save button').onclick = async e => {
    e.currentTarget.disabled = true;
    writes++; // the day stays as it is while it's saved
    const many = pay().rates.length > 1;
    try {
      const all = days().sort(([a], [b]) => b.localeCompare(a)).flatMap(([date, items]) => items.map(i => ({ ...i, date })));
      const ids = await state.source.saveDay(all.map(({ saved, draft: d, date }) => saved ?? { date, durationMinutes: minutesOf(d), student: properName(d.student.trim()),
        notes: d.notes.trim() || null, paidOn: null, rateId: many ? rate(d.rateId)?.id ?? null : null }));
      close();
      actions.toast(tn('lessonsSaved', ids.length), t('undo'), () => state.source.deleteLessons(ids).catch(() => alert(t('saveFailed'))), () => actions.lessonsKept(ids.length));
    } catch { writes--; drawSave(); alert(t('saveFailed')); }
  };
  function close() {
    if (closed) return;
    closed = true; open = false;
    unsubscribe();
    state.store.removeKey('newLessons').catch(() => {});
    document.body.classList.remove('m-new-open');
    el.inert = true;
    glide(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(60px)' }], { duration: 220 }).finished.then(() => el.remove());
  }
  function leave() {
    const n = unsaved();
    if (!n) return close();
    const sh = openSheet(`<div><h3>${esc(t('leaveUnsavedTitle'))}</h3><p class="m-note">${esc(tn('leaveUnsaved', n))}</p>
      <div class="btns"><button class="btn danger" data-go>${esc(t('leave'))}</button><button class="btn primary" data-stay>${esc(t('keepEditing'))}</button></div></div>`);
    sh.el.querySelector('[data-stay]').onclick = sh.close;
    sh.el.querySelector('[data-go]').onclick = () => { sh.close(); close(); };
  }
  $('[data-leave]').onclick = leave;
  $('.n-day').onclick = e => {
    const d = e.target.closest('[data-day]'), m = e.target.closest('[data-month]');
    if (d) return setDate(d.dataset.day);
    if (m) { const way = Number(m.dataset.month); s.month = addMonths(s.month, way); resize($('.n-day'), drawDay); return slideIn($('.n-days'), way); }
    if (e.target.closest('[data-cal]')) { s.month = s.month ? null : monthOf(s.date); resize($('.n-day'), drawDay); }
  };
  // Swipe right from the left edge goes back, as on the other inner pages; never when it starts on a lesson.
  let edge = null;
  el.addEventListener('touchstart', e => { const p = e.touches[0]; edge = p.clientX < 28 && !e.target.closest('.n-main') ? p : null; }, { passive: true });
  el.addEventListener('touchend', e => { const p = e.changedTouches[0]; if (edge && p.clientX - edge.clientX > 80 && Math.abs(p.clientY - edge.clientY) < 60) leave(); edge = null; }, { passive: true });

  /** The lessons changed (Undo, an edit, the linked PC): the day follows, new lessons stay where they are. */
  function refresh() {
    if (closed || writes || lift) return;
    snapshot = state.snapshot;
    s.items = dayRows(s.date, s.items);
    drawDay(); drawRows(); drawSave();
    if (!s.asking) drawBox();
  }

  s.items = dayRows(s.date);
  kept?.drafts.forEach(({ date = s.date, at, draft }) => putOn(date, at, { key: nextKey++, draft }));
  document.body.append(el);
  document.body.classList.add('m-new-open');
  drawDay(); drawRows(false); drawBox(); drawSave();
  glide(el, [{ opacity: 0, transform: 'translateX(60px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
  let first = true; // subscribing calls back at once
  const unsubscribe = state.source.subscribe(() => { if (!first) refresh(); });
  first = false;
}
