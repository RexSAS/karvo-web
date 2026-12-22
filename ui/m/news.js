// News from Karvo on the iPhone, as Android 4.0.2: announcements.json is looked for every time Karvo is opened (also
// coming back to it), kept for offline, and shown as a card on Lessons with Kevin (✕ closes it for good) or, marked big,
// as a page once at start. No notifications: a Home Screen web app can't post them without a server.
import { parseAnnouncements } from '../../domain/announcements.js';
import { kevinIdle, today } from '../../domain/dates.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t, getLang } from './i18n.js';

/** The Android version whose announcements the iPhone matches (for "below"). */
export const NEWS_VERSION = '4.2';

const KEVIN = { idle: kevinIdle(), xmas: 'img/kevin-xmas.svg', sleepy: 'img/kevin-sleepy.svg', athletes: 'img/kevin-athletes.svg' };

/** An announcement's Kevin: a drawing made after this version comes from the site (sw.js keeps it for offline); the usual one stands in. */
const kevinHtml = (a, cls, size) => (KEVIN[a.kevin] ? `<img class="${cls}" src="${a.drawing ? `kevin/${a.drawing}.svg` : KEVIN[a.kevin]}" ${a.drawing ? `onerror="this.onerror=null;this.src='${KEVIN.idle}'"` : ''} alt="" ${size}>` : '');

/** Today's announcements not closed yet, from the kept file. */
export const shownNews = meta => parseAnnouncements(meta.newsFile ?? '[]', getLang(), NEWS_VERSION, today()).filter(a => !(meta.newsClosed ?? []).includes(a.id));

/** The cards on Lessons (not the big ones). */
export function newsCardsHtml(meta) {
  return shownNews(meta).filter(a => !a.big).map(a => `<div class="m-card m-news">${kevinHtml(a, 'kevin', 'width="72" height="70"')}
    <div class="txt">${a.title ? `<h3>${esc(a.title)}</h3>` : ''}<p>${esc(a.text).replace(/\n/g, '<br>')}</p>
      ${a.button ? `<a class="go" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.button)}</a>` : ''}</div>
    <button class="m-icon x" data-news-close="${esc(a.id)}" aria-label="${esc(t('close'))}">✕</button></div>`).join('');
}

/** Downloads the file (network first: the service worker lets it through) and keeps it; offline keeps the last one. */
export async function fetchNews() {
  try {
    const r = await fetch('announcements.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const text = await r.text();
    JSON.parse(text); // a broken file keeps the last good one
    return text;
  } catch { return null; }
}

/** The first big announcement not seen yet, as a page like What's new; closing it (or its button) is for good. */
export function openBigNews(meta, onClose) {
  const a = shownNews(meta).find(x => x.big);
  if (!a || document.querySelector('.m-sheet')) return;
  const { el, close } = openSheet(`<div class="m-start m-bignews">${kevinHtml(a, 'kevin up', 'width="150" height="145"')}
    ${a.title ? `<h3 class="up">${esc(a.title)}</h3>` : ''}<p class="up">${esc(a.text).replace(/\n/g, '<br>')}</p>
    <div class="btns">${a.button ? `<a class="btn primary" href="${esc(a.url)}" target="_blank" rel="noopener" data-done>${esc(a.button)}</a>` : ''}<button class="btn ${a.button ? '' : 'primary'}" data-done>OK</button></div></div>`, { onClose: () => onClose(a.id) });
  el.querySelectorAll('[data-done]').forEach(b => b.addEventListener('click', close));
}
