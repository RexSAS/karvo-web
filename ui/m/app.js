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
import { openNewLessons } from './newLessons.js';
import { renderCalendar } from './calendar.js';
import { today as todayDate, monthOf } from '../../domain/dates.js';
import { mergeEvents, eventsOn } from '../../domain/events.js';
import { renderOverview, renderMonth, seasonOptionsHtml } from './overview.js';
import { renderBadges, renderStudent, openBadgeUnlock, openSeasonWelcome, seasonMinutes } from './pages.js';
import { badgeProgress, badgeToAnnounce, badgeMark } from '../../domain/badges.js';
import { seasonOf } from '../../domain/seasons.js';
import { seasonWelcome } from '../../domain/stats.js';
import { renderSettings, APP_VERSION } from './settings.js';
import { startScreen, runTour, openWelcome, openWhatsNew, openSoloNote } from './tour.js';
import { reminderState, recordBackup, recordSync } from './backup.js';
import { openRestore } from './restore.js';
import { startOnline, onlineBanner, onlineWorks } from './online.js';
import { makeBackup, hasData, isFresh } from '../../domain/backup.js';
import { Refused } from '../../link/phoneSide.js';
import { startLinks } from './links.js';
import { loadUsage, usageAccepted, setUsage, syncUsage, openPrivacyNote } from './usage.js';
import { shareAsk } from '../../domain/share.js';
import { openShareAsk } from './share.js';
import { fetchNews, openBigNews, renderNews } from './news.js';
import { checkAnswers, hasNewAnswer, showMyReports } from '../report.js';
import { renderAthletes, renderSetup, renderAthlete, openSessionForm, ATHLETE_ICON } from './athletes.js';
import { videoKey } from './videos.js';
import { shareFile } from '../files.js';
import { emptySnapshot } from '../../source/core.js';
import { raceKey, openRaceForm, renderRace, renderStandings, renderRacer } from './races.js';
import { emptyRacers } from '../../domain/racers.js';
import { demoLessons } from '../../source/demo.js';
import { t, tn, setLang, locale, getLang } from './i18n.js';
import { runSplash } from '../splash.js';
import { glint } from '../money.js';
import { racersToCsv } from '../../domain/racersCsv.js';

const ICONS = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  lessons: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  athletes: ATHLETE_ICON,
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
  seasonShift: 0, lifetime: false, showMoney: false, source: null, store: null, links: null, athView: 'sessions', athSel: null };

// The tabs: Athletes between Lessons and Overview while it's on (Settings), as on Android.
const ATH_PAGES = new Set(['setup', 'athlete', 'race', 'standings', 'racer']);
const tabs = () => ['lessons', ...(state.snapshot?.racers?.on ? ['athletes'] : []), 'overview', 'settings'];

// The look: Alpine Glass (default), Alpine Night or Classic. Kept under `look`: as on Android 4.0.1, an earlier
// `theme` choice is not carried over, so everyone starts on Alpine Glass once and can switch back in Settings.
const applyLook = v => { document.body.classList.toggle('classic', v === 'classic'); document.body.classList.toggle('glass', v === 'glass'); };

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
const picks = () => ({ lessons: state.snapshot.lessons, picks: state.meta.quickPicks ?? DEFAULT_PICKS, onPicks: actions.setPicks });

export const actions = {
  setTab(tab) { state.tab = tab; state.cal = null; state.page = null; state.flash = null; state.selected = null; state.athSel = null; render(); },
  /** An inner page of Overview ({ kind: 'badges' } or { kind: 'student', key }), Athletes or Settings; null goes back, to where the tab was. */
  openPage(page) {
    const view = document.querySelector('.m-view');
    if (page && state.page) state.page.scroll = view.scrollTop;
    const tab = !page ? state.tab : page.kind === 'news' ? 'settings' : ATH_PAGES.has(page.kind) ? 'athletes' : 'overview';
    if (page && !state.page) state.tabScroll = tab === state.tab ? view.scrollTop : 0;
    state.tab = tab; state.page = page; state.athSel = null;
    view.scrollTop = 0; render(); view.scrollTop = (page ? page.scroll : state.tabScroll) ?? 0;
  },
  /** Holding a session or an athlete starts selecting with it; each tap then adds or removes one. null stops. */
  athSelect(id) {
    if (id == null) state.athSel = null;
    else { const s = new Set(state.athSel); s.has(id) ? s.delete(id) : s.add(id); state.athSel = s; }
    render();
  },
  /** Back where an inner page was opened from (a race's racers, a circuit's races …), else to the tab. */
  back() { if (state.page) { const { from } = state.page; state.page = null; actions.openPage(from ?? null); } else actions.setCal(null); },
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
    openNewLessons(state, actions);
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
  /** The complete backup as a file through the Share sheet; only a completed share counts. */
  async backupNow() {
    const file = new File([JSON.stringify(makeBackup(state.snapshot, state.meta))], `karvo-backup-${today()}.json`, { type: 'application/json' });
    if (!await shareFile(file)) return false;
    await saveMeta(recordBackup(state.meta));
    return true;
  },
  openRestore: () => openRestore(state, actions),
  /** Everything becomes what [backup] holds (ui/m/restore.js kept the current data first). */
  async restore(backup) {
    try { await actions.putBack(() => ({ ...emptySnapshot(), ...backup.data }), backup.settings); } catch { alert(t('saveFailed')); return false; }
    return true;
  },
  toast: (text, action = 'OK', onAction = () => {}, onKept) => toast(text, action, onAction, onKept),
  /** After [added] new lessons were saved and not undone. */
  lessonsKept(added) { const ask = shareAsk(state.snapshot.lessons.length, added, state.meta.shareAsked); if (ask) askToShare(ask); },
  setPicks: list => saveMeta({ ...state.meta, quickPicks: list }),
  /** From a linked PC, onto an empty iPhone (checked again inside the change); its few notes stay. Throws if it can't. */
  restoreFromPc: backup => actions.putBack(s => {
    if (!isFresh(s)) throw new Refused(t('phoneNotEmpty'));
    return { ...emptySnapshot(), ...backup.data, events: mergeEvents(backup.data.events, s.events ?? []) };
  }, backup.settings),
  async putBack(change, settings) {
    const before = state.meta;
    state.meta = { ...before, ...settings }; // first: a badge it already reached isn't announced again
    try { await state.source.apply(change); } catch (e) { state.meta = before; throw e; }
    if (settings.lang) setLang(settings.lang);
    if (settings.look) applyLook(settings.look);
    Object.assign(state, { page: null, athSel: null, selected: null, seasonShift: 0, lifetime: false });
    await saveMeta(state.meta);
    toast(t('restoreDone'), 'OK', () => {});
  },
  /** For Excel, or to move to Android: not a complete backup. */
  exportCsv() {
    // With Athletes on, its tables follow the lessons (as on Android).
    const csv = lessonsToCsv(state.snapshot.lessons, payOf(state.snapshot).titleOf) + (state.snapshot.racers?.on ? racersToCsv(state.snapshot.racers) : '');
    const file = new File([csvFileBytes(csv)], csvFileName(today()), { type: 'text/csv' });
    return shareFile(file);
  },
  setLang(l) { setLang(l); return saveMeta({ ...state.meta, lang: l }); },
  async setUsage(on) {
    try { await setUsage(state, on); } catch { return actions.flash(t('saveFailed'), true); }
    syncUsage(state, APP_VERSION, onlineWorks());
  },
  setTheme(v) { applyLook(v); return saveMeta({ ...state.meta, look: v }); },
  /** On an empty app the tour shows example lessons (never saved; the real snapshot waits in state.real until it ends). */
  tour() {
    if (!state.snapshot.lessons.length) {
      state.real = state.snapshot;
      state.snapshot = { ...state.real, lessons: demoLessons().map(l => ({ ...l, rateId: null, notes: t('tourSample') })) };
    }
    runTour(tab => actions.setTab(tab), () => { if (state.real) { state.snapshot = state.real; state.real = null; } actions.setTab('lessons'); });
  },
  pcSynced() { return saveMeta(recordSync(state.meta)); },
  /** Athletes on or off (Settings). The first time on: the default disciplines and a welcome; off keeps everything. */
  setAthletes(on) {
    const first = on && !state.snapshot.racers;
    state.source.apply(s => ({ ...s, racers: s.racers ? { ...s.racers, on } : on ? emptyRacers(getLang()) : undefined })).then(() => {
      if (!first) return;
      const sh = openSheet(`<div class="m-start"><img class="kevin" src="img/kevin-athletes.svg" alt="" width="150" height="145" style="display:block;margin:0 auto">
        <h3>${esc(t('athRacersWelcomeTitle'))}</h3><p>${esc(t('athRacersWelcomeBody'))}</p>
        <div class="btns"><button class="btn primary" data-ok>${esc(t('athRacersSetup'))}</button></div></div>`);
      sh.el.querySelector('[data-ok]').onclick = () => { sh.close(); actions.openPage({ kind: 'setup' }); };
    }, () => alert(t('saveFailed')));
  },
  /** An announcement's button: a place in Karvo. Switched off, Athletes is turned on in Settings. */
  openPlace(place) {
    actions.setTab({ 'new-lesson': 'lessons', athletes: state.snapshot.racers?.on ? 'athletes' : 'settings', overview: 'overview' }[place] ?? 'settings');
    if (place === 'new-lesson') actions.add();
    if (place === 'backups') document.querySelector('.m-view [data-backup]').closest('.m-card').scrollIntoView();
  },
  /** A news card's ✕ (or a big one's page closed): never shown again. */
  closeNews(id) { if (!state.meta.newsClosed?.includes(id)) return saveMeta({ ...state.meta, newsClosed: [...(state.meta.newsClosed ?? []), id] }); },
  get state() { return state; },
  render: () => render({ keepFocus: true }),
};

/** Recordings and race PDFs that neither the data nor a kept copy mentions any more (after a restore) leave the iPhone. */
async function sweepFiles() {
  const keys = await state.store.keys(); // first: a clip filmed meanwhile isn't in it
  const used = new Set([state.snapshot, ...(await state.source.copies()).map(c => c.backup.data)].flatMap(d =>
    [...(d.racers?.videos ?? []).map(v => videoKey(v.id)), ...(d.racers?.races ?? []).map(x => raceKey(x.id))]));
  for (const k of keys) if (/^(video|race):/.test(k) && !used.has(k)) await state.store.removeKey(k);
}

/** News from Karvo, looked for at every opening: a changed file is kept (and redrawn), then a big one opens once. */
async function refreshNews() {
  const file = await fetchNews();
  if (file != null && file !== state.meta.newsFile) await saveMeta({ ...state.meta, newsFile: file });
  openBigNews(state.meta, id => actions.closeNews(id), place => actions.openPlace(place));
}

const monthName = m => new Date(m + '-15').toLocaleString(locale(), { month: 'long', year: 'numeric' });
export const reminder = () => reminderState(state.meta, { hasData: hasData(state.snapshot), changedAt: state.source.changedAt });
export const backupLine = r => r.never ? t('noBackupDays', r.days) : r.days ? tn('lastBackupDays', r.days) : t('lastBackupToday');

function render({ keepFocus = false } = {}) {
  if (!state.snapshot) return;
  // Count from the first lesson, not from install: an empty app keeps its start date fresh.
  if (!hasData(state.snapshot) && Date.now() - Date.parse(state.meta.startedAt ?? 0) > 36e5) {
    saveMeta({ ...state.meta, startedAt: new Date().toISOString() }); return;
  }
  const r = reminder();
  const screen = document.querySelector('.m-screen');
  const titles = { lessons: t('lessons'), athletes: t('athRacers'), overview: t('overview'), settings: t('settings') };
  if (state.tab === 'athletes' && !state.snapshot.racers?.on) { state.tab = 'lessons'; state.page = null; }
  const nav = screen.querySelector('.m-tabs');
  if (nav.dataset.tabs !== tabs().join()) { nav.dataset.tabs = tabs().join(); nav.innerHTML = tabs().map(k => `<button data-tab="${k}">${ICONS[k]}<span></span></button>`).join(''); }
  const cal = state.tab === 'lessons' && state.cal, page = state.tab !== 'lessons' && state.page;
  const athlete = page?.kind === 'athlete' && state.snapshot.racers?.squad.find(x => x.id === page.id);
  const student = page?.kind === 'student' && students(state.snapshot.lessons).find(s => studentKey(s.name) === page.key);
  screen.querySelector('.m-head h1').textContent = cal ? t('calendar') : page ? (page.kind === 'badges' ? t('badges') : page.kind === 'news' ? t('newsTitle') : page.kind === 'month' ? monthName(page.month) : page.kind === 'setup' ? t('athRacersSetup') : page.kind === 'athlete' ? athlete?.name ?? '' : page.kind === 'race' ? t('athRace') : page.kind === 'standings' ? page.circuit : page.kind === 'racer' ? page.name : student?.name ?? '') : titles[state.tab];
  screen.querySelector('[data-setup]').hidden = state.tab !== 'athletes' || !!page || !!state.athSel;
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
  const banner = screen.querySelector('.m-banner-slot'), online = onlineBanner();
  const todays = eventsOn(state.snapshot.events, today()).map(e => e.text).join(' · ');
  const answer = state.tab === 'lessons' && !cal && !state.real && hasNewAnswer();
  banner.innerHTML = (answer ? `<div class="m-banner" role="status"><span>${esc(t('reportAnswered'))}</span><button data-answer>${esc(t('reportAnsweredSee'))}</button></div>` : '') + (todays ? `<div class="m-banner m-today" role="status"><span>${esc(t('eventToday', todays))}</span></div>` : '') + (online ? `<div class="m-banner" role="status"><span>${esc(online[0])}</span><button data-online>${esc(online[1])}</button>${online[3] ? `<button data-later aria-label="${esc(t('close'))}">✕</button>` : ''}</div>` : r.banner && !onlineWorks() && !state.real
    ? `<div class="m-banner" role="status"><span>${esc(backupLine(r))}</span><button data-backup>${esc(t('backupNow'))}</button></div>` : '');
  banner.querySelector('[data-answer]')?.addEventListener('click', () => { const s = openSheet('<form novalidate></form>'); showMyReports(s.el, t, s.close).then(() => render()); });
  banner.querySelector('[data-online]')?.addEventListener('click', () => online[2]());
  banner.querySelector('[data-later]')?.addEventListener('click', () => saveMeta({ ...state.meta, onlineAskedAt: new Date().toISOString() }));
  banner.querySelector('[data-backup]')?.addEventListener('click', () => actions.backupNow());
  const view = screen.querySelector('.m-view');
  const focused = keepFocus && document.activeElement?.classList.contains('m-search') ? document.activeElement.selectionStart : null;
  const scroll = view.scrollTop;
  (cal ? renderCalendar : page ? { badges: renderBadges, student: renderStudent, month: renderMonth, setup: renderSetup, athlete: renderAthlete, race: renderRace, standings: renderStandings, racer: renderRacer, news: renderNews }[page.kind]
    : { lessons: renderLessons, athletes: renderAthletes, overview: renderOverview, settings: renderSettings }[state.tab])(view, state, actions);
  view.scrollTop = scroll;
  if (focused != null) { const s = view.querySelector('.m-search'); s.focus(); s.setSelectionRange(focused, focused); }
  screen.querySelectorAll('.m-tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false'));
  screen.querySelectorAll('.m-tabs button span').forEach(s => { s.textContent = titles[s.parentElement.dataset.tab]; });
  const athFab = state.tab === 'athletes' && !page && state.athView !== 'stats' && !state.athSel;
  screen.querySelector('.m-fab').hidden = !(state.tab === 'lessons' && !cal) && !athFab;
  screen.querySelector('.m-fab').setAttribute('aria-label', athFab ? t(state.athView === 'races' ? 'athRaceNew' : 'athTrainingNew') : t('addLesson'));
  document.querySelector('.m-backdrop')?.setAttribute('data-tab', state.tab);
}

/** The page arrives: comes forward from 104 % and settles with a soft spring (season change), or slides in from the side (tab swipe). */
function arrive(dx = 0) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.m-view').animate([{ opacity: 0, transform: dx ? `translateX(${dx}px)` : 'scale(1.04)' }, { opacity: 1, transform: 'none' }],
    { duration: 380, easing: 'cubic-bezier(.2, 1.3, .4, 1)' });
}

/** Waits for a free screen on one of the tabs (a new badge, a sheet, the tour … come first), then asks, once. */
function askToShare(ask) {
  if (state.meta.shareAsked) return;
  if (document.hidden || state.page || state.cal || state.selected || document.querySelector('.m-sheet, .m-new, .m-tour, .m-scan')) { setTimeout(askToShare, 1000, ask); return; }
  openShareAsk(ask, text => actions.toast(text), () => saveMeta({ ...state.meta, shareAsked: true }));
}

/** A short message above the tab bar with one action (Undo); it goes after 5 seconds, and then [onKept] runs if it wasn't tapped. */
function toast(text, actionLabel, onAction, onKept) {
  document.querySelector('.m-toast')?.remove();
  const el = document.createElement('div');
  el.className = 'm-toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(text)}</span><button>${esc(actionLabel)}</button>`;
  let acted = false;
  el.querySelector('button').onclick = () => { acted = true; el.remove(); onAction(); };
  document.body.append(el);
  setTimeout(() => { el.remove(); if (!acted) onKept?.(); }, 5000);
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
  applyLook(state.meta.look ?? 'glass');
  navigator.serviceWorker?.register('sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});

  document.querySelectorAll('header, main#app, section#empty, #banner').forEach(e => e.remove());
  const screen = document.createElement('div');
  screen.className = 'm-screen';
  screen.innerHTML = `<div class="m-head"><button class="m-icon" data-back aria-label="${esc(t('close'))}" hidden>${ICONS.back}</button><div class="m-title"><h1></h1><span class="m-sub"></span></div>
    <select class="m-pill" data-season-pick aria-label="${esc(t('seasonMode'))}"></select>
    <button class="m-icon" data-search></button>
    <button class="m-icon" data-cal aria-label="${esc(t('calendar'))}">${ICONS.calendar}</button>
    <button class="btn small m-setup" data-setup hidden>${esc(t('athRacersSetup'))}</button></div><div class="m-banner-slot"></div><div class="m-view"></div>
    <button class="m-fab" aria-label="${esc(t('addLesson'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M12 7v10M7 12h10"/></svg></button>
    <nav class="m-tabs"></nav>`;
  document.body.prepend(screen);
  screen.before(backdrop());
  runSplash();
  screen.querySelector('.m-fab').onclick = () => state.tab === 'athletes' ? state.athView === 'races' ? openRaceForm(null, state, actions) : openSessionForm(null, state) : actions.add();
  screen.querySelector('[data-setup]').onclick = () => actions.openPage({ kind: 'setup' });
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
  screen.addEventListener('touchstart', e => {
    const p = e.touches[0];
    swipe = e.target.closest('.m-chips, .m-tabs, .m-athgrid, input, select, textarea') ? null : { x: p.clientX, y: p.clientY, row: !!e.target.closest('.m-row') };
  }, { passive: true });
  screen.addEventListener('touchend', e => {
    const p = e.changedTouches[0], open = state.page || (state.tab === 'lessons' && state.cal);
    if (!swipe || Math.abs(p.clientY - swipe.y) > 60 || state.selected || state.athSel) { swipe = null; return; }
    const dx = p.clientX - swipe.x;
    if (open) { if (swipe.x < 28 && dx > 80) actions.back(); }
    else if (Math.abs(dx) > 80 && !(dx > 0 && swipe.row)) {
      const next = tabs()[tabs().indexOf(state.tab) + (dx < 0 ? 1 : -1)];
      if (next) { actions.setTab(next); arrive(dx < 0 ? 40 : -40); }
    }
    swipe = null;
  }, { passive: true });
  screen.querySelector('.m-tabs').onclick = e => { const b = e.target.closest('button'); if (b) actions.setTab(b.dataset.tab); };
  state.source.subscribe(s => { if (state.real) { state.real = s; return; } state.snapshot = s; render(); celebrate(); });
  // Once per version: welcome (fresh app) or What's new (after an update), then the version is remembered.
  const start = startScreen(state.meta.seenVersion, APP_VERSION, state.snapshot.lessons.length > 0);
  if (start === 'whatsNew') await state.source.keepCopy('update');
  await saveMeta({ ...state.meta, seenVersion: APP_VERSION });
  // The one-person note comes first, once; the welcome or What's new follows when it's closed (without holding up the rest).
  const greet = () => {
    if (start === 'welcome') openWelcome(() => actions.tour(), () => actions.openRestore());
    if (start === 'whatsNew') openWhatsNew('Karvo');
  };
  const notes = () => {
    if (state.meta.soloNoteSeen) return greet();
    saveMeta({ ...state.meta, soloNoteSeen: true }); openSoloNote(greet);
  };
  await loadUsage(state);
  if (usageAccepted()) notes(); else openPrivacyNote(() => actions.setUsage(true), notes);
  // First open in a new season: last season in one line. Always remember this season, so it shows once.
  const season = seasonOf(today(), state.snapshot.seasonStartMonth);
  const welcome = seasonWelcome(state.snapshot.lessons, today(), state.snapshot.seasonStartMonth, state.meta.welcomedSeason);
  if (state.meta.welcomedSeason !== season.startYear) await saveMeta({ ...state.meta, welcomedSeason: season.startYear });
  if (welcome) openSeasonWelcome(welcome);
  await startOnline(state, actions);
  sweepFiles().catch(() => {});
  const lookForNews = () => { refreshNews(); checkAnswers().then(() => { if (hasNewAnswer()) render({ keepFocus: true }); }); };
  lookForNews();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lookForNews(); syncUsage(state, APP_VERSION, onlineWorks()); } });
  state.links = await startLinks(state, actions);
  syncUsage(state, APP_VERSION, onlineWorks());
  // New lessons not saved when iOS closed the app: their page comes back with them.
  const kept = await state.store.loadKey('newLessons').catch(() => null);
  if (kept) openNewLessons(state, actions, kept);
  setInterval(() => render(), 60 * 60 * 1000); // reminders move on while the app stays open
}
