// The online backup on the iPhone: turning it on and off, the copy that leaves by itself after a change, and getting it back
// on a new iPhone. Its record is under 'online': { id, key, phone, credential, code, at, sent, failSince, stopped }.
import { onlineBackup, openWay, newRecord, newCode, codeWay, OnlineError } from '../../link/online.js';
import { createPasskey, usePasskey, forgetPasskey } from './passkey.js';
import { makeBackup, hasData } from '../../domain/backup.js';
import { today } from '../../domain/dates.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t, tn, locale } from './i18n.js';

// Not for everyone until the passkey has been tried on a real iPhone (tools/passkey-test.html), the relay is deployed and
// PRIVACY.md says it (docs/privacy-online-backup.patch): then RELEASED = true.
const RELEASED = false, LOCAL = globalThis.location?.hostname === 'localhost';
export const onlineAvailable = RELEASED || LOCAL;
const BASE = LOCAL ? 'http://localhost:8799' : 'https://link.rxsas.it';

const DAY = 864e5, SETTLE_MS = 5000, RETRY_MS = 60000, REFRESH_DAYS = 30, FAILING_DAYS = 3, ASK_AGAIN_DAYS = 30;
let ctx = null, rec = null, timer = null, busy = null;

const data = () => ctx.state.real ?? ctx.state.snapshot; // during the tour the snapshot is made up
const keep = async next => { rec = next; await (next ? ctx.state.store.saveKey('online', next) : ctx.state.store.removeKey('online')); ctx.actions.render(); };
const soon = (ms = SETTLE_MS) => { clearTimeout(timer); timer = setTimeout(() => sync(), ms); };
const changedAt = () => ctx.state.source.changedAt ?? '';

export async function startOnline(state, actions) {
  if (!onlineAvailable) return;
  ctx = { state, actions };
  rec = await state.store.loadKey('online').catch(() => null);
  state.source.subscribe(() => soon());
  document.addEventListener('visibilitychange', () => sync()); // leaving: what hasn't gone yet; coming back: the same
  addEventListener('online', () => sync());
  actions.render();
}

/** Sends a copy if something changed since the last one. Never an empty Karvo: the good copy stays. */
function sync() {
  clearTimeout(timer);
  if (!ctx || !rec || rec.stopped || !hasData(data())) return Promise.resolve();
  if (rec.sent === changedAt() && Date.now() - Date.parse(rec.at) < REFRESH_DAYS * DAY) return Promise.resolve();
  return busy ??= send().finally(() => { busy = null; if (rec && !rec.stopped && rec.sent !== changedAt()) soon(rec.failed ? RETRY_MS : SETTLE_MS); });
}

async function send() {
  const mine = rec.id, sent = changedAt(), backup = makeBackup(data(), ctx.state.meta);
  let change;
  try {
    await onlineBackup(rec, BASE).save(backup, today());
    change = { sent, at: backup.createdAt, failSince: null, failed: false };
  } catch (e) {
    if (['gone', 'moved'].includes(e.reason)) change = { stopped: e.reason };
    // Offline on the slopes is normal, and so is being a moment too quick: only the rest counts as not working.
    else change = { failed: true, failSince: rec.failSince ?? (e.reason === 'busy' || navigator.onLine === false ? null : new Date().toISOString()) };
  }
  if (rec?.id === mine) await keep({ ...rec, ...change }).catch(() => {});
}

const failingDays = () => rec?.failSince ? Math.floor((Date.now() - Date.parse(rec.failSince)) / DAY) : 0;
/** The online copy is looking after things: no need to ask for a file. */
export const onlineWorks = () => !!rec && !rec.stopped && failingDays() < FAILING_DAYS;

/** The banner to show, or null: [text, button, action, closable]. */
export function onlineBanner() {
  if (!ctx || ctx.state.real) return null;
  if (rec?.stopped === 'moved') return [t('onMoved'), t('onUseThis'), useThis];
  if (rec?.stopped === 'gone') return [t('onGone'), t('onTurnOn'), turnOn];
  if (rec && !onlineWorks()) return [tn('onFailing', failingDays()), t('onTryAgain'), () => sync()];
  if (rec || !hasData(data()) || Date.now() - Date.parse(ctx.state.meta.onlineAskedAt ?? 0) < ASK_AGAIN_DAYS * DAY) return null;
  return [t('onBetter'), t('onTurnOn'), turnOn, true];
}

const when = iso => new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** The part of Settings → Backup about it. */
export function renderOnline(el) {
  if (!ctx) { el.hidden = true; return; }
  const on = rec && !rec.stopped;
  const line = !rec ? t('onWhy') : rec.stopped ? t(rec.stopped === 'moved' ? 'onMoved' : 'onGone') : !hasData(data()) ? t('onEmpty')
    : rec.failed ? t('onWaiting', when(rec.at)) : t('onLast', when(rec.at));
  el.innerHTML = `<div class="m-onrow"><b>${esc(t('onTitle'))}</b><span class="${on ? 'on' : ''}">${esc(t(on ? 'onOn' : 'onOff'))}</span></div>
    <p class="m-note">${esc(line)}</p>
    <div class="row">${on ? `<button class="btn small" data-code>${esc(t('onCode'))}</button><button class="btn small danger" data-off>${esc(t('onTurnOff'))}</button>`
      : `<button class="btn primary" data-on>${esc(t(rec?.stopped === 'moved' ? 'onUseThis' : 'onTurnOn'))}</button>`}</div>`;
  el.querySelector('[data-on]')?.addEventListener('click', rec?.stopped === 'moved' ? useThis : turnOn);
  el.querySelector('[data-code]')?.addEventListener('click', addCode);
  el.querySelector('[data-off]')?.addEventListener('click', turnOff);
}

const problem = e => alert(t({ offline: 'onNoNet', gone: 'onNotFound', busy: 'onBusy', big: 'onBig', unreadable: 'onUnreadable' }[e instanceof OnlineError ? e.reason : ''] ?? 'onServer'));

function turnOn() {
  if (!hasData(data())) return alert(t('onNothing'));
  const s = openSheet(`<div><h3>${esc(t('onTitle'))}</h3><p>${esc(t('onExplain'))}</p><p class="m-note">${esc(t('onExplainKey'))}</p>
    <div class="btns"><button class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('onTurnOn'))}</button></div></div>`);
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('[data-ok]').onclick = async e => {
    e.target.disabled = true;
    const way = await createPasskey(); // first: it must follow the tap
    s.close();
    if (way) return begin('passkey', way);
    const code = newCode();
    showCode(code, t('onNoKey'), async () => begin('code', await codeWay(code)));
  };
}

async function begin(kind, way) {
  const next = newRecord(), online = onlineBackup(next, BASE), sent = changedAt(), backup = makeBackup(data(), ctx.state.meta);
  try {
    await online.save(backup, today(), true);
    await online.addWay(kind, way);
    // Once, the whole way back: the key from its slot, then the copy.
    const back = await onlineBackup(await openWay(way, BASE), BASE).load('latest');
    if (JSON.stringify(back.data.lessons.map(l => l.id)) !== JSON.stringify(backup.data.lessons.map(l => l.id))) throw new OnlineError('unreadable');
    forgetPasskey(rec?.credential); // of one that no longer exists
    await keep({ ...next, credential: way.credential ?? null, code: kind === 'code', at: backup.createdAt, sent });
    ctx.actions.toast(t('onDone'));
  } catch (e) {
    online.remove().catch(() => {});
    forgetPasskey(way.credential);
    problem(e);
  }
}

/** Shows a spare code; [done] runs only after "I saved it". */
function showCode(code, why, done) {
  const s = openSheet(`<div><h3>${esc(t('onCode'))}</h3><p>${esc(why)}</p><p class="m-code">${esc(code)}</p><p class="m-note">${esc(t('onCodeKeep'))}</p>
    <div class="row"><button class="btn small" data-share>${esc(t('onCodeShare'))}</button></div>
    <div class="btns"><button class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('onCodeSaved'))}</button></div></div>`);
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('[data-share]').onclick = () => {
    const text = `${t('onCodeText')} ${code}`;
    (navigator.share ? navigator.share({ text }) : navigator.clipboard.writeText(text).then(() => ctx.actions.toast(t('onCopied')))).catch(() => {});
  };
  s.el.querySelector('[data-ok]').onclick = () => { s.close(); done(); };
}

function addCode() {
  const code = newCode();
  showCode(code, t(rec.code ? 'onCodeNew' : 'onCodeWhy'), async () => {
    try { await onlineBackup(rec, BASE).addWay('code', await codeWay(code)); await keep({ ...rec, code: true }); ctx.actions.toast(t('onCodeDone')); } catch (e) { problem(e); }
  });
}

async function turnOff() {
  if (!confirm(t('onOffConfirm'))) return;
  const old = rec;
  try { await onlineBackup(old, BASE).remove(); } catch (e) { if (e.reason !== 'gone') return problem(e); }
  forgetPasskey(old.credential);
  await keep(null);
}

async function useThis() {
  if (!confirm(t('onUseThisConfirm'))) return;
  try { await onlineBackup(rec, BASE).claim(); await keep({ ...rec, stopped: null, sent: null }); await sync(); } catch (e) { e.reason === 'gone' ? await keep({ ...rec, stopped: 'gone' }) : problem(e); }
}

/** The copies online of this iPhone's own backup, newest first ([] while it's off). */
export async function onlineCopies(record = rec) {
  if (!record) return [];
  const online = onlineBackup(record, BASE), out = [];
  for (const which of await online.copies()) out.push(await online.load(which));
  return out;
}

/** A new iPhone: confirm with it, or type the spare code; [show] gets the copies and what to do once one is restored. */
export function openFromOnline(show) {
  const s = openSheet(`<div><h3>${esc(t('onRestoreTitle'))}</h3><p>${esc(t('onRestoreBody'))}</p>
    <button class="btn primary m-wide" data-key>${esc(t('onRestoreKey'))}</button>
    <form novalidate><label class="m-field" for="on-code">${esc(t('onRestoreCode'))}</label><input class="m-input" id="on-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX">
    <p class="m-err" data-msg role="status"></p>
    <div class="btns"><button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn" data-go>${esc(t('onRestoreUse'))}</button></div></form></div>`);
  const say = k => { s.el.querySelector('[data-msg]').textContent = k ? t(k) : ''; };
  const find = async (way, none, details) => {
    if (!way) return say(none);
    say('onLooking');
    let found, copies;
    try { found = { ...await openWay(way, BASE), ...details }; copies = await onlineCopies(found); } catch (e) { return say({ offline: 'onNoNet', gone: 'onNotFound', unreadable: 'onUnreadable' }[e.reason] ?? 'onServer'); }
    s.close();
    // From here on this iPhone is the one that saves; the one before says so and stops.
    show(copies, async () => { try { await onlineBackup(found, BASE).claim(); await keep({ ...found, at: copies[0].createdAt, sent: null }); soon(); } catch (e) { problem(e); } });
  };
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('[data-key]').onclick = async () => { say(''); await find(await usePasskey(), 'onNoPasskey', { code: false }); };
  s.el.querySelector('form').onsubmit = async e => { e.preventDefault(); await find(await codeWay(s.el.querySelector('#on-code').value), 'onBadCode', { code: true }); };
}
