// Athletes' videos on the iPhone, as Android 4.0 (RacerVideos, RacerVideoPlayer): each athlete filmed at a session with
// the iPhone's own camera (no time limit, its zoom), kept inside Karvo (IndexedDB, 'video:<id>'), played with slow motion
// down to a tenth (drag down) and frame by frame (drag sideways). A linked PC streams them (link/phoneSide.js videoChunk).
import { changeRacers } from './athletes.js';
import { shareFile } from '../files.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t, locale } from './i18n.js';

export const videoKey = id => `video:${id}`;
const CAMERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10l5-3v10l-5-3z"/><rect x="3" y="6" width="12" height="12" rx="2"/></svg>';
const when = ms => new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Opens the iPhone camera for [racerId] at session [trainingId]; the clip is kept and listed. */
export function film(state, trainingId, racerId, onDone = () => {}) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'video/*' });
  input.setAttribute('capture', 'environment');
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    const id = Date.now(); // never one used before: a kept copy may still point at an older recording
    try { await state.store.saveKey(videoKey(id), file); }
    catch { return alert(t('athVideoFull')); }
    await changeRacers(state, x => ({ ...x, videos: [...(x.videos ?? []), { id, racerId, trainingId, takenAt: file.lastModified || Date.now(), type: file.type || 'video/mp4' }] }));
    onDone();
  };
  input.click();
}

/** The videos of a session, one line per athlete who came: their clips and a camera to film one more. */
export function sessionVideosHtml(r, session) {
  const here = r.squad.filter(x => session.present.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
  if (!here.length) return '';
  const vids = (r.videos ?? []).filter(v => v.trainingId === session.id);
  return `<h4>${esc(t('athRacerVideos'))}</h4><div class="m-vids">${here.map(x => {
    const mine = vids.filter(v => v.racerId === x.id).sort((a, b) => a.takenAt - b.takenAt);
    return `<div class="line"><span class="who">${esc(x.name)}</span><span class="clips">${mine.map((v, i) => `<button class="clip" data-play="${v.id}" aria-label="${esc(t('athRacerVideos'))} ${i + 1}">▶ ${i + 1}</button>`).join('')}</span>
      <button class="m-icon cam" data-film="${x.id}" aria-label="${esc(t('athFilm', x.name))}">${CAMERA}</button></div>`;
  }).join('')}</div>`;
}

/** An athlete's videos, newest first, with the session's day and discipline. */
export function racerVideosHtml(r, racerId, sub) {
  const mine = (r.videos ?? []).filter(v => v.racerId === racerId).sort((a, b) => b.takenAt - a.takenAt);
  if (!mine.length) return '';
  return `<div class="m-card"><h2>${esc(t('athRacerVideos'))}</h2>${mine.map(v => {
    const s = r.sessions.find(q => q.id === v.trainingId);
    return `<button class="m-mrow" data-play="${v.id}"><span class="name">▶ ${esc(when(v.takenAt))}</span><span class="sub">${esc(s ? sub(s) : '')}</span></button>`;
  }).join('')}</div>`;
}

/** Wires [el]'s play and film buttons; onDone after a clip is added or deleted (to show the list again). */
export function wireVideos(el, state, trainingId = null, onDone = () => {}) {
  el.querySelectorAll('[data-play]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); play(state, Number(b.dataset.play), onDone); }));
  el.querySelectorAll('[data-film]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); film(state, trainingId, Number(b.dataset.film), onDone); }));
}

/** The player: tap to play or pause, drag down to slow down (to a tenth), drag sideways to step frame by frame. */
export async function play(state, id, onDone = () => {}) {
  const meta = (state.snapshot.racers.videos ?? []).find(v => v.id === id);
  const blob = await state.store.loadKey(videoKey(id)).catch(() => null);
  if (!meta) return;
  if (!blob) return alert(t('athVideoGone'));
  const racer = state.snapshot.racers.squad.find(x => x.id === meta.racerId);
  const url = URL.createObjectURL(blob);
  const s = openSheet(`<div class="m-player"><div class="top"><b>${esc(racer?.name ?? '')}</b><span>${esc(when(meta.takenAt))}</span><em data-speed>1×</em></div>
    <div class="stage"><video playsinline muted src="${url}"></video><div class="pad" aria-label="${esc(t('athPlayerHint'))}"></div></div>
    <input type="range" min="0" max="1000" value="0" data-seek aria-label="${esc(t('athPlayerSeek'))}">
    <p class="m-note">${esc(t('athPlayerHint'))}</p>
    <div class="btns"><button class="btn danger" data-del>${esc(t('delete'))}</button><button class="btn" data-share>${esc(t('save'))}</button><button class="btn primary" data-close>${esc(t('close'))}</button></div></div>`,
  { onClose: () => URL.revokeObjectURL(url) });
  const $ = q => s.el.querySelector(q), video = $('video'), pad = $('.pad'), seek = $('[data-seek]'), speed = $('[data-speed]');
  const FRAME = 1 / 30, setRate = r => { video.playbackRate = r; speed.textContent = `${r < 1 ? r.toFixed(1) : '1'}×`; };
  video.addEventListener('timeupdate', () => { if (video.duration) seek.value = String(Math.round(1000 * video.currentTime / video.duration)); });
  seek.oninput = () => { if (video.duration) video.currentTime = video.duration * seek.value / 1000; };
  video.play().catch(() => {});
  let g = null;
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); g = { x: e.clientX, y: e.clientY, rate: video.playbackRate, time: video.currentTime, mode: null }; };
  pad.onpointermove = e => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.mode ??= Math.abs(dx) > 12 ? 'step' : Math.abs(dy) > 12 ? 'slow' : null;
    if (g.mode === 'slow') setRate(Math.min(1, Math.max(.1, g.rate - dy / 300)));
    if (g.mode === 'step') { video.pause(); video.currentTime = Math.min(video.duration || 0, Math.max(0, g.time + Math.round(dx / 10) * FRAME)); }
  };
  pad.onpointerup = () => { if (g && !g.mode) video.paused ? video.play().catch(() => {}) : video.pause(); g = null; };
  $('[data-close]').onclick = s.close;
  // Backups don't hold videos: Save sends the clip to Photos or Files.
  $('[data-share]').onclick = () => shareFile(new File([blob], `${racer?.name ?? 'karvo'}-${new Date(meta.takenAt).toISOString().slice(0, 10)}.${/quicktime/.test(blob.type) ? 'mov' : 'mp4'}`, { type: blob.type || 'video/mp4' }));
  $('[data-del]').onclick = async () => {
    if (!confirm(t('athVideoDelete'))) return;
    s.close();
    await changeRacers(state, x => ({ ...x, videos: (x.videos ?? []).filter(v => v.id !== id) }));
    state.store.removeKey(videoKey(id)).catch(() => {});
    onDone();
  };
}

/** A piece of a video for a linked PC (link/videoStream.js asks for CHUNK bytes at a time), as base64. */
export async function videoChunk(store, id, offset, length) {
  const blob = await store.loadKey(videoKey(id));
  if (!blob) throw new Error('gone');
  const bytes = new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { size: blob.size, data: btoa(bin) };
}
