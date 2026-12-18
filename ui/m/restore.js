// Restore: pick a copy kept on this iPhone, one online or a backup file, see what's in it, and everything goes back to it. What's
// here now is kept as a copy first, so a restore can be undone from the same list.
import { readBackup, contents, hasData } from '../../domain/backup.js';
import { pickTextFile } from '../files.js';
import { onlineAvailable, onlineCopies, openFromOnline } from './online.js';
import { openSheet } from './sheet.js';
import { esc } from '../html.js';
import { t, tn, locale } from './i18n.js';

const when = iso => new Date(iso).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const REASONS = { day: 'copyDay', import: 'copyImport', restore: 'copyRestore', update: 'copyUpdate' };

/** "142 lessons · 12 athletes · 3 races" */
function holds(backup) {
  const c = contents(backup);
  return ['lessons', 'events', 'athletes', 'sessions', 'races'].filter(k => c[k] || k === 'lessons').map(k => tn(`bk_${k}_`, c[k])).join(' · ');
}

const row = (backup, label, key) => `<button class="m-mrow m-copy" data-copy="${key}"><span class="name">${esc(when(backup.createdAt))}</span><span class="sub">${esc(label)}</span><span class="sub wide">${esc(holds(backup))}</span></button>`;

/** [found]: copies from another iPhone's online backup, and what to do once one of them is back. */
export async function openRestore(state, actions, found = null, done = () => {}) {
  const items = found ? found.map(backup => ({ backup, label: t('copyOnline') }))
    : (await state.source.copies().catch(() => [])).map(c => ({ backup: c.backup, label: t(REASONS[c.reason] ?? 'copyDay') }));
  const s = openSheet(`<div><h3>${esc(t('restoreTitle'))}</h3><div data-list></div>
    <p class="m-err" data-msg role="status"></p>
    ${onlineAvailable && !found ? `<button class="btn m-wide" data-online>${esc(t('restoreOnline'))}</button>` : ''}
    <div class="btns"><button class="btn" data-close>${esc(t('close'))}</button>${found ? '' : `<button class="btn primary" data-file>${esc(t('restoreFile'))}</button>`}</div></div>`);
  const say = k => { s.el.querySelector('[data-msg]').textContent = t(k); };
  const open = input => {
    let backup;
    try { backup = readBackup(input); } catch (e) { return say({ newer: 'restoreNewer', csv: 'restoreCsv' }[e.reason] ?? 'restoreDamaged'); }
    s.close(); confirmRestore(backup, state, actions, done);
  };
  const draw = () => {
    s.el.querySelector('[data-list]').innerHTML = items.map((x, i) => row(x.backup, x.label, i)).join('') || `<p class="m-note">${esc(t('restoreNoCopies'))}</p>`;
    s.el.querySelectorAll('[data-copy]').forEach(b => { b.onclick = () => open(items[Number(b.dataset.copy)].backup); });
  };
  draw();
  s.el.querySelector('[data-close]').onclick = s.close;
  s.el.querySelector('[data-online]')?.addEventListener('click', () => { s.close(); openFromOnline((copies, after) => openRestore(state, actions, copies, after)); });
  s.el.querySelector('[data-file]')?.addEventListener('click', async () => { const text = await pickTextFile('.json,application/json'); if (text != null) open(text); });
  // This iPhone's own online copies join the list when they arrive.
  if (!found) onlineCopies().then(list => { if (list.length) { items.push(...list.map(backup => ({ backup, label: t('copyOnline') }))); draw(); } }, () => say('onCopiesFailed'));
}

function confirmRestore(backup, state, actions, done) {
  const replaces = hasData(state.snapshot);
  const s = openSheet(`<div><h3>${esc(t('restoreConfirm'))}</h3><p><b>${esc(when(backup.createdAt))}</b><br>${esc(holds(backup))}</p>
    ${replaces ? `<p class="m-note">${esc(t('restoreReplaces', holds({ data: state.snapshot })))}</p>` : ''}
    <div class="btns"><button class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('restoreDo'))}</button></div></div>`);
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('[data-ok]').onclick = async e => {
    e.target.disabled = true;
    // Without the copy there's no way back: ask before going on.
    if (replaces && !await state.source.keepCopy('restore') && !confirm(t('restoreNoUndo'))) return s.close();
    s.close();
    if (await actions.restore(backup)) done();
  };
}
