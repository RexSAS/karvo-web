// Statistics for Karvo's developer (PRIVACY.md "Usage statistics"): this iPhone's settings under a random number made only for
// this, at most once a week. Never names, lessons, notes, rates or earnings. Nothing leaves before Accept; the switch is in Settings.
import { b64url, randomBytes } from '../../link/crypto.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t } from './i18n.js';

export const PRIVACY_URL = 'https://github.com/RexSAS/Karvo/blob/main/PRIVACY.md';
const STATS = globalThis.location?.hostname === 'localhost' ? 'http://localhost:8799/stats' : 'https://link.rxsas.it/stats';
const WEEK = 7 * 864e5;
const onOff = v => (v ? 'on' : 'off');

/** What is sent, and nothing else. */
export function usageOf(id, { version, snapshot, meta, online, pcs }) {
  const n = snapshot.lessons.length;
  return { id, version, lang: meta.lang === 'it' ? 'it' : 'en', theme: meta.look ?? 'glass',
    lessons: n === 0 ? '0' : n <= 10 ? '1–10' : n <= 50 ? '11–50' : '50+',
    athletes: onOff(snapshot.racers?.on), online: onOff(online), pc: onOff(pcs) };
}

// Kept under 'usage': { accepted, off, id, sent, forget }; forget is a number the server still has to delete.
let rec = {}, queue = Promise.resolve();
const keep = (state, next) => { rec = next; return state.store.saveKey('usage', next); };

export async function loadUsage(state) { rec = (await state.store.loadKey('usage').catch(() => null)) ?? {}; }
export const usageAccepted = () => !!rec.accepted;
export const usageOn = () => !!rec.accepted && !rec.off;

/** Accept, or the switch in Settings. Off also asks the server to delete this iPhone's entry. */
export function setUsage(state, on) {
  const { id, forget } = rec;
  return keep(state, on ? { ...rec, accepted: true, off: false } : { accepted: true, off: true, forget: id ?? forget });
}

/** One at a time, so a deletion always follows what was being sent. Offline or refused: tried again at the next opening. */
export function syncUsage(state, version, online) {
  return queue = queue.then(() => sync(state, version, online)).catch(() => {});
}

async function sync(state, version, online) {
  if (rec.forget) {
    const gone = rec.forget;
    if (!(await fetch(`${STATS}/${gone}`, { method: 'DELETE' })).ok) return;
    if (rec.forget === gone) await keep(state, { ...rec, forget: undefined });
  }
  if (!usageOn() || !state.links || Date.now() - (rec.sent ?? 0) < WEEK) return;
  if (!rec.id) await keep(state, { ...rec, id: b64url(randomBytes(16)) }); // first: a number that can't be kept would count twice
  const { id } = rec;
  if (!id) return; // turned off meanwhile
  const body = usageOf(id, { version, snapshot: state.real ?? state.snapshot, meta: state.meta, online, pcs: state.links.pairings.length });
  const r = await fetch(STATS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.ok && rec.id === id) await keep(state, { ...rec, sent: Date.now() });
}

/** At every opening until accepted. */
export function openPrivacyNote(onAccept, onDone) {
  const { el, close } = openSheet(`<div class="m-start"><h3>${esc(t('usageTitle'))}</h3><p>${esc(t('usageBody'))}</p>
    <p><a class="m-link" href="${PRIVACY_URL}" target="_blank" rel="noopener">${esc(t('privacy'))}</a></p>
    <div class="btns"><button class="btn primary" data-ok>${esc(t('usageAccept'))}</button></div></div>`, { onClose: onDone });
  el.querySelector('[data-ok]').onclick = () => { onAccept(); close(); };
}
