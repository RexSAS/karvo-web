// Something to read before changing it, as Android 4.0's detail views: a big title and date, figure tiles, facts and
// notes; the pencil makes it editable (lessons now, sessions and races later).
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t } from './i18n.js';

export const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>';

/** tiles: [value, label, css colour?]; facts: [label, value]; html: anything more, under the facts. */
export function openSummary({ title, subtitle, badge = '', tiles = [], facts = [], notes = '', html = '', onEdit = null }) {
  const s = openSheet(`<div class="m-summary">
    <div class="head"><div><h3>${esc(title)}${badge ? ` <em>${esc(badge)}</em>` : ''}</h3><p>${esc(subtitle)}</p></div>
      ${onEdit ? `<button class="m-icon" data-edit aria-label="${esc(t('edit'))}">${PENCIL}</button>` : ''}</div>
    ${tiles.length ? `<div class="tiles">${tiles.map(([v, l, c]) => `<div><b${c ? ` style="color:${c}"` : ''}>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>` : ''}
    ${facts.map(([l, v]) => `<div class="fact"><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}
    ${html}
    ${notes ? `<h4>${esc(t('notes'))}</h4><p class="notes">${esc(notes)}</p>` : ''}
    <div class="btns"><button class="btn" data-close>${esc(t('close'))}</button></div></div>`);
  s.el.querySelector('[data-close]').onclick = s.close;
  s.el.querySelector('[data-edit]')?.addEventListener('click', () => { s.close(); onEdit(); });
  return s;
}
