// Welcome on first open (with a quick spotlight tour), What's new once after an update, and the tour itself.
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t } from './i18n.js';
import { kevinIdle } from '../../domain/dates.js';

// Kevin, the Karvo penguin, comes out of the snow to say hello (the SVG carries its own small animation).
const KEVIN = `<img class="m-kevin" src="${kevinIdle()}" alt="" width="150" height="145">`;
const up = (html, i) => html.replace(/^<(\w+)/, `<$1 class="up" style="--d:${i * 80}ms"`); // staggered entrance

const num = v => Number(String(v ?? '').replace(/^web-/, '')) || null;

/** 'welcome' on a fresh app, 'whatsNew' after an update (also for apps from before this screen existed), else 'none'. */
export function startScreen(seenVersion, current, hasLessons) {
  if (seenVersion == null) return hasLessons ? 'whatsNew' : 'welcome';
  const seen = num(seenVersion), now = num(current);
  return seen != null && now != null && seen < now ? 'whatsNew' : 'none';
}

/** Steps: the tab they live on, the element they point at, and their texts. */
export const TOUR = [
  { tab: 'lessons', sel: '.m-fab', title: 'tourAddTitle', body: 'tourAddBody' },
  { tab: 'lessons', sel: '[data-search]', title: 'tourSearchTitle', body: 'tourSearchBody' },
  { tab: 'lessons', sel: '.m-events', title: 'tourEventsTitle', body: 'tourEventsBody' },
  { tab: 'overview', sel: '[data-season-pick]', title: 'tourSeasonTitle', body: 'tourSeasonBody' },
  { tab: 'overview', sel: '.m-badge-slot', title: 'tourBadgesTitle', body: 'tourBadgesBody' },
  { tab: 'overview', sel: '.m-donut', title: 'tourStudentsTitle', body: 'tourStudentsBody' },
  { tab: 'settings', sel: '[data-rates]', title: 'tourSettingsTitle', body: 'tourSettingsBody' },
  { tab: 'settings', sel: '.m-view [data-backup]', title: 'tourBackupTitle', body: 'tourBackupBody' },
  { tab: 'settings', sel: '.m-view [data-links]', title: 'tourPcTitle', body: 'tourPcBody' },
  { tab: 'settings', sel: '.m-view [data-report]', title: 'tourReportTitle', body: 'tourReportBody' },
];

/** Dims the app except the step's element; Next / Skip. `setTab` switches the app to the step's tab; onEnd runs when it closes. */
export function runTour(setTab, onEnd = () => {}) {
  const el = document.createElement('div');
  el.className = 'm-tour';
  el.innerHTML = '<div class="hole"></div><div class="tip"></div>';
  document.body.append(el);
  const hole = el.querySelector('.hole');
  let i = 0;
  const end = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); onEnd(); };
  const show = async () => {
    const step = TOUR[i];
    if (!step) return end();
    setTab(step.tab);
    const target = document.querySelector(step.sel);
    target?.scrollIntoView({ block: 'center' });
    // Wait for the target's own entrance (the + slides up 14px as the app opens), or the ring lands where it was.
    await Promise.all(target?.getAnimations().map(a => a.finished.catch(() => {})) ?? []);
    const r = target?.getBoundingClientRect();
    const low = r && r.top + r.height / 2 > innerHeight / 2;
    // The same hole moves from target to target (CSS transition); with no target it shrinks to the centre.
    Object.assign(hole.style, r ? { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px`,
      borderRadius: getComputedStyle(target).borderRadius === '50%' ? '50%' : '16px' }
      : { left: '50%', top: '50%', width: '0px', height: '0px' });
    el.querySelector('.tip').outerHTML = `<div class="tip ${low ? 'top' : 'bottom'}" role="dialog" aria-live="polite"><small>${i + 1}/${TOUR.length}</small><h3>${esc(t(step.title))}</h3><p>${esc(t(step.body))}</p>
      <div class="btns"><button class="btn" data-skip>${esc(t('tourSkip'))}</button><button class="btn primary" data-next>${esc(t(i === TOUR.length - 1 ? 'tourDone' : 'tourNext'))}</button></div></div>`;
    el.querySelector('[data-skip]').onclick = end;
    el.querySelector('[data-next]').onclick = () => { i++; show(); };
  };
  show();
}

/** Once, on first open (and once for those who already had the app): Karvo is one person's work, iPhone untested. */
export function openSoloNote(onDone) {
  const { el, close } = openSheet(`<div class="m-start">${[`<h3>${esc(t('soloTitle'))}</h3>`, `<p>${esc(t('soloBody'))}</p>`].map((h, i) => up(h, i + 1)).join('')}
    <div class="btns up" style="--d:320ms"><button class="btn primary" data-ok>${esc(t('soloOk'))}</button></div></div>`, { onClose: onDone });
  el.querySelector('[data-ok]').onclick = close;
}

export function openWelcome(onTour, onRestore) {
  const { el, close } = openSheet(`<div class="m-start">${KEVIN}${[`<h3>${esc(t('welcomeTitle'))}</h3>`, `<p>${esc(t('welcomeBody'))}</p>`].map((h, i) => up(h, i + 6)).join('')}
    <div class="btns up" style="--d:640ms"><button class="btn" data-skip>${esc(t('tourSkip'))}</button><button class="btn primary" data-tour>${esc(t('welcomeTour'))}</button></div>
    <button class="m-link" data-restore>${esc(t('welcomeRestore'))}</button></div>`);
  el.querySelector('[data-restore]').onclick = () => { close(); onRestore(); };
  el.querySelector('[data-skip]').onclick = close;
  el.querySelector('[data-tour]').onclick = () => { close(); onTour(); };
}

export function openWhatsNew(version) {
  const { el, close } = openSheet(`<div class="m-start"><h3>${esc(t('whatsNewTitle', version))}</h3>
    <ul>${t('whatsNewItems').split('|').map((x, i) => up(`<li>${esc(x)}</li>`, i + 1)).join('')}</ul><div class="btns"><button class="btn primary" data-ok>OK</button></div></div>`);
  el.querySelector('[data-ok]').onclick = close;
}
