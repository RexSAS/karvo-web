// Share Karvo, as Android 4.3: the first card in Settings, and Kevin asking once (domain/share.js).
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t } from './i18n.js';
import { kevinIdle } from '../../domain/dates.js';

/** The iPhone's share menu with a message about Karvo and its link, to edit before sending. */
export function shareKarvo(toast) {
  const text = t('shareMessage');
  (navigator.share ? navigator.share({ text }) : navigator.clipboard.writeText(text).then(() => toast(t('onCopied')))).catch(() => {});
}

export const shareCardHtml = () => `<div class="m-card"><div class="m-sharerow"><img src="${kevinIdle()}" alt="" width="84" height="81">
    <span><b>${esc(t('shareTitle'))}</b><small>${esc(t('shareBody'))}</small></span></div>
    <button class="btn gold" data-share-karvo>${esc(t('shareKarvo'))}</button></div>`;

/** [onDone] once, whatever the answer: "Not now" (also a tap outside) is for good, the card in Settings stays. */
export function openShareAsk(kind, toast, onDone) {
  const { el, close } = openSheet(`<div class="m-start"><img class="m-kevin" src="${kevinIdle()}" alt="" width="150" height="145">
    <h3>${esc(t(kind === 'ten' ? 'shareAskTen' : 'shareAskMany'))}</h3><p>${esc(t('shareAskBody'))}</p>
    <div class="btns"><button class="btn" data-no>${esc(t('shareAskNo'))}</button><button class="btn gold" data-yes>${esc(t('shareKarvo'))}</button></div></div>`, { onClose: onDone });
  el.querySelector('[data-no]').onclick = close;
  el.querySelector('[data-yes]').onclick = () => { shareKarvo(toast); close(); };
}
