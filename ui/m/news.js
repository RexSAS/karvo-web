// News from Karvo on the iPhone, as Android 4.0.2: announcements.json is looked for every time Karvo is opened (also
// coming back to it), kept for offline, and shown as a card on Lessons with Kevin (✕ closes it for good) or, marked big,
// as a page once at start. No notifications: a Home Screen web app can't post them without a server.
import { parseAnnouncements } from '../../domain/announcements.js';
import { kevinIdle, today } from '../../domain/dates.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t, getLang } from './i18n.js';

/** The Android version whose announcements the iPhone matches (for "below"). */
export const NEWS_VERSION = '4.3';

const KEVIN = { idle: kevinIdle(), xmas: 'img/kevin-xmas.svg', sleepy: 'img/kevin-sleepy.svg', athletes: 'img/kevin-athletes.svg' };

/** An announcement's Kevin: a drawing made after this version comes from the site (sw.js keeps it for offline); the usual one stands in. */
const kevinHtml = (a, cls, size) => (KEVIN[a.kevin] ? `<img class="${cls}" src="${a.drawing ? `kevin/${a.drawing}.svg` : KEVIN[a.kevin]}" ${a.drawing ? `onerror="this.onerror=null;this.src='${KEVIN.idle}'"` : ''} alt="" ${size}>` : '');

/** Today's announcements from the kept file, also the closed ones: the News from Karvo page. */
const allNews = meta => parseAnnouncements(meta.newsFile ?? '[]', getLang(), NEWS_VERSION, today());
/** Those not closed yet. */
export const shownNews = meta => allNews(meta).filter(a => !(meta.newsClosed ?? []).includes(a.id));

/** Its button: a place in Karvo (data-open, see actions.openPlace) or a link. */
const buttonHtml = (a, cls) => (!a.button ? '' : a.open ? `<button class="${cls}" data-open="${a.open}">${esc(a.button)}</button>`
  : `<a class="${cls}" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.button)}</a>`);

/** The card on Lessons (not the big ones): one at a time, closing it brings the next. */
export function newsCardsHtml(meta) {
  const cards = shownNews(meta).filter(a => !a.big);
  return cards.slice(0, 1).map(a => `<div class="m-card m-news">${kevinHtml(a, 'kevin', 'width="72" height="70"')}
    <div class="txt">${a.title ? `<h3>${esc(a.title)}</h3>` : ''}<p>${esc(a.text).replace(/\n/g, '<br>')}</p>
      ${buttonHtml(a, 'go')}${cards.length > 1 ? `<small>${esc(t('newsCount', 1, cards.length))}</small>` : ''}</div>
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

/** The first big announcement not seen yet opens by itself, once. */
export function openBigNews(meta, onClose, onOpenPlace) {
  const a = shownNews(meta).find(x => x.big);
  if (a && !document.querySelector('.m-sheet, .m-new')) openNews(a, onClose, onOpenPlace);
}

/** News from Karvo (from Settings): every current announcement, to read again. */
export function renderNews(view, { meta }, actions) {
  const news = allNews(meta);
  view.innerHTML = news.map(a => `<button class="m-card m-newsrow" data-read="${esc(a.id)}">${kevinHtml(a, 'kevin', 'width="48" height="46"')}
    <span>${a.title ? `<b>${esc(a.title)}</b><small>${esc(a.text)}</small>` : `<b>${esc(a.text)}</b>`}</span><i aria-hidden="true">›</i></button>`).join('')
    || `<div class="m-empty">${esc(t('newsEmpty'))}</div>`;
  view.onclick = e => {
    const a = news.find(x => x.id === e.target.closest('[data-read]')?.dataset.read);
    if (a) openNews(a, actions.closeNews, actions.openPlace);
  };
}

/** An announcement as a page like What's new, or several to swipe through with the button on the last one; closing it (or
 * its button) takes it off Lessons for good. */
function openNews(a, onClose, onOpenPlace) {
  const n = a.pages.length;
  // All the pages lie side by side, so the sheet is as tall as the longest one and never jumps.
  const { el, close } = openSheet(`<div class="m-start m-bignews"><div class="pages">${a.pages.map(p => `<section>${kevinHtml(p, 'kevin up', 'width="150" height="145"')}
      ${p.title ? `<h3 class="up">${esc(p.title)}</h3>` : ''}<p class="up">${esc(p.text).replace(/\n/g, '<br>')}</p></section>`).join('')}</div>
    ${n > 1 ? `<div class="n-dots" role="img">${'<i></i>'.repeat(n)}</div>` : ''}<div class="btns"></div></div>`, { onClose: () => onClose(a.id) });
  const pages = el.querySelector('.pages'), dots = el.querySelector('.n-dots'), btns = el.querySelector('.btns');
  let at = -1;
  const show = i => {
    if (i === at) return;
    at = i;
    [...pages.children].forEach((p, j) => p.setAttribute('aria-hidden', j !== i));
    dots?.setAttribute('aria-label', `${i + 1}/${n}`);
    [...(dots?.children ?? [])].forEach((d, j) => d.classList.toggle('on', j === i));
    btns.innerHTML = i < n - 1 ? `<button class="btn" data-done>${esc(t('tourSkip'))}</button><button class="btn primary" data-next>${esc(t('tourNext'))}</button>`
      : a.button ? `<button class="btn" data-done>${esc(t('close'))}</button>${buttonHtml(a, 'btn gold')}` : '<button class="btn primary" data-done>OK</button>';
  };
  show(0);
  pages.onscroll = () => show(Math.max(0, Math.min(n - 1, Math.round(pages.scrollLeft / pages.clientWidth))));
  btns.onclick = e => {
    if (e.target.closest('[data-next]')) return pages.scrollTo({ left: (at + 1) * pages.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const place = e.target.closest('[data-open]')?.dataset.open;
    if (!e.target.closest('button, a')) return;
    close();
    if (place) onOpenPlace(place);
  };
}
