// Starts the app: picks the data source, keeps UI state, and redraws every panel from each new snapshot.
// With a linked phone, the live phone is the source while connected and the read-only backup otherwise.
import { createDemoSource } from './source/demo.js';
import { createBackupSource } from './source/backup.js';
import { createLinkedSource, needsRestore, guardedStore } from './source/linked.js';
import { loadBackups, saveBackup, needsSyncBackup } from './source/pcBackups.js';
import { openStore } from './source/idbStore.js';
import { emptySnapshot, createSource } from './source/core.js';
import { contents, backupFromPc } from './domain/backup.js';
import { createConnection, deleteRoom, RELAY_URL } from './link/connection.js';
import { pcName } from './link/pairing.js';
import { monthOf, today, addMonths } from './domain/dates.js';
import { runSplash } from './ui/splash.js';
import { renderBanner } from './ui/banner.js';
import { renderEmpty } from './ui/empty.js';
import { paintMoney, glint } from './ui/money.js';
import { pickTextFile } from './ui/files.js';
import { renderCalendar } from './ui/calendar.js';
import { renderLessons } from './ui/lessons.js';
import { fillStatementOnPrint, printStatement } from './ui/statement.js';
import { openLessonDialog } from './ui/lessonDialog.js';
import { payOf } from './domain/rates.js';
import { renderOverview } from './ui/overview.js';
import { renderStats } from './ui/stats.js';
import { openSettings } from './ui/settings.js';
import { openLinkDialog } from './ui/link.js';
import { openEventDialog } from './ui/eventDialog.js';
import { showPhoneScreen } from './ui/phone.js';
import { openStudent } from './ui/student.js';
import { students } from './domain/stats.js';
import { renderRacers } from './ui/racers.js';
import { paintRidges } from './ui/ridges.js';

const APP_VERSION = 'web-2';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Testing only: point at a local relay (wrangler dev). Never another host, so a link can't be redirected.
const RELAY = /^ws:\/\/localhost(:\d+)?$/.test(params.get('relay') ?? '') ? params.get('relay') : RELAY_URL;

const state = {
  source: null, unsub: null, snapshot: emptySnapshot(), view: monthOf(today()), selDay: null, showMoney: false, search: '', paidFilter: null, rateFilter: null, filtersOpen: false,
  trainer: localStorage.getItem('karvo.trainer') === '1', // instructor or trainer view, kept on this PC
  store: null, backup: null, conn: null, pairing: null, link: { paired: false, state: 'offline', peerName: '', phoneNewer: false },
};

export const actions = {
  setSearch(q) { state.search = q; render(); },
  setPaidFilter(paid) { state.paidFilter = paid; render(); },
  setRateFilter(id) { state.rateFilter = id; render(); },
  toggleFilters() { state.filtersOpen = !state.filtersOpen; render(); },
  setView(month) { state.view = month; state.selDay = null; render(); },
  selectDay(date) { state.view = monthOf(date); state.selDay = date; render(); },
  editEvent(date, id = null) {
    const event = id == null ? null : state.snapshot.events.find(e => e.id === id);
    openEventDialog({ title: new Date(date + 'T12:00').toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }), event,
      onSave: text => event ? state.source.updateEvent({ ...event, text }) : state.source.addEvent({ date, text }),
      onDelete: eid => state.source.deleteEvent(eid) });
  },
  openStudent(key) { openStudent(key, state, actions); },
  selectRacer(id) { state.racerId = id; render(); },
  toggleTrainer() { state.trainer = !state.trainer; localStorage.setItem('karvo.trainer', state.trainer ? '1' : ''); render(); },
  setStatsLifetime(on) { state.statsLifetime = on; render(); },
  toggleMoney() {
    state.showMoney = !state.showMoney;
    document.body.classList.add('reveal');
    glint(state.showMoney);
    render();
    setTimeout(() => document.body.classList.remove('reveal'), 300);
  },
  add() {
    openLessonDialog({ defaultDate: state.selDay ?? (state.view === monthOf(today()) ? today() : state.view + '-01'),
      lessons: state.snapshot.lessons, studentNames: students(state.snapshot.lessons).map(s => s.name), readOnly: false, pay: payOf(state.snapshot),
      onSave: async l => { await state.source.addLesson(l); actions.selectDay(l.date); } });
  },
  edit(lesson) {
    openLessonDialog({ lesson, lessons: state.snapshot.lessons, studentNames: students(state.snapshot.lessons).map(s => s.name), readOnly: !state.source.canEdit, pay: payOf(state.snapshot),
      onSave: l => state.source.updateLesson(l), onDelete: id => state.source.deleteLesson(id) });
  },
  async importCsv() {
    const text = await pickTextFile();
    if (text == null) return null;
    return state.source.importCsv(text);
  },
  linkPhone() {
    openLinkDialog({ relayUrl: RELAY, appVersion: APP_VERSION, onLinked: async (conn, record) => {
      startLink(record, conn); // first: the phone's first snapshot may already be on its way
      try { await state.store?.savePairing(record); } catch { state.backup.storageError = true; }
    } });
  },
  async unlink() {
    const { conn, pairing } = state;
    if (conn?.state === 'connected') await conn.send('unpaired').catch(() => {});
    await conn?.stop();
    if (pairing) deleteRoom(pairing, RELAY);
    await state.store?.removePairing().catch(() => {});
    state.conn = state.pairing = null;
    state.link = { paired: false, state: 'offline', peerName: '', phoneNewer: false };
    await useBackup();
  },
};

const panels = [['lessons', renderLessons], ['calendar', renderCalendar], ['overview', renderOverview], ['stats', renderStats]];

function render() {
  const { source, snapshot } = state;
  renderBanner($('banner'), { status: source.status, syncedAt: snapshot.syncedAt, storageError: source.storageError, link: state.link });
  // The trainer view needs the phone's Racers (on in its Settings); without them the switch hides and the instructor view shows.
  const trainer = state.trainer && !!snapshot.racers;
  $('trainer-btn').hidden = !snapshot.racers;
  $('trainer-btn').setAttribute('aria-pressed', trainer);
  const empty = source.status === 'backup' && snapshot.lessons.length === 0 && !trainer;
  $('empty').hidden = !empty;
  $('app').hidden = empty;
  $('app').classList.toggle('trainer', trainer);
  if (empty) renderEmpty($('empty'), { paired: state.link.paired, linkPhone: actions.linkPhone, importCsv: () => actions.importCsv().catch(e => alert(e.message)) });
  else if (trainer) renderRacers({ list: $('r-sessions'), attendance: $('r-attendance'), months: $('r-months'), stats: $('r-stats'), racer: $('r-racer') }, state, actions);
  else panels.forEach(([id, fn]) => fn($(id), state, actions));
  paintMoney(state.showMoney);
}

function useSource(src) {
  if (state.source === src) return;
  state.unsub?.();
  state.source = src;
  state.unsub = src.subscribe(snapshot => { state.snapshot = snapshot; render(); });
}

async function useBackup() {
  // Re-read the store: while linked it received every phone snapshot.
  if (state.store) { try { state.backup = await createBackupSource(state.store); } catch {} }
  useSource(state.backup);
  render();
}

function startLink(record, existing = null) {
  state.pairing = record;
  state.link = { paired: true, state: existing?.state ?? 'offline', peerName: record.peerName, phoneNewer: false };
  const conn = state.conn = existing ?? createConnection({ record, relayUrl: RELAY, appVersion: APP_VERSION, myName: pcName(navigator.userAgent) });
  const backupSnap = state.snapshot;
  // Before the first phone sync of each day, the PC keeps its previous copy as a backup (up to 3, like Android).
  const base = state.store ?? { save: async () => {} };
  const withDailyBackup = { save: async snap => {
    if (state.store) {
      const current = await state.store.load().catch(() => null);
      if (current && needsSyncBackup(await loadBackups(state.store), current)) await saveBackup(state.store, current, 'sync').catch(() => {});
    }
    return base.save(snap);
  } };
  const store = guardedStore(withDailyBackup, backupSnap);
  const linked = createLinkedSource(conn, store, { peerName: record.peerName, full: backupSnap.full });
  let asked = false, declined = false;

  linked.subscribe(async snap => {
    if (conn !== state.conn) return;
    useSource(linked);
    if (asked || declined) return;
    asked = true;
    if (!needsRestore(snap, backupSnap, linked.takesFull)) return;
    const c = contents(backupFromPc(backupSnap)), count = (n, one, many = one + 's') => n ? `${n} ${n === 1 ? one : many}` : '';
    const what = [count(c.lessons, 'lesson'), ...(linked.takesFull ? [count(c.athletes, 'athlete'), count(c.races, 'race')] : [])].filter(Boolean).join(', ');
    if (confirm(`Restore to the phone?\n\nYour phone is empty. This PC has a backup of it: ${what}.`))
      linked.restore(backupSnap).catch(e => alert(e.message));
    else declined = true; // keep the PC backup (the guard holds empty snapshots back) and don't ask again in this tab
  });
  conn.on('peer', p => {
    state.link.peerName = p.name;
    if (p.name !== record.peerName) { record.peerName = p.name; state.store?.savePairing(record).catch(() => {}); }
  });
  conn.on('message', m => { if (m.t === 'unpaired') actions.unlink(); });
  conn.on('state', s => {
    if (conn !== state.conn) return;
    Object.assign(state.link, { state: s, phoneNewer: conn.phoneNewer });
    if (s === 'unlinked') return actions.unlink();
    if (s !== 'connected' && state.source === linked) { asked = false; useBackup(); }
    else render();
  });
  if (!existing) conn.start();
  else if (existing.state === 'connected') render();
}

async function boot() {
  if (showPhoneScreen()) return 'phone';
  runSplash();
  if (params.has('demo')) { useSource(createDemoSource()); return; }
  try {
    state.store = await openStore();
    state.backup = await createBackupSource(state.store);
  } catch {
    state.backup = createSource({ status: 'backup', canEdit: false, initial: emptySnapshot() });
    state.backup.storageError = true;
  }
  useSource(state.backup);
  const pairing = await state.store?.loadPairing().catch(() => null);
  if (pairing) startLink(pairing);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') state.conn?.retryNow(); });
  addEventListener('pagehide', () => state.conn?.stop());
}

if (await boot() !== 'phone') startPcUi();

function startPcUi() {
paintRidges($('ridges'));
addEventListener('resize', render);
$('trainer-btn').onclick = actions.toggleTrainer;
$('settings-btn').onclick = () => openSettings(state.source, () => state.snapshot,
  params.has('demo') ? null : { paired: state.link.paired, peerName: state.link.peerName, unlink: actions.unlink, linkPhone: actions.linkPhone },
  params.has('demo') || !state.store ? null : { store: state.store, canRestore: state.source.status === 'backup' },
  // Every lesson on that rate, from all months, as a statement.
  rate => printStatement({ ...state, search: '', paidFilter: null, rateFilter: rate.id, rateOnly: true }));

fillStatementOnPrint(() => state);

// Keyboard: N adds a lesson, ← → change month, / searches. Not while typing or with a dialog open (Esc closes those).
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]') || $('app').hidden || $('app').classList.contains('trainer')) return;
  const go = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (go) actions.setView(addMonths(state.view, go));
  else if (e.key.toLowerCase() === 'n' && state.source.canEdit) actions.add();
  else if (e.key === '/') $('l-search').focus();
  else return;
  e.preventDefault();
});

// Tooltips for anything with data-tip (chart marks).
const tip = $('tip');
document.addEventListener('mousemove', e => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t.dataset.tip;
  Object.assign(tip.style, { display: 'block', left: e.clientX + 12 + 'px', top: e.clientY + 12 + 'px' });
});
}
