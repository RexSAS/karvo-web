// Trainer view (Android RacersScreen, RacersStats, RacerScreen, TrainingScreen), read-only from the phone, laid out like the
// instructor view: sessions on the left, attendance and statistics on top, the picked racer's statistics below.
import { held, disciplineCounts, racerCounts, averageAttendance, monthlyCounts, monthlyDisciplines } from '../domain/racers.js';
import { today } from '../domain/dates.js';
import { esc } from './html.js';
import { openPlayer } from './video.js';

const LONG = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
const day = d => new Date(d + 'T12:00').toLocaleDateString('en', LONG);
// The donut's colours after gold, in order of the most trained; no discipline is grey (as Android).
const SLICES = ['#7FA8F0', '#C88AE0', '#5BC8C0', '#F08A6E', '#9CCB6A', '#E07AA8'], NONE = '#6E7391';
const sub = s => [s.place, s.discipline].filter(x => x?.trim()).join(' · ');
const empty = '<div class="empty">No confirmed sessions yet.</div>';

export function renderRacers({ list, attendance, months, stats, racer }, state, actions) {
  const r = state.snapshot.racers, sessions = [...r.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const now = today(), h = held(r), byRacer = racerCounts(r.squad, h);
  // The opened racer; none (or one who left the squad) shows everyone.
  const pick = r.squad.find(x => x.id === state.racerId);

  list.innerHTML = `<h2>Sessions</h2><div class="scroll r-list">${sessions.length ? sessions.map(s => `
    <button class="r-row${s.confirmed ? '' : ' planned'}" data-s="${Number(s.id)}"><span><b>${day(s.date)}</b>${sub(s) ? `<small>${esc(sub(s))}</small>` : ''}</span>
      ${!s.confirmed ? s.date > now ? '<em class="gold">Planned</em>' : '<em class="absent">To confirm</em>' : `<em>${s.present.length} present</em>`}</button>`).join('')
    : '<div class="empty">No trainings yet: add them on the phone.</div>'}</div>`;

  attendance.innerHTML = `<h2>Attendance</h2><div class="scroll">${h.length ? grid(monthlyCounts(h, state.snapshot.seasonStartMonth), byRacer, pick?.id) : empty}</div>`;

  const counts = disciplineCounts(h), color = colorsOf(counts);
  months.innerHTML = `<h2>Sessions per month</h2>${h.length ? bars(monthlyCounts(h, state.snapshot.seasonStartMonth), monthlyDisciplines(h), counts, color) : empty}`;

  // An opened racer: their videos take the Statistics place.
  if (pick) stats.innerHTML = videosPane(r, pick, !!state.source.videoChunk);
  else stats.innerHTML = `<h2>Statistics</h2><div class="scroll">
    <div class="r-keys">${key(h.length, 'sessions')}${key(r.squad.length, 'athletes')}${key(averageAttendance(h), 'avg attendance')}</div>
    ${h.length ? `<h4>Disciplines</h4>${donut(counts, color)}` : empty}</div>`;

  racer.innerHTML = pick ? racerPane(r, h, pick) : squadPane(h, byRacer);

  list.onclick = e => { const b = e.target.closest('[data-s]'); if (b) openSession(r, Number(b.dataset.s), actions); };
  attendance.onclick = e => { const b = e.target.closest('[data-r]'); if (b) actions.selectRacer(Number(b.dataset.r)); };
  stats.onclick = e => {
    const b = e.target.closest('[data-v]');
    const v = b && r.videos?.find(x => x.id === Number(b.dataset.v));
    if (v && state.source.videoChunk) openPlayer(`${pick.name} · ${day(r.sessions.find(t => t.id === v.trainingId)?.date ?? '')}`, (o, l) => state.source.videoChunk(v.id, o, l));
  };
  racer.onclick = e => {
    const b = e.target.closest('[data-s], [data-r]');
    if (b?.dataset.r) actions.selectRacer(b.dataset.r === 'all' ? null : Number(b.dataset.r));
    else if (b) openSession(r, Number(b.dataset.s), actions);
  };
  // Open on the newest sessions; fade only the edges with more to scroll (no cut squares).
  const cells = attendance.querySelector('.r-cells');
  if (cells) {
    cells.onscroll = () => {
      cells.classList.toggle('more-l', cells.scrollLeft > 1);
      cells.classList.toggle('more-r', cells.scrollLeft + cells.clientWidth < cells.scrollWidth - 1);
    };
    cells.scrollLeft = cells.scrollWidth;
    cells.onscroll();
  }
}

/** Everyone at a glance, most present first: attendance, sessions, top discipline and the last sessions as ✓ / ✕ dots. */
function squadPane(all, byRacer) {
  if (!byRacer.length) return '<h2>Athletes</h2><div class="empty">No athletes yet: add them on the phone.</div>';
  const last = all.slice(0, 10).reverse();
  return `<h2>Athletes · ${byRacer.length}</h2><div class="scroll r-cards">${byRacer.map(([x, n]) => {
    const top = disciplineCounts(all.filter(s => s.present.includes(x.id))).find(([d]) => d.trim())?.[0];
    return `<button class="r-card" data-r="${Number(x.id)}"><b>${esc(x.name)}</b>${x.birthYear ? `<small>Born ${Number(x.birthYear)}</small>` : '<small>&nbsp;</small>'}
      <span class="r-pct">${all.length ? Math.round(n * 100 / all.length) + '%' : '–'}</span>
      <small>${n}/${all.length} sessions${top ? ` · ${esc(top)}` : ''}</small>
      <span class="r-dots">${last.map(s => `<i class="${s.present.includes(x.id) ? 'in' : 'out'}"></i>`).join('')}</span></button>`;
  }).join('')}</div>`;
}

/** The opened racer's videos (Android RacerVideos): one row per discipline, newest first; they play streamed from the phone. */
function videosPane(r, racer, canStream) {
  const at = new Map(r.sessions.map(t => [t.id, t]));
  const mine = (r.videos ?? []).filter(v => v.racerId === racer.id && at.has(v.trainingId)).sort((a, b) => b.takenAt - a.takenAt);
  const rows = new Map();
  mine.forEach(v => { const d = at.get(v.trainingId).discipline.trim(); rows.set(d, [...rows.get(d) ?? [], v]); });
  const time = ms => new Date(ms).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
  return `<h2>Videos</h2><div class="scroll">${!mine.length ? '<div class="empty">No videos of this athlete yet: film them at a session on the phone.</div>'
    : `${canStream ? '' : '<div class="sub r-vnote">Videos play from the phone: link it and keep Karvo open there.</div>'}
      ${[...rows].map(([d, list]) => `<h4>${esc(d || 'No discipline')}</h4><div class="r-vrow">${list.map(v => `
        <button class="r-video" data-v="${Number(v.id)}" ${canStream ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
          <span>${day(at.get(v.trainingId).date).replace(/, \d{4}$/, '')}</span><small>${time(v.takenAt)}</small></button>`).join('')}</div>`).join('')}`}</div>`;
}

/** One racer opened (Android RacerScreen): their numbers, the disciplines they trained, every session with ✓ / ✕. */
function racerPane(r, all, racer) {
  const attended = all.filter(s => s.present.includes(racer.id));
  const info = [racer.birthYear && `Born ${racer.birthYear}`, racer.notes?.trim()].filter(Boolean).join(' · ');
  return `<div class="r-head"><button class="icon-btn small" data-r="all" aria-label="All athletes" title="All athletes"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
      <h3>${esc(racer.name)}</h3>${info ? `<span class="sub">${esc(info)}</span>` : ''}</div>
    <div class="r-athlete">
      <div class="r-keys">${key(attended.length, 'attended')}${key(all.length - attended.length, 'missed')}${key(all.length ? Math.round(attended.length * 100 / all.length) + '%' : '', 'attendance')}</div>
      <div>${attended.length ? `<h4>Disciplines</h4>${donut(disciplineCounts(attended))}` : empty}</div>
      <div class="r-sess"><h4>Sessions</h4><div class="scroll r-list">${all.map(s => `<button type="button" class="r-row" data-s="${Number(s.id)}"><span><b>${day(s.date)}</b>${sub(s) ? `<small>${esc(sub(s))}</small>` : ''}</span>${mark(s.present.includes(racer.id))}</button>`).join('') || empty}</div></div>
    </div>`;
}

// Each discipline's color, the most trained in gold, sessions without one grey: shared by the ring and the bars.
export const colorsOf = counts => { let next = 0; return new Map(counts.map(([d]) => [d, !d.trim() ? NONE : next++ === 0 ? 'var(--gold)' : SLICES[(next - 2) % SLICES.length]])); };
const label = d => d.trim() ? d : 'No discipline';
// The words the ring and the grid use: English here, the iPhone passes its own (ui/m/athletes.js).
const EN = { locale: 'en', label, disciplines: 'disciplines' };

/** Sessions per month, as tall as the busiest month, each bar split by discipline (in the ring's order, most trained at the bottom). */
function bars(months, perMonth, counts, color) {
  const top = Math.max(...months.map(([, n]) => n)) * 1.15; // room for the count over the busiest bar
  return `<div class="r-bars">${months.map(([ym, n]) => {
    const name = new Date(ym + '-15T12:00').toLocaleDateString('en', { month: 'short', year: 'numeric' }), per = perMonth.get(ym) ?? new Map();
    const parts = counts.filter(([d]) => per.has(d)).map(([d]) => `<i style="height:calc(${(100 * per.get(d) / top).toFixed(1)}% - 2px);background:${color.get(d)}"></i>`).join('');
    const tip = n ? `${name} · ${n} session${n === 1 ? '' : 's'}: ${counts.filter(([d]) => per.has(d)).map(([d]) => `${esc(label(d))} ${per.get(d)}`).join(', ')}` : `${name} · no sessions`;
    return `<div data-tip="${tip}"><div class="stack">${parts}<b>${n || ''}</b></div><span>${name.slice(0, 1)}</span></div>`;
  }).join('')}</div>`;
}

const key = (v, l) => `<div class="r-key"><b>${v}</b><span>${l}</span></div>`;

/** The disciplines as a ring, the most trained in gold, with the legend and counts beside it. */
export function donut(counts, color, w = EN) {
  const parts = counts.map(([d, n]) => [w.label(d), n, color.get(d)]);
  const total = parts.reduce((t, p) => t + p[1], 0), S = 132, r = 50, C = 2 * Math.PI * r;
  let off = 0;
  const arcs = parts.map(([k, n, c]) => {
    const len = C * n / total, a = `<circle class="hit" data-tip="${esc(k)}: ${n}" r="${r}" cx="${S / 2}" cy="${S / 2}" fill="none" stroke="${c}" stroke-width="16"
      stroke-dasharray="${parts.length > 1 ? Math.max(len - 2, .5) : len} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 ${S / 2} ${S / 2})"/>`;
    off += len; return a;
  }).join('');
  return `<div class="r-donut"><svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" role="img" aria-label="Disciplines">${arcs}
      <text class="c1" x="${S / 2}" y="${S / 2 + 4}" text-anchor="middle">${parts.length}</text><text class="c2" x="${S / 2}" y="${S / 2 + 20}" text-anchor="middle">${esc(w.disciplines)}</text></svg>
    <div class="leg">${parts.map(([k, n, c]) => `<div><i style="background:${c}"></i><span>${esc(k)}</span><b>${n}</b></div>`).join('')}</div></div>`;
}

/** Racers down, sessions across (oldest to newest): green there, red not; each racer's total on the right. */
// A month's ring: filled by the share of that month's sessions, the count inside; gold at all of them, empty at none.
const RING = 2 * Math.PI * 12;
const ring = (k, n) => `<svg viewBox="0 0 30 30"><circle r="12" cx="15" cy="15"/>${k ? `<circle class="${k >= n ? 'all' : 'on'}" r="12" cx="15" cy="15"
  stroke-dasharray="${(RING * k / n).toFixed(1)} ${RING.toFixed(1)}" transform="rotate(-90 15 15)"/><text x="15" y="19">${k}</text>` : ''}</svg>`;

// Racers down (most present first), months across (opening on the newest): each racer's ring for the month.
export function grid(months, byRacer, picked, w = EN) {
  const name = ym => new Date(ym + '-15T12:00').toLocaleDateString(w.locale, { month: 'short', year: 'numeric' });
  // The opened racer's line: one band behind the name, the cells and the total (8 px padding + 26 px months + 34 px a line).
  const at = byRacer.findIndex(([r]) => r.id === picked);
  return `<div class="r-grid">${at >= 0 ? `<div class="r-band" style="top:${34 + at * 34}px"></div>` : ''}<div class="r-names"><div></div>${byRacer.map(([r]) => `<button data-r="${Number(r.id)}"${r.id === picked ? ' class="on"' : ''}>${esc(r.name)}</button>`).join('')}</div>
    <div class="r-cells"><div>${months.map(([ym, n]) => `<span class="d" data-tip="${name(ym)} · ${n} session${n === 1 ? '' : 's'}">${name(ym).slice(0, 3).toUpperCase()}</span>`).join('')}</div>
      ${byRacer.map(([r]) => `<div data-r="${Number(r.id)}">${months.map(([ym, n, per]) => {
        const k = per.get(r.id) ?? 0;
        return `<i data-tip="${esc(r.name)} · ${name(ym)} · ${n ? `${k} of ${n}` : 'no sessions'}">${ring(k, n)}</i>`;
      }).join('')}</div>`).join('')}</div>
    <div class="r-tot"><div></div>${byRacer.map(([r, n]) => `<button data-r="${Number(r.id)}">${n}<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>`).join('')}</div></div>`;
}

const mark = on => `<span class="r-mark ${on ? 'in' : 'out'}" aria-label="${on ? 'present' : 'absent'}">${on ? '✓' : '✕'}</span>`;

function dialog(html) {
  const d = document.createElement('dialog');
  d.className = 'wide';
  d.innerHTML = `<form method="dialog">${html}<div class="btns"><button class="btn">Close</button></div></form>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

/** One session (Android TrainingScreen, read-only): where, what, and who was there. */
function openSession(r, id, actions) {
  const s = r.sessions.find(x => x.id === id);
  if (!s) return;
  const squad = [...r.squad].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  const d = dialog(`<h3>${day(s.date)}</h3>${sub(s) ? `<div class="sub">${esc(sub(s))}</div>` : ''}
    ${s.confirmed ? `<h4>Attendance · ${s.present.length}/${squad.length} present</h4>
      <div class="r-list">${squad.map(x => `<button type="button" class="r-row" data-r="${Number(x.id)}"><span><b>${esc(x.name)}</b></span>${mark(s.present.includes(x.id))}</button>`).join('')}</div>`
    : `<div class="empty">${s.date > today() ? 'Planned: attendance is taken on the day.' : 'To confirm: attendance is saved on the phone.'}</div>`}`);
  d.querySelector('.r-list')?.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { d.close(); actions.selectRacer(Number(b.dataset.r)); } });
}
