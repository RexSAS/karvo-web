// Settings tab: rates, season start, language, backup (the file, Restore, CSV), Linked PCs, privacy, version.
import { ratesListHtml, wireRates } from '../rates.js';
import { backupLine, reminder } from './app.js';
import { renderOnline, onlineWorks } from './online.js';
import { renderLinks } from './links.js';
import { shareCardHtml, shareKarvo } from './share.js';
import { PRIVACY_URL, usageOn } from './usage.js';
import { pickTextFile } from '../files.js';
import { esc } from '../html.js';
import { reportFormHtml, wireReport, showMyReports } from '../report.js';
import { openSheet } from './sheet.js';
import { t, tn, getLang, locale } from './i18n.js';
import { planImport } from '../../domain/importPlan.js';
import { parseLessonsCsv } from '../../domain/csv.js';
import { payOf } from '../../domain/rates.js';
import { parseRacersCsv, mergeRacers } from '../../domain/racersCsv.js';
import { emptyRacers } from '../../domain/racers.js';

export const APP_VERSION = 'web-21';

export function renderSettings(view, state, actions) {
  const { seasonStartMonth } = state.snapshot, r = reminder();
  const months = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 15).toLocaleString(locale(), { month: 'long' }));
  view.innerHTML = `
    ${shareCardHtml()}
    <div class="m-card" data-rates>${ratesListHtml(state.snapshot, t)}</div>
    <label class="m-card m-paidrow"><input type="checkbox" data-athletes ${state.snapshot.racers?.on ? 'checked' : ''}><span><b>${esc(t('athRacers'))}</b><small>${esc(t('athRacersHint'))}</small></span></label>
    <div class="m-card">
      <label class="m-field" for="ms-season">${esc(t('seasonStart'))}</label>
      <select class="m-input" id="ms-season">${months.map((m, i) => `<option value="${i + 1}" ${i + 1 === seasonStartMonth ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      <label class="m-field" for="ms-lang">${esc(t('language'))}</label>
      <select class="m-input" id="ms-lang"><option value="en" ${getLang() === 'en' ? 'selected' : ''}>English</option><option value="it" ${getLang() === 'it' ? 'selected' : ''}>Italiano</option></select>
      <label class="m-field" for="ms-theme">${esc(t('theme'))}</label>
      <select class="m-input" id="ms-theme">${[['glass', 'Alpine Glass'], ['night', 'Alpine Night'], ['classic', t('themeClassic')]].map(([v, name]) =>
        `<option value="${v}" ${(state.meta.look ?? 'glass') === v ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
    </div>
    <div class="m-card"><h2>${esc(t('backup'))}</h2>
      <div data-online-card></div>
      ${r.never && onlineWorks() ? '' : `<div>${esc(r.never ? t('lastBackupNever') : backupLine(r))}</div>`}
      <p class="m-note">${esc(t('backupHint'))}</p>
      <div class="row"><button class="btn primary" data-backup>${esc(t('backupNow'))}</button><button class="btn" data-restore>${esc(t('restore'))}</button></div>
      <div class="row"><button class="btn small" data-export>${esc(t('exportCsv'))}</button><button class="btn small" data-import>${esc(t('importCsv'))}</button></div>
      <div class="${state.flash?.err ? 'm-err' : 'm-ok'}" data-msg role="status">${esc(state.flash?.text ?? '')}</div>
    </div>
    <div class="m-card" data-links></div>
    <div class="m-card"><div class="row"><button class="btn" data-report>${esc(t('reportProblem'))}</button><button class="btn" data-my-reports>${esc(t('myReports'))}</button></div>
      <p class="m-note">${esc(t('reportProblemHint'))}</p></div>
    <button class="m-card m-newsrow" data-news-page><span><b>${esc(t('newsTitle'))}</b><small>${esc(t('newsHint'))}</small></span><i aria-hidden="true">›</i></button>
    <label class="m-card m-paidrow"><input type="checkbox" data-usage ${usageOn() ? 'checked' : ''}><span><b>${esc(t('usageSwitch'))}</b><small>${esc(t('usageHint'))}</small></span></label>
    <div class="m-card"><button class="btn" data-tour>${esc(t('tourAgain'))}</button>
      <div class="m-about"><a class="m-link" href="${PRIVACY_URL}" target="_blank" rel="noopener">${esc(t('privacy'))}</a>
      <span class="m-note">${esc(t('version', APP_VERSION))}</span></div></div>`;
  const $ = q => view.querySelector(q);
  wireRates($('[data-rates]'), { getSnapshot: () => state.snapshot, source: state.source, t, open: openSheet, onError: () => actions.flash(t('saveFailed'), true) });
  $('#ms-season').onchange = e => state.source.setSeasonStart(Number(e.target.value)).catch(() => actions.flash(t('saveFailed'), true));
  $('#ms-lang').onchange = e => actions.setLang(e.target.value);
  $('#ms-theme').onchange = e => actions.setTheme(e.target.value);
  $('[data-athletes]').onchange = e => actions.setAthletes(e.target.checked);
  $('[data-share-karvo]').onclick = () => shareKarvo(actions.toast);
  $('[data-usage]').onchange = e => actions.setUsage(e.target.checked);
  $('[data-backup]').onclick = async () => { if (await actions.backupNow()) actions.flash(t('backupDone')); };
  renderOnline($('[data-online-card]'));
  $('[data-restore]').onclick = () => actions.openRestore();
  $('[data-export]').onclick = () => actions.exportCsv();
  $('[data-import]').onclick = async () => {
    const text = await pickTextFile();
    if (text == null) return;
    // As on Android: say what the file adds before anything changes.
    let plan, ath = null;
    try {
      plan = planImport(state.snapshot.lessons, parseLessonsCsv(text, payOf(state.snapshot).idOfTitle));
      // The Athletes tables too (a file from Android, or this iPhone's own backup): only what's missing is added.
      const incoming = parseRacersCsv(text);
      if (incoming) ath = mergeRacers(state.snapshot.racers ?? emptyRacers(getLang()), incoming);
    } catch (e) { return actions.flash(e.line ? t('importInvalid', e.line) : e.message, true); }
    const { toAdd, skipped } = plan;
    if (ath && !toAdd.length && ath.added) {
      await state.source.keepCopy('import');
      return state.source.apply(s => ({ ...s, racers: { ...ath.racers, on: true } })).then(() => actions.flash(t('athImported', ath.added)), () => actions.flash(t('saveFailed'), true));
    }
    if (!toAdd.length) return actions.flash(skipped ? tn('importNothingNew', skipped) : t('importEmpty'), !skipped);
    const sh = openSheet(`<div><h3>${esc(t('importPreviewTitle'))}</h3><p>${esc(tn('importPreviewAdd', toAdd.length))}</p>
      ${skipped ? `<p class="m-note">${esc(tn('importPreviewSkipped', skipped))}</p>` : ''}
      <div class="btns"><button class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('importButton'))}</button></div></div>`);
    sh.el.querySelector('[data-cancel]').onclick = sh.close;
    sh.el.querySelector('[data-ok]').onclick = async () => {
      sh.close();
      await state.source.keepCopy('import');
      try {
        const { added, skipped: sk } = await state.source.importCsv(text);
        if (ath?.added) await state.source.apply(s => ({ ...s, racers: { ...mergeRacers(s.racers ?? emptyRacers(getLang()), parseRacersCsv(text)).racers, on: true } }));
        actions.flash(t('imported', added, sk) + (ath?.added ? ' · ' + t('athImported', ath.added) : ''));
      }
      catch (e) { actions.flash(e.message, true); }
    };
  };
  $('[data-news-page]').onclick = () => actions.openPage({ kind: 'news' });
  $('[data-tour]').onclick = () => actions.tour();
  $('[data-report]').onclick = () => { const s = openSheet(reportFormHtml(t)); wireReport(s.el, t, `${APP_VERSION} iPhone`, s.close); };
  $('[data-my-reports]').onclick = () => { const s = openSheet('<form novalidate></form>'); showMyReports(s.el, t, s.close); };
  renderLinks($('[data-links]'), state, actions);
}
