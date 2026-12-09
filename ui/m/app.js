// The iPhone app (opened from the Home Screen): its own lessons, tabs like the Android app, backup reminders,
// and the PC link with the iPhone as master.
import { openStore } from '../../source/idbStore.js';
import { createLocalSource } from '../../source/local.js';
import { students, studentKey } from '../../domain/stats.js';
import { lessonsToCsv, csvFileBytes, csvFileName } from '../../domain/csv.js';
import { payOf, rateCss } from '../../domain/rates.js';
import { openSheet } from './sheet.js';
import { today } from '../../domain/dates.js';
import { esc } from '../html.js';
import { renderLessons, openLessonSheet, openEventSheet, DEFAULT_PICKS } from './lessons.js';
import { renderCalendar } from './calendar.js';
import { today as todayDate, monthOf } from '../../domain/dates.js';
import { eventsOn } from '../../domain/events.js';
import { renderOverview, renderMonth, seasonOptionsHtml } from './overview.js';
import { renderBadges, renderStudent, openBadgeUnlock, openSeasonWelcome, seasonMinutes } from './pages.js';
import { badgeProgress, badgeToAnnounce, badgeMark } from '../../domain/badges.js';
import { seasonOf } from '../../domain/seasons.js';
import { seasonWelcome } from '../../domain/stats.js';
import { renderSettings, APP_VERSION } from './settings.js';
import { startScreen, runTour, openWelcome, openWhatsNew, openSoloNote } from './tour.js';
import { reminderState, snooze, recordBackup, recordSync } from './backup.js';
import { startLinks } from './links.js';
import { demoLessons } from '../../source/demo.js';
import { t, setLang, locale } from './i18n.js';
import { runSplash } from '../splash.js';
import { glint } from '../money.js';

const ICONS = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  lessons: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
};

// The backdrop's stars and, on Settings, faint snowflakes (decorative only). The sky and the ridges are CSS (--sky, --ridges).
const STARS = [[.08,.04,.9],[.20,.12,.7],[.33,.07,.5],[.41,.27,.6],[.52,.03,.8],[.61,.18,.5],[.70,.08,.9],[.78,.30,.6],[.86,.14,1],[.93,.40,.7],
  [.12,.32,.5],[.27,.22,.6],[.47,.15,.4],[.57,.34,.5],[.66,.42,.4],[.83,.05,.5],[.03,.19,.6],[.37,.38,.4],[.74,.24,.7],[.96,.09,.5]];
const FLAKE = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M22 11h-4.17l3.24-3.24-1.41-1.42L15 11h-2V9l4.66-4.66-1.42-1.41L13 6.17V2h-2v4.17L7.76 2.93 6.34 4.34 11 9v2H9L4.34 6.34 2.93 7.76 6.17 11H2v2h4.17l-3.24 3.24 1.41 1.42L9 13h2v2l-4.66 4.66 1.42 1.41L11 17.83V22h2v-4.17l3.24 3.24 1.42-1.41L13 15v-2h2l4.66 4.66 1.41-1.42L17.83 13H22z"/></svg>';
function backdrop() {
  const el = document.createElement('div');
  el.className = 'm-backdrop';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg class="stars" viewBox="0 0 100 100" preserveAspectRatio="none">${STARS.map(([x, y, a], i) =>
    `<ellipse cx="${x * 100}" cy="${y * 100}" rx="${i % 3 ? .28 : .4}" ry="${i % 3 ? .13 : .19}" fill="#fff" opacity="${a}"/>`).join('')}</svg>
    <i class="flake f1">${FLAKE}</i><i class="flake f2">${FLAKE}</i><i class="flake f3">${FLAKE}</i>`;
  return el;
}

const state = { tab: 'lessons', snapshot: null, meta: null, search: '', searchOpen: false, rateFilter: null, paidFilter: null, selected: null,
  seasonShift: 0, lifetime: false, showMoney: false, source: null, store: null, links: null };

function fatal(message) {
  document.body.className = 'm';
  document.body.innerHTML = `<div class="m-full"><h2>Karvo</h2><p>${esc(message)}</p></div>`;
}

async function saveMeta(next) {
  state.meta = next;
  await state.store.saveKey('meta', next).catch(() => {});
  render();
}

// The hour shortcuts are this iPhone's own (like Android's), kept with the reminders in meta.
const picks = () => ({ lessons: state.snapshot.lessons, picks: state.meta.quickPicks ?? DEFAULT_PICKS, onPicks: list => saveMeta({ ...state.meta, quickPicks: list }) });

export const actions = {
  setTab(tab) { state.tab = tab; state.cal = null; state.page = null; state.flash = null; state.selected = null; render(); },
  /** An inner page of Overview ({ kind: 'badges' } or { kind: 'student', key }); null goes back. */
  openPage(page) { state.tab = 'overview'; state.page = page; document.querySelector('.m-view').scrollTop = 0; render(); },
  back() { if (state.page) actions.openPage(null); else actions.setCal(null); },
  /** Opens (or moves) the calendar on the Lessons tab; null closes it. */
  setCal(cal) { state.cal = cal; render(); },
  openCalendar() { const d = todayDate(); actions.setCal({ month: monthOf(d), day: d }); },
  /** A result line in Settings that survives the redraw the change itself causes. */
  flash(text, err = false) { state.flash = { text, err }; render(); },
  setSearch(q) { state.search = q; render({ keepFocus: true }); },
  /** The magnifier opens the search field; closing it clears the search (as on Android). */
  toggleSearch() {
    state.searchOpen = !state.searchOpen;
    if (!state.searchOpen) Object.assign(state, { search: '', paidFilter: null, rateFilter: null });
    render();
    if (state.searchOpen) document.querySelector('.m-search')?.focus();
  },
  setRateFilter(id) { state.rateFilter = id; render(); },
  setPaidFilter(v) { state.paidFilter = v; render(); },
  /** Lessons and Overview share the season shown: { seasonShift } and/or { lifetime }. */
  setSeason(v) { Object.assign(state, v); render(); arrive(); },
  /** Deletes lessons at once and offers Undo for a few seconds (as on Android); Undo puts them back with their ids. */
  deleteLessons(ids) {
    const gone = state.snapshot.lessons.filter(l => ids.includes(l.id));
    return state.source.deleteLessons(ids).then(() => toast(ids.length === 1 ? t('lessonDeleted') : t('lessonsDeleted', ids.length), t('undo'),
      () => state.source.apply(s => ({ ...s, lessons: [...s.lessons, ...gone] })).catch(() => alert(t('saveFailed')))));
  },
  /** Holding a lesson starts selecting with it; then each tap adds or removes one. null stops selecting. */
  select(id) {
    if (id == null) state.selected = null;
    else { const s = new Set(state.selected); s.has(id) ? s.delete(id) : s.add(id); state.selected = s; }
    render();
  },
  deleteSelected() {
    const ids = [...state.selected];
    if (!confirm(t('deleteLessonsConfirm', ids.length))) return;
    actions.deleteLessons(ids).then(() => actions.select(null), () => alert(t('saveFailed')));
  },
  /** The rate list, the one the selected lessons are all on ticked. */
  rateSelected() {
    const pay = payOf(state.snapshot), ids = [...state.selected];
    const on = new Set(state.snapshot.lessons.filter(l => state.selected.has(l.id)).map(l => pay.rateOf(l)?.id));
    const s = openSheet(`<div class="m-ratepick"><h3>${esc(t('changeRate'))}</h3>${pay.rates.map(r =>
      `<button class="m-row" data-r="${r.id}"><span class="who"><span class="rate-dot" style="background:${rateCss(r.color)}"></span> ${esc(r.title)}</span><span class="dur">${on.size === 1 && on.has(r.id) ? '✓' : ''}</span></button>`).join('')}
      <div class="btns"><button class="btn" data-cancel>${esc(t('cancel'))}</button></div></div>`);
    s.el.querySelector('[data-cancel]').onclick = s.close;
    s.el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      s.close();
      state.source.setLessonsRate(ids, Number(b.dataset.r)).then(() => actions.select(null), () => alert(t('saveFailed')));
    });
  },
  toggleMoney() { state.showMoney = !state.showMoney; glint(state.showMoney); render(); },
  add() {
    openLessonSheet({ names: students(state.snapshot.lessons).map(s => s.name), pay: payOf(state.snapshot), ...picks(), onSave: l => state.source.addLesson(l) });
  },
  edit(lesson) {
    openLessonSheet({ lesson, names: students(state.snapshot.lessons).map(s => s.name), pay: payOf(state.snapshot), ...picks(),
      onSave: l => state.source.updateLesson(l), onDelete: id => actions.deleteLessons([id]) });
  },
  editEvent(id, date) {
    const event = id == null ? null : state.snapshot.events.find(e => e.id === id);
    openEventSheet({ event, date, onSave: v => event ? state.source.updateEvent({ ...event, ...v }) : state.source.addEvent(v),
      onDelete: eid => state.source.deleteEvent(eid) });
  },
  /** CSV through the Share sheet; only a completed share counts as a backup. */
  async backupNow() {
    const file = new File([csvFileBytes(lessonsToCsv(state.snapshot.lessons, payOf(state.snapshot).titleOf))], csvFileName(today()), { type: 'text/csv' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch { return false; } // cancelled: not a backup
    } else {
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    await saveMeta(recordBackup(state.meta));
    return true;
  },
  snooze() { return saveMeta(snooze(state.meta)); },
  setLang(l) { setLang(l); return saveMeta({ ...state.meta, lang: l }); },
  setTheme(v) { document.body.classList.toggle('classic', v === 'classic'); return saveMeta({ ...state.meta, theme: v }); },
  /** On an empty app the tour shows example lessons (never saved; the real snapshot waits in state.real until it ends). */
  tour() {
    if (!state.snapshot.lessons.length) {
      state.real = state.snapshot;
      state.snapshot = { ...state.real, lessons: demoLessons().map(l => ({ ...l, rateId: null, notes: t('tourSample') })) };
    }
    runTour(tab => actions.setTab(tab), () => { if (state.real) { state.snapshot = state.real; state.real = null; } actions.setTab('lessons'); });
  },
  pcSynced() { return saveMeta(recordSync(state.meta)); },
  get state() { return state; },
  render: () => render(),
};

function renderBlocking(r) {
  let el = document.querySelector('.m-full.m-backup');
  if (r.level !== 'blocking') { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'm-full m-backup'; document.body.append(el); }
  el.innerHTML = `<h2>${esc(t('backupNeededTitle'))}</h2><p>${esc(backupLine(r))}</p><p>${esc(t('backupNeededBody'))}</p>
    <button class="btn primary" data-backup>${esc(t('backupNow'))}</button>
    ${r.canSnooze ? `<button class="btn" data-snooze>${esc(t('remindTomorrow'))}</button>` : ''}`;
  el.querySelector('[data-backup]').onclick = () => actions.backupNow();
  el.querySelector('[data-snooze]')?.addEventListener('click', () => actions.snooze());
}

const neverBackedUp = () => !state.meta.lastBackupAt && !state.meta.lastPcSyncAt;
const monthName = m => new Date(m + '-15').toLocaleString(locale(), { month: 'long', year: 'numeric' });
export const backupLine = r => t(neverBackedUp() ? 'noBackupDays' : 'lastBackup', r.days);

function render({ keepFocus = false } = {}) {
  if (!state.snapshot) return;
  // Count from the first lesson, not from install: an empty app keeps its start date fresh.
  if (!state.snapshot.lessons.length && Date.now() - Date.parse(state.meta.startedAt ?? 0) > 36e5) {
    saveMeta({ ...state.meta, startedAt: new Date().toISOString() }); return;
  }
  const r = reminderState(state.meta, new Date(), state.snapshot.lessons.length > 0);
  const screen = document.querySelector('.m-screen');
  const titles = { lessons: t('lessons'), overview: t('overview'), settings: t('settings') };
  const cal = state.tab === 'lessons' && state.cal, page = state.tab === 'overview' && state.page;
  const student = page?.kind === 'student' && students(state.snapshot.lessons).find(s => studentKey(s.name) === page.key);
  screen.querySelector('.m-head h1').textContent = cal ? t('calendar') : page ? (page.kind === 'badges' ? t('badges') : page.kind === 'month' ? monthName(page.month) : student?.name ?? '') : titles[state.tab];
  screen.querySelector('[data-back]').hidden = !cal && !page;
  screen.querySelector('[data-cal]').hidden = state.tab !== 'lessons' || !!cal;
  const onLessons = state.tab === 'lessons' && !cal;
  const search = screen.querySelector('[data-search]');
  search.hidden = !onLessons || !!state.selected;
  search.innerHTML = state.searchOpen ? ICONS.close : ICONS.search;
  search.setAttribute('aria-label', t(state.searchOpen ? 'closeSearch' : 'searchAction'));
  const pick = screen.querySelector('[data-season-pick]');
  pick.hidden = !(onLessons && !state.selected) && !(state.tab === 'overview' && !page);
  pick.innerHTML = seasonOptionsHtml(state);
  screen.querySelector('.m-sub').textContent = '';
  const banner = screen.querySelector('.m-banner-slot');
  const todays = eventsOn(state.snapshot.events, today()).map(e => e.text).join(' · ');
  banner.innerHTML = (todays ? `<div class="m-banner m-today" role="status"><span>${esc(t('eventToday', todays))}</span></div>` : '') + (r.level === 'banner'
    ? `<div class="m-banner" role="status"><span>${esc(backupLine(r))}</span><button data-backup>${esc(t('backupNow'))}</button></div>` : '');
  banner.querySelector('[data-backup]')?.addEventListener('click', () => actions.backupNow());
  const view = screen.querySelector('.m-view');
  const focused = keepFocus && document.activeElement?.classList.contains('m-search') ? document.activeElement.selectionStart : null;
  const scroll = view.scrollTop;
  (cal ? renderCalendar : page ? { badges: renderBadges, student: renderStudent, month: renderMonth }[page.kind]
    : { lessons: renderLessons, overview: renderOverview, settings: renderSettings }[state.tab])(view, state, actions);
  view.scrollTop = scroll;
  if (focused != null) { const s = view.querySelector('.m-search'); s.focus(); s.setSelectionRange(focused, focused); }
  screen.querySelectorAll('.m-tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false'));
  screen.querySelectorAll('.m-tabs button span').forEach(s => { s.textContent = titles[s.parentElement.dataset.tab]; });
  screen.querySelector('.m-fab').hidden = state.tab !== 'lessons' || !!cal;
  document.querySelector('.m-backdrop')?.setAttribute('data-tab', state.tab);
  renderBlocking(r);
}

/** The page arrives: comes forward from 104 % and settles with a soft spring (season change), or slides in from the side (tab swipe). */
function arrive(dx = 0) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.m-view').animate([{ opacity: 0, transform: dx ? `translateX(${dx}px)` : 'scale(1.04)' }, { opacity: 1, transform: 'none' }],
    { duration: 380, easing: 'cubic-bezier(.2, 1.3, .4, 1)' });
}

/** A short message above the tab bar with one action (Undo); it goes after 5 seconds. */
function toast(text, actionLabel, onAction) {
  document.querySelector('.m-toast')?.remove();
  const el = document.createElement('div');
  el.className = 'm-toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(text)}</span><button>${esc(actionLabel)}</button>`;
  el.querySelector('button').onclick = () => { el.remove(); onAction(); };
  document.body.append(el);
  setTimeout(() => el.remove(), 5000);
}

/** A badge reached (here or from a linked PC) gets its unlock moment once; losing hours never re-announces. */
function celebrate() {
  const { lessons, seasonStartMonth } = state.snapshot, season = seasonOf(today(), seasonStartMonth);
  const minutes = seasonMinutes(lessons, today(), seasonStartMonth), badge = badgeToAnnounce(season, badgeProgress(minutes).earned, state.meta.badgeMark);
  if (!badge) return;
  saveMeta({ ...state.meta, badgeMark: badgeMark(season, badge) });
  openBadgeUnlock(badge, () => actions.openPage({ kind: 'badges' }));
}

export async function startIphone() {
  document.body.className = 'm';
  try {
    state.store = await openStore();
    navigator.storage?.persist?.().catch(() => {}); // ask iOS not to clear the lessons when the iPhone runs low on space
    state.meta = (await state.store.loadKey('meta')) ?? { startedAt: new Date().toISOString(), lang: (navigator.language || '').startsWith('it') ? 'it' : 'en' };
    await state.store.saveKey('meta', state.meta).catch(() => {}); // a full iPhone must still open (and offer Back up now)
    state.source = await createLocalSource(state.store);
  } catch { return fatal(t('cantSave')); }
  setLang(state.meta.lang);
  document.body.classList.toggle('classic', state.meta.theme === 'classic');
  navigator.serviceWorker?.register('sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});

  document.querySelectorAll('header, main#app, section#empty, #banner').forEach(e => e.remove());
  const screen = document.createElement('div');
  screen.className = 'm-screen';
  screen.innerHTML = `<div class="m-head"><button class="m-icon" data-back aria-label="${esc(t('close'))}" hidden>${ICONS.back}</button><div class="m-title"><h1></h1><span class="m-sub"></span></div>
    <select class="m-pill" data-season-pick aria-label="${esc(t('seasonMode'))}"></select>
    <button class="m-icon" data-search></button>
    <button class="m-icon" data-cal aria-label="${esc(t('calendar'))}">${ICONS.calendar}</button></div><div class="m-banner-slot"></div><div class="m-view"></div>
    <button class="m-fab" aria-label="${esc(t('addLesson'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M12 7v10M7 12h10"/></svg></button>
    <nav class="m-tabs">${['lessons', 'overview', 'settings'].map(k => `<button data-tab="${k}">${ICONS[k]}<span></span></button>`).join('')}</nav>`;
  document.body.prepend(screen);
  screen.before(backdrop());
  runSplash();
  screen.querySelector('.m-fab').onclick = actions.add;
  screen.querySelector('[data-cal]').onclick = () => actions.openCalendar();
  screen.querySelector('[data-back]').onclick = () => actions.back();
  screen.querySelector('[data-search]').onclick = () => actions.toggleSearch();
  screen.querySelector('[data-season-pick]').onchange = e => {
    const v = e.target.value;
    actions.setSeason(v === 'life' ? { lifetime: true, seasonShift: 0 } : { lifetime: false, seasonShift: Number(v) });
  };
  // As on Android: swipe right from the left edge goes back from inner pages; on the three tabs a sideways swipe
  // switches tab (left to right on a lesson deletes it instead, and the chips scroll sideways on their own).
  let swipe = null;
  const TABS = ['lessons', 'overview', 'settings'];
  screen.addEventListener('touchstart', e => {
    const p = e.touches[0];
    swipe = e.target.closest('.m-chips, .m-tabs, input, select, textarea') ? null : { x: p.clientX, y: p.clientY, row: !!e.target.closest('.m-row') };
  }, { passive: true });
  screen.addEventListener('touchend', e => {
    const p = e.changedTouches[0], open = state.page || (state.tab === 'lessons' && state.cal);
    if (!swipe || Math.abs(p.clientY - swipe.y) > 60 || state.selected) { swipe = null; return; }
    const dx = p.clientX - swipe.x;
    if (open) { if (swipe.x < 28 && dx > 80) actions.back(); }
    else if (Math.abs(dx) > 80 && !(dx > 0 && swipe.row)) {
      const next = TABS[TABS.indexOf(state.tab) + (dx < 0 ? 1 : -1)];
      if (next) { actions.setTab(next); arrive(dx < 0 ? 40 : -40); }
    }
    swipe = null;
  }, { passive: true });
  screen.querySelector('.m-tabs').onclick = e => { const b = e.target.closest('button'); if (b) actions.setTab(b.dataset.tab); };
  state.source.subscribe(s => { if (state.real) { state.real = s; return; } state.snapshot = s; render(); celebrate(); });
  // Once per version: welcome (fresh app) or What's new (after an update), then the version is remembered.
  const start = startScreen(state.meta.seenVersion, APP_VERSION, state.snapshot.lessons.length > 0);
  await saveMeta({ ...state.meta, seenVersion: APP_VERSION });
  // The one-person note comes first, once; the welcome or What's new follows when it's closed (without holding up the rest).
  const greet = () => {
    if (start === 'welcome') openWelcome(() => actions.tour());
    if (start === 'whatsNew') openWhatsNew('Karvo');
  };
  if (state.meta.soloNoteSeen) greet();
  else { await saveMeta({ ...state.meta, soloNoteSeen: true }); openSoloNote(greet); }
  // First open in a new season: last season in one line. Always remember this season, so it shows once.
  const season = seasonOf(today(), state.snapshot.seasonStartMonth);
  const welcome = seasonWelcome(state.snapshot.lessons, today(), state.snapshot.seasonStartMonth, state.meta.welcomedSeason);
  if (state.meta.welcomedSeason !== season.startYear) await saveMeta({ ...state.meta, welcomedSeason: season.startYear });
  if (welcome) openSeasonWelcome(welcome);
  state.links = await startLinks(state, actions);
  setInterval(() => render(), 60 * 60 * 1000); // reminders move on while the app stays open
}
