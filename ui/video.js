// The racer video player (Android RacerVideoPlayer): the video streams in from the phone into memory, then plays.
// Nothing is saved: closing drops it. Speed 1× / ½× / ¼× (gold while slowed); , and . step a frame while paused.
import { loadVideo } from '../link/videoStream.js';
import { esc } from './html.js';

const SPEEDS = [1, .5, .25], FRAME = 1 / 30; // phone clips are 30 fps; the browser doesn't tell the frame rate

export function openPlayer(title, chunk) {
  const d = document.createElement('dialog');
  d.className = 'player';
  d.innerHTML = `<form method="dialog"><div class="p-head"><h3>${esc(title)}</h3><button class="icon-btn" aria-label="Close">✕</button></div>
    <div class="p-stage"><div class="p-load"><span>Loading from the phone…</span><div class="p-bar"><i></i></div></div></div>
    <div class="p-tools" hidden><button type="button" class="btn small" data-speed>1×</button><span class="sub"><kbd>,</kbd> <kbd>.</kbd> step a frame</span></div></form>`;
  document.body.append(d);
  const signal = { aborted: false };
  let url = null;
  d.addEventListener('close', () => { signal.aborted = true; if (url) URL.revokeObjectURL(url); d.remove(); });
  d.showModal();

  const bar = d.querySelector('.p-bar i'), label = d.querySelector('.p-load span');
  loadVideo(chunk, { signal, onProgress: (got, size) => {
    bar.style.width = `${Math.round(got * 100 / size)}%`;
    label.textContent = `Loading from the phone · ${(got / 1048576).toFixed(1)} of ${(size / 1048576).toFixed(1)} MB`;
  } }).then(blob => {
    if (signal.aborted) return;
    url = URL.createObjectURL(blob);
    const video = Object.assign(document.createElement('video'), { src: url, controls: true, autoplay: true, playsInline: true });
    d.querySelector('.p-stage').replaceChildren(video);
    const tools = d.querySelector('.p-tools'), speed = tools.querySelector('[data-speed]');
    tools.hidden = false;
    speed.onclick = () => {
      video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
      speed.textContent = { 1: '1×', .5: '½×', .25: '¼×' }[video.playbackRate];
      speed.classList.toggle('gold', video.playbackRate !== 1);
    };
    d.addEventListener('keydown', e => {
      const step = { ',': -FRAME, '.': FRAME }[e.key];
      if (!step) return;
      video.pause();
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + step));
      e.preventDefault();
    });
    video.focus();
  }).catch(e => { if (!signal.aborted) { label.textContent = e.message; d.querySelector('.p-load').classList.add('err'); } });
}
