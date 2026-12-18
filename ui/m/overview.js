// Overview tab as on Android: the scope's hours on a gold horizon (badge, earnings behind the eye, vs last season, what's
// still to be paid), three tiles, the last 6 months as a ridge, the top students' podium, busiest days, seasons and months;
// and the month page.
import { payOf } from '../../domain/rates.js';
import { formatHours, monthOf, today, addMonths, weekdayIndex } from '../../domain/dates.js';
import { paidStatus, monthPaidOn, unpaidTotals } from '../../domain/paid.js';
import { seasonOf, seasonLabel, seasonMonths } from '../../domain/seasons.js';
import { lastSeasonToDate, studentKey } from '../../domain/stats.js';
import { badgeProgress } from '../../domain/badges.js';
import { badgeSvg } from '../badge.js';
import { seasonMinutes } from './pages.js';
import { moneyHtml, paintMoney } from '../money.js';
import { esc } from '../html.js';
import { openSheet } from './sheet.js';
import { t, tn, locale } from './i18n.js';
import { openLessonSummary } from './lessons.js';

const sum = ls => ls.reduce((s, l) => s + l.durationMinutes, 0);
const monthName = m => new Date(m + '-15').toLocaleString(locale(), { month: 'long', year: 'numeric' });

/** The season pill in the header (Overview and Lessons share it, as on Android): this season, every past season
 *  with lessons, then Lifetime. Values: the season's shift from this one, or 'life'. */
export function seasonOptionsHtml(state) {
  const { lessons, seasonStartMonth } = state.snapshot, now = seasonOf(today(), seasonStartMonth);
  const shifts = [...new Set(lessons.map(l => seasonOf(l.date, seasonStartMonth).startYear - now.startYear)).add(0).add(state.seasonShift)]
    .filter(d => d <= 0).sort((a, b) => b - a);
  return shifts.map(d => `<option value="${d}" ${!state.lifetime && d === state.seasonShift ? 'selected' : ''}>${esc(seasonLabel({ ...now, startYear: now.startYear + d }))}</option>`).join('')
    + `<option value="life" ${state.lifetime ? 'selected' : ''}>${esc(t('lifetime'))}</option>`;
}

/** Lessons in the scope the pill shows (a season, or every lesson on Lifetime). */
export function lessonsInScope(state) {
  const { lessons, seasonStartMonth } = state.snapshot, y = seasonOf(today(), seasonStartMonth).startYear + state.seasonShift;
  return state.lifetime ? lessons : lessons.filter(l => seasonOf(l.date, seasonStartMonth).startYear === y);
}

const shortMonth = m => new Date(m + '-15').toLocaleString(locale(), { month: 'short' });
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18 18 0 0 1 5.1-5.9M9.9 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20"/></svg>';
const MEDAL = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 2h4l1 3 1-3h4l-3.5 7.2A6 6 0 1 1 9.5 9.2zM12 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>';
export const eyeButton = show => `<button class="m-icon m-eye" data-eye aria-label="${esc(t(show ? 'hideMoney' : 'showMoney'))}">${show ? EYE_OFF : EYE}</button>`;

/** The months as a mountain ridge: one summit per month, as high as its hours; the newest month in gold. */
function ridge(bars) {
  const W = 300, H = 110, n = bars.length, mx = Math.max(1, ...bars.map(b => b.minutes)), x = i => W * (i + .5) / n, y = v => H - 8 - (H - 24) * v / mx;
  let d = `M0,${H}`;
  bars.forEach((b, i) => { d += ` L${x(i) - W / n / 2},${H - 6} L${x(i)},${y(b.minutes)} L${x(i) + W / n / 2},${H - 6}`; });
  d += ` L${W},${H} Z`;
  const last = bars.length - 1;
  return `<div class="m-ridge"><div class="lbl">${bars.map(b => `<span>${b.minutes ? formatHours(b.minutes) : ''}</span>`).join('')}</div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8CCBFF" stop-opacity=".55"/><stop offset="1" stop-color="#8CCBFF" stop-opacity=".05"/></linearGradient></defs>
      <path d="${d}" fill="url(#rg)" stroke="var(--primary)" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      ${bars[last].minutes ? `<circle cx="${x(last)}" cy="${y(bars[last].minutes)}" r="4" fill="var(--gold)"/>` : ''}</svg>
    <div class="lbl">${bars.map(b => `<span>${esc(shortMonth(b.month))}</span>`).join('')}</div></div>`;
}

/** Top 3 on a podium (2nd, 1st, 3rd), then 4th and 5th as rows; tap one to open them. */
function podium(top, pay) {
  const place = r => { const st = top[r - 1]; return `<button class="m-place p${r}" data-student="${esc(studentKey(st.name))}">
    <i class="medal">${MEDAL}</i><b>${esc(st.name)}</b><span>${formatHours(st.minutes)}</span>${pay.isSet ? moneyHtml(st.cents, 'gold') : ''}<i class="block">${r}</i></button>`; };
  return `<div class="m-podium">${[2, 1, 3].filter(r => r <= top.length).map(place).join('')}</div>
    ${top.slice(3).map((st, i) => `<button class="m-runner" data-student="${esc(studentKey(st.name))}"><span class="r">${i + 4}</span><b>${esc(st.name)}</b><span>${formatHours(st.minutes)}</span>${pay.isSet ? moneyHtml(st.cents, 'gold') : ''}</button>`).join('')}`;
}

/** Android computeStats on the lessons in scope; the 6 months end at today's month, or a past season's last month. */
function stats(ls, pay, lastMonth) {
  const by = new Map();
  ls.forEach(l => { const k = studentKey(l.student); const g = by.get(k) ?? { items: [], latest: l }; g.items.push(l); if (l.date > g.latest.date || (l.date === g.latest.date && l.id > g.latest.id)) g.latest = l; by.set(k, g); });
  const six = Array.from({ length: 6 }, (_, i) => addMonths(lastMonth, i - 5));
  const weekdays = Array(7).fill(0); ls.forEach(l => weekdays[weekdayIndex(l.date)]++);
  const total = sum(ls);
  return {
    lessonsThisMonth: ls.filter(l => monthOf(l.date) === monthOf(today())).length,
    average: Math.floor((total * 2 + ls.length) / (2 * ls.length)), students: by.size,
    six: six.map(month => ({ month, minutes: sum(ls.filter(l => monthOf(l.date) === month)) })),
    sixCents: pay.earnings(ls.filter(l => six.includes(monthOf(l.date)))),
    top: [...by.values()].map(g => ({ name: g.latest.student.trim(), minutes: sum(g.items), cents: pay.earnings(g.items) }))
      .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name)).slice(0, 5),
    weekdays,
  };
}

let seasonsOpen = false; // the Seasons list starts folded each time the app opens, as on Android

export function renderOverview(view, state, actions) {
  const { lessons, seasonStartMonth } = state.snapshot, pay = payOf(state.snapshot), { seasonShift, lifetime } = state;
  const now = seasonOf(today(), seasonStartMonth), season = { ...now, startYear: now.startYear + seasonShift };
  const inScope = lessonsInScope(state), total = sum(inScope);
  const unpaid = unpaidTotals(lessons, today(), pay);
  // The badge of the season shown (Lifetime: this season's), right of the hours.
  const badge = badgeProgress(seasonMinutes(lessons, lifetime ? today() : seasonMonths(season)[0] + '-01', seasonStartMonth)).earned;
  const prev = seasonShift ? null : lastSeasonToDate(lessons, today(), seasonStartMonth);
  const thisSeason = lessons.filter(l => seasonOf(l.date, seasonStartMonth).startYear === now.startYear);
  const lastMonth = seasonShift ? inScope.map(l => monthOf(l.date)).sort().pop() ?? monthOf(today()) : monthOf(today());
  const st = inScope.length ? stats(inScope, pay, lastMonth) : null;
  const months = [...new Set(inScope.map(l => monthOf(l.date)))].sort().reverse();
  const bySeason = lifetime ? [...new Set(lessons.map(l => seasonOf(l.date, seasonStartMonth).startYear))].sort((a, b) => b - a)
    .map(y => { const ls = lessons.filter(l => seasonOf(l.date, seasonStartMonth).startYear === y); return { y, minutes: sum(ls), n: ls.length, cents: pay.earnings(ls) }; }) : [];
  const label = lifetime ? t('totalHours') : t('season', seasonLabel(season));
  view.innerHTML = `
    <div class="m-card m-total">
      <div class="top"><div><div class="l">${esc(label.toUpperCase())}</div><div class="v">${formatHours(total).replace(/ (h|min)/g, '<small> $1</small>')}</div></div>
        <button class="m-badge-slot" data-badges aria-label="${esc(t('badges'))}: ${esc(badge ? t('badge_' + badge.id) : t('badgeNone'))}">${badgeSvg(badge, 64)}<span>${esc(badge ? t('badge_' + badge.id) : '')}</span></button></div>
      <div class="horizon"></div>
      <div class="earn">${pay.isSet ? moneyHtml(pay.earnings(inScope), 'gold') : `<button class="gold" data-set-rate>${esc(t('setRate'))}</button>`}${pay.isSet ? eyeButton(state.showMoney) : ''}</div>
      ${lifetime ? `<p>${esc(t('thisSeasonLine', seasonLabel(now)))} · ${formatHours(sum(thisSeason))}${pay.isSet ? ` · ${moneyHtml(pay.earnings(thisSeason), 'gold')}` : ''}</p>` : ''}
      ${prev != null ? `<p class="m-vs">${esc(t('seasonVsLast', `${sum(thisSeason) < prev ? '−' : '+'}${formatHours(Math.abs(sum(thisSeason) - prev))}`, seasonLabel({ ...now, startYear: now.startYear - 1 })))}</p>` : ''}
      ${unpaid.minutes ? `<p class="owed">${esc(tn('toBePaid', unpaid.months, formatHours(unpaid.minutes)))}${pay.isSet ? ` · ${moneyHtml(unpaid.earningsCents)}` : ''}</p>` : ''}
    </div>
    ${st ? `<div class="m-tiles">
      <div><b>${lifetime || seasonShift ? inScope.length : st.lessonsThisMonth}</b><span>${esc(t(lifetime || seasonShift ? 'lessons' : 'lessonsThisMonth'))}</span></div>
      <div><b>${formatHours(st.average)}</b><span>${esc(t('avgLesson'))}</span></div>
      <div><b>${st.students}</b><span>${esc(t('students'))}</span></div></div>
    <div class="m-card"><h2>${esc(t('lastSixMonths'))}</h2>${ridge(st.six)}
      ${pay.isSet ? `<div class="m-line"><span>${esc(t('sixMonthEarnings'))}</span>${moneyHtml(st.sixCents, 'gold')}</div>` : ''}</div>
    <div class="m-card"><h2>${esc(t('topStudents'))}</h2><div class="m-donut">${podium(st.top, pay)}</div></div>
    <div class="m-card"><h2>${esc(t('busiestWeekdays'))}</h2><div class="m-days">${st.weekdays.map((n, i) => `<div><span>${n || ''}</span><i style="height:${Math.round(n / Math.max(1, ...st.weekdays) * 100)}%"></i><small>${esc(new Date(2026, 0, 5 + i).toLocaleDateString(locale(), { weekday: 'narrow' }))}</small></div>`).join('')}</div></div>`
    : `<div class="m-empty">${esc(t('noLessonsSeason'))}</div>`}
    ${lifetime && bySeason.length ? `<div class="m-card m-seasons"><button class="m-fold" data-fold aria-expanded="${seasonsOpen}"><span>${esc(t('seasonsHeader', bySeason.length))}</span><i>${seasonsOpen ? '▴' : '▾'}</i></button>
      ${seasonsOpen ? bySeason.map((x, i) => { const older = bySeason[i + 1];
        return `<div class="m-mrow"><span class="name">${esc(seasonLabel({ startYear: x.y, startMonth: seasonStartMonth }))}</span><span class="h">${formatHours(x.minutes)}</span>
          <span class="sub">${esc(tn('lessonCount', x.n))}${older ? ` · ${x.minutes < older.minutes ? '−' : '+'}${formatHours(Math.abs(x.minutes - older.minutes))}` : ''}</span><span class="sub e">${pay.isSet ? moneyHtml(x.cents, 'gold') : ''}</span></div>`; }).join('') : ''}</div>` : ''}
    ${months.length ? `<h2 class="m-h">${esc(t('months'))}</h2><div class="m-card m-trail">${months.map(m => {
      const ls = inScope.filter(l => monthOf(l.date) === m), ps = paidStatus(ls);
      // Alpine Glass: the months as a trail, blue where paid, gold where something is still owed.
      return `<button class="m-mrow" data-month="${m}" style="--trail:${ps === 'PAID' ? 'var(--primary)' : 'var(--gold)'}"><span class="name">${esc(monthName(m))} ${ps === 'PAID' ? `<em class="paid">${esc(t('paid'))}</em>` : ps === 'PARTLY_PAID' ? `<em class="partly">${esc(t('partlyPaid'))}</em>` : ''}</span>
        <span class="h">${formatHours(sum(ls))}</span><span class="sub">${esc(tn('lessonCount', ls.length))}</span><span class="sub e">${pay.isSet ? moneyHtml(pay.earnings(ls), 'gold') : ''}</span></button>`;
    }).join('')}</div>` : ''}`;
  view.querySelector('[data-eye]')?.addEventListener('click', actions.toggleMoney);
  view.querySelector('[data-set-rate]')?.addEventListener('click', () => actions.setTab('settings'));
  view.querySelector('[data-badges]').onclick = () => actions.openPage({ kind: 'badges' });
  view.querySelector('[data-fold]')?.addEventListener('click', () => { seasonsOpen = !seasonsOpen; actions.render(); });
  view.querySelectorAll('[data-student]').forEach(b => b.onclick = () => actions.openPage({ kind: 'student', key: b.dataset.student }));
  view.querySelectorAll('[data-month]').forEach(b => b.onclick = () => actions.openPage({ kind: 'month', month: b.dataset.month }));
  paintMoney(state.showMoney, view);
}

/** One month (from Overview): its hours and earnings, the "Paid by the school" tick, and its lessons. */
export function renderMonth(view, state, actions) {
  const month = state.page.month, pay = payOf(state.snapshot);
  const ls = state.snapshot.lessons.filter(l => monthOf(l.date) === month).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const ps = paidStatus(ls), partly = ps === 'PARTLY_PAID';
  view.innerHTML = `<div class="m-card m-total">
      <div class="l">${esc(t('totalHours').toUpperCase())}</div><div class="v">${formatHours(sum(ls)).replace(/ (h|min)/g, '<small> $1</small>')}</div>
      ${pay.isSet ? `<div class="l" style="margin-top:12px">${esc(t('earnings').toUpperCase())}</div><div class="earn">${moneyHtml(pay.earnings(ls), 'gold')}${eyeButton(state.showMoney)}</div>` : ''}</div>
    ${ls.length ? `<label class="m-card m-paidrow"><input type="checkbox" data-paid-tick ${ps === 'PAID' ? 'checked' : ''}><span><b>${esc(t('paidBySchool'))}</b>
      ${ps === 'PAID' ? `<small>${esc(t('paidOn', new Date(monthPaidOn(ls) + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })))}</small>` : partly ? `<small class="partly">${esc(t('partlyPaid'))}</small>` : ''}</span></label>` : ''}
    ${ls.map(l => `<button class="m-row" data-id="${l.id}"><span class="who">${esc(l.student)}</span><span class="dur">${formatHours(l.durationMinutes)}</span>
      <span class="when">${esc(new Date(l.date + 'T12:00').toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}${partly && !l.paidOn ? ` <em class="partly">${esc(t('notPaid'))}</em>` : ''}</span>
      ${l.notes ? `<span class="note">${esc(l.notes)}</span>` : ''}</button>`).join('') || `<div class="m-empty">${esc(t('noLessonsSeason'))}</div>`}`;
  view.querySelector('[data-eye]')?.addEventListener('click', actions.toggleMoney);
  const failed = () => alert(t('saveFailed'));
  const tick = view.querySelector('[data-paid-tick]');
  if (tick) tick.onchange = () => {
    tick.checked = ps === 'PAID'; // the change itself redraws the page
    if (ps === 'PAID') { if (confirm(t('markUnpaidConfirm', monthName(month)))) state.source.markUnpaid(month).catch(failed); }
    else askPaidDate(month, d => state.source.markPaid(month, d).catch(failed));
  };
  view.querySelectorAll('[data-id]').forEach(b => b.onclick = () => openLessonSummary(state.snapshot.lessons.find(l => l.id === Number(b.dataset.id)), state, actions));
  paintMoney(state.showMoney, view);
}

function askPaidDate(month, onOk) {
  const s = openSheet(`<form><h3>${esc(t('markPaid'))} · ${esc(monthName(month))}</h3>
    <label for="mp-date">${esc(t('paidDate'))}</label><input type="date" id="mp-date" value="${today()}">
    <div class="btns"><button type="button" class="btn" data-cancel>${esc(t('cancel'))}</button><button class="btn gold">${esc(t('markPaid'))}</button></div></form>`);
  s.el.querySelector('[data-cancel]').onclick = s.close;
  s.el.querySelector('form').onsubmit = e => { e.preventDefault(); const v = s.el.querySelector('#mp-date').value; if (v) { onOk(v); s.close(); } };
}
