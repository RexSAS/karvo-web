// Karvo link relay (spec "Relay"): one Durable Object per room forwards opaque, end-to-end encrypted frames
// between one `pc` and one `phone` socket. It stores only two SHA-256 hashes of the sides' auth tokens.
import { DurableObject } from 'cloudflare:workers';
import { relativeTime } from '../../ui/banner.js';

const MAX_FRAME = 1024 * 1024;
const MAX_PER_SECOND = 20;
const ROLES = ['pc', 'phone'];
const HASH = /^[0-9a-f]{64}$/;

// The web app calls GET (is my room still there?) and DELETE (unlink) from the browser. Any origin is fine:
// nothing works without a room's secret-derived token.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' };
const withCors = r => {
  if (r.status === 101) return r; // WebSocket upgrades pass through untouched
  const out = new Response(r.body, r);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
};

// "Report a problem" from the apps: becomes a GitHub issue. GITHUB_TOKEN is a secret (fine-grained, Issues: write on
// this one repo only), so it never ships in an app.
const REPORT_REPO = 'RexSAS/Karvo';
const PER_IP_HOUR = 10, PER_DAY = 100;
const LIMITS = { title: [3, 120], text: [1, 4000], app: [0, 100], device: [0, 200] };
// Reports are public: a "@name" would notify that GitHub user, so break mentions with a zero-width space.
const noMention = s => s.replace(/@/g, '@​');

export function parseReport(body) {
  if (!body || typeof body !== 'object') return null;
  const out = {};
  for (const [k, [min, max]] of Object.entries(LIMITS)) {
    const v = typeof body[k] === 'string' ? body[k].trim() : '';
    if (v.length < min || v.length > max) return null;
    out[k] = v;
  }
  return out;
}

async function report(request, env) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  let r;
  try { r = parseReport(await request.json()); } catch { r = null; }
  if (!r) return new Response('Bad report', { status: 400 });
  if (!env.GITHUB_TOKEN) return new Response('Reports not configured', { status: 503 });
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  if (!(await env.REPORTS.get(env.REPORTS.idFromName('all')).allow(ip))) return new Response('Too many reports', { status: 429 });
  const gh = await fetch(`https://api.github.com/repos/${REPORT_REPO}/issues`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'karvo-link', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: noMention(r.title),
      body: `${noMention(r.text)}\n\n---\nApp: ${noMention(r.app) || '?'}\nDevice: ${noMention(r.device) || '?'}\n\n_Sent from “Report a problem” in Karvo._`,
      labels: ['from-app'],
    }),
  });
  if (!gh.ok) return new Response('GitHub error', { status: 502 });
  const { number } = await gh.json();
  // Reply key: only the app that sent the report can comment on it. The relay keeps just its hash.
  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await env.REPORTS.get(env.REPORTS.idFromName('all')).setKey(number, await sha256Hex(key));
  return Response.json({ number, key });
}

// The app spots its own comments by this line (they are posted with the same token, so GitHub shows the same author).
const REPORTER_MARK = '_Reply from the reporter in Karvo._';

async function comment(request, env, number) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  let body;
  try { body = await request.json(); } catch { body = null; }
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const key = typeof body?.key === 'string' ? body.key : '';
  if (!text || text.length > 4000 || !/^[A-Za-z0-9_-]{22}$/.test(key)) return new Response('Bad comment', { status: 400 });
  if (!env.GITHUB_TOKEN) return new Response('Reports not configured', { status: 503 });
  const stub = env.REPORTS.get(env.REPORTS.idFromName('all'));
  if (!(await stub.checkKey(number, await sha256Hex(key)))) return new Response('Unauthorized', { status: 401 });
  if (!(await stub.allow(request.headers.get('CF-Connecting-IP') ?? ''))) return new Response('Too many reports', { status: 429 });
  const gh = await fetch(`https://api.github.com/repos/${REPORT_REPO}/issues/${number}/comments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'karvo-link', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: `${noMention(text)}\n\n${REPORTER_MARK}` }),
  });
  if (!gh.ok) return new Response('GitHub error', { status: 502 });
  return new Response(null, { status: 204 });
}

// Status and answers of one report, read with the token: fresh (anonymous GitHub reads can be a minute old) and not
// limited to 60 an hour per connection (instructors on one ski-school Wi-Fi share that).
// shortcut: no per-sender limit on reads (public data, 5000/hour token budget); add one if someone hammers it.
async function status(request, env, number) {
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
  if (!env.GITHUB_TOKEN) return new Response('Reports not configured', { status: 503 });
  const get = path => fetch(`https://api.github.com/repos/${REPORT_REPO}/issues/${number}${path}`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'karvo-link' },
  });
  const [issue, comments] = await Promise.all([get(''), get('/comments?per_page=100')]);
  if (issue.status === 404) return new Response('Unknown report', { status: 404 });
  if (!issue.ok || !comments.ok) return new Response('GitHub error', { status: 502 });
  const i = await issue.json(), list = await comments.json();
  return Response.json(
    { open: i.state === 'open', comments: list.map(c => ({ author: c.user.login, body: c.body, date: c.created_at.slice(0, 10) })) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

// Online backup of the iPhone app (spec 2026-12-18): the encrypted copies of one phone, and the small locked "slots" that
// give their key back (one opened by a passkey, one by a spare code). Everything arrives encrypted.
const ID = '[A-Za-z0-9_-]{22}', TOKEN = /^Bearer ([A-Za-z0-9_-]{43})$/;
const MAX_COPY = 1_900_000, MAX_SLOT = 200; // a Durable Object value holds 2 MB
const NEW_PER_IP_HOUR = 20, NEW_PER_DAY = 1000;

async function body(request, max) {
  if (Number(request.headers.get('Content-Length') ?? 0) > max) return null;
  const bytes = await request.arrayBuffer();
  return bytes.byteLength && bytes.byteLength <= max ? bytes : null;
}

async function backup(request, env, url) {
  const answer = (status, data) => data instanceof ArrayBuffer ? new Response(data, { status, headers: { 'Cache-Control': 'no-store' } })
    : data ? Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } }) : new Response(null, { status });
  const of = name => env.BACKUP.get(env.BACKUP.idFromName(name));
  const slot = url.pathname.match(new RegExp(`^/backup-slot/(${ID})$`));
  if (slot) { // no token: whoever asks doesn't have the key yet, and what's inside opens only with the passkey or the code
    if (request.method !== 'GET') return answer(405);
    const bytes = await of(`slot:${slot[1]}`).readSlot();
    return bytes ? answer(200, bytes) : answer(404);
  }
  const m = url.pathname.match(new RegExp(`^/backup/(${ID})(?:/(phone|copy/latest|copy/previous|slot/(passkey|code)/(${ID})))?$`));
  if (!m) return answer(404);
  const token = request.headers.get('Authorization')?.match(TOKEN)?.[1];
  if (!token) return answer(401);
  const hash = await sha256Hex(token), [, id, part = '', kind, address] = m, q = url.searchParams, phone = q.get('phone') ?? '', it = of(id);
  const go = `${request.method} ${part.split('/')[0]}`;
  if (go === 'GET ') { const r = await it.list(hash); return answer(r.status, r.data); }
  if (go === 'GET copy') { const r = await it.read(hash, part.slice(5)); return answer(r.status, r.data); }
  if (go === 'DELETE ') return answer(await it.remove(hash));
  if (go === 'POST phone') return new RegExp(`^${ID}$`).test(phone) ? answer(await it.claim(hash, phone)) : answer(400);
  if (go === 'PUT slot') { const bytes = await body(request, MAX_SLOT); return bytes ? answer(await it.putSlot(hash, kind, address, bytes)) : answer(413); }
  if (go === 'PUT ') {
    const day = q.get('day') ?? '', create = q.get('create') === '1';
    if (!new RegExp(`^${ID}$`).test(phone) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return answer(400);
    const bytes = await body(request, MAX_COPY);
    if (!bytes) return answer(413);
    if (create && !(await env.REPORTS.get(env.REPORTS.idFromName('all')).allow(request.headers.get('CF-Connecting-IP') ?? '', 'newBackups', NEW_PER_IP_HOUR, NEW_PER_DAY))) return answer(429);
    return answer(await it.save(hash, { phone, day, create }, bytes));
  }
  return answer(405);
}

// The owner's statistics: each iPhone's settings under a random number made only for this, at most weekly, and how many online
// backups and PC links there are. Never names, lessons or earnings.
const STAT_VALUES = {
  version: /^web-\d{1,4}$/, lang: /^(en|it)$/, theme: /^(glass|night|classic)$/, lessons: /^(0|1–10|11–50|50\+)$/,
  athletes: /^(on|off)$/, online: /^(on|off)$/, pc: /^(on|off)$/,
};
const statsOf = env => env.STATS.get(env.STATS.idFromName('all'));

export function parseStats(body) {
  if (!body || typeof body !== 'object' || !new RegExp(`^${ID}$`).test(body.id)) return null;
  const out = { id: body.id };
  for (const [k, ok] of Object.entries(STAT_VALUES)) {
    if (typeof body[k] !== 'string' || !ok.test(body[k])) return null;
    out[k] = body[k];
  }
  return out;
}

async function takeStats(request, env) {
  let s;
  try { s = parseStats(await request.json()); } catch { s = null; }
  if (!s) return new Response('Bad statistics', { status: 400 });
  // shortcut: 3000 iPhones a day (the log is one stored value); count per day instead when Karvo gets near it.
  if (!(await env.REPORTS.get(env.REPORTS.idFromName('all')).allow(request.headers.get('CF-Connecting-IP') ?? '', 'stats', 60, 3000))) return new Response('Too many', { status: 429 });
  await statsOf(env).phone(s);
  return new Response(null, { status: 204 });
}

// A funny name to tell the iPhones apart, always the same for one random number; two can share it, so the number's start stays next to it.
const FUNNY = ['Wobbly', 'Sleepy', 'Turbo', 'Grumpy', 'Frosty', 'Dizzy', 'Sneaky', 'Fluffy', 'Bouncy', 'Clumsy', 'Fearless', 'Soggy', 'Jolly', 'Hungry', 'Cosmic', 'Slippery',
  'Giggly', 'Mighty', 'Lazy', 'Zippy', 'Crunchy', 'Dramatic', 'Fancy', 'Toasty', 'Confused', 'Speedy', 'Snowy', 'Cheeky', 'Majestic', 'Wonky', 'Sparkly'];
const ANIMALS = ['Marmot', 'Penguin', 'Yeti', 'Walrus', 'Moose', 'Badger', 'Llama', 'Otter', 'Snowman', 'Pretzel', 'Goat', 'Mogul', 'Ibex', 'Husky', 'Fondue', 'Puffin', 'Hedgehog',
  'Narwhal', 'Alpaca', 'Raccoon', 'Hamster', 'Reindeer', 'Avalanche', 'Mitten', 'Strudel', 'Flamingo', 'Beaver', 'Snowplough', 'Dumpling'];
const funnyName = id => {
  const n = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return `${FUNNY[n % FUNNY.length]} ${ANIMALS[Math.floor(n / FUNNY.length) % ANIMALS.length]}`;
};

const ago = at => `<time datetime="${new Date(at).toISOString()}"><b>${relativeTime(at)}</b> (${new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Rome' })})</time>`;

async function statsPage(request, env) {
  if (!env.STATS_PASSWORD) return new Response('Statistics not configured', { status: 503 });
  let given = new Uint8Array();
  try { given = Uint8Array.from(atob(request.headers.get('Authorization')?.match(/^Basic (.+)$/)?.[1] ?? ''), c => c.charCodeAt(0)); } catch {}
  const digest = bytes => crypto.subtle.digest('SHA-256', bytes);
  if (!crypto.subtle.timingSafeEqual(await digest(given), await digest(new TextEncoder().encode(`rexsas:${env.STATS_PASSWORD}`))))
    return new Response('Password needed', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Karvo statistics", charset="UTF-8"' } });
  const { updated, week, month, by, phones, backups, links } = await statsOf(env).read();
  const NAMES = { online: 'Online backup', pc: 'PC linked', athletes: 'Athletes', lessons: 'Lessons', lang: 'Language', theme: 'Theme', version: 'Version' };
  const rows = Object.entries(NAMES).map(([k, name]) => `<tr><th scope="row">${name}</th><td>${by[k].map(({ value, n }) => `${value} <b>${Math.round(100 * n / month)}%</b> (${n})`).join(' · ') || '–'}</td></tr>`).join('');
  const each = phones.map(p => `<tr><th scope="row">${funnyName(p.id)} <small>${p.id.slice(0, 6)}</small></th><td>${ago(p.at)}</td>${Object.keys(NAMES).map(k => `<td>${p[k]}</td>`).join('')}</tr>`).join('');
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Karvo statistics</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui;max-width:76rem;margin:2rem auto;padding:0 1rem}th{text-align:left;font-weight:400;vertical-align:top;padding:.4rem 1.5rem .4rem 0;white-space:nowrap}.each{overflow-x:auto}.each td{padding-right:1.5rem;white-space:nowrap}thead th{font-weight:600}</style>
<h1>Karvo statistics</h1>
<p>${updated ? `Last updated ${ago(updated)}, Italian time` : 'No data yet'}</p>
<table><tr><th scope="row">iPhones</th><td><b>${week}</b> in 7 days · <b>${month}</b> in 30 days</td></tr>
<tr><th scope="row">Online backups</th><td><b>${backups.total}</b> total · <b>${backups.active}</b> in 30 days</td></tr>
<tr><th scope="row">PC links</th><td><b>${links.total}</b> total · <b>${links.active}</b> in 30 days (${links.iphone} iPhone, ${links.android} Android)</td></tr></table>
<h2>Settings, iPhones of the last 30 days</h2><table>${rows}</table>
<h2>Each iPhone</h2><div class="each" tabindex="0" role="region" aria-label="Each iPhone"><table><thead><tr><th>iPhone</th><th>Last sent</th>${Object.values(NAMES).map(n => `<th>${n}</th>`).join('')}</tr></thead><tbody>${each}</tbody></table></div>
<p>The latest 500. The names are made up from each iPhone’s random number. Each sends at most once a week and leaves after 90 days unheard.</p>
<p>Backups and PC links made before these statistics are counted the next time they are used.</p></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url), path = url.pathname;
    if (path.startsWith('/backup')) return withCors(await backup(request, env, url));
    if (path === '/stats' && request.method === 'POST') return withCors(await takeStats(request, env));
    const mine = path.match(new RegExp(`^/stats/(${ID})$`)); // turned off: the number itself is the proof
    if (mine && request.method === 'DELETE') { await statsOf(env).forget(mine[1]); return withCors(new Response(null, { status: 204 })); }
    if (path === '/stats' && request.method === 'GET') return statsPage(request, env); // no CORS: only for the owner
    if (path === '/report') return withCors(await report(request, env));
    const c = path.match(/^\/report\/(\d{1,9})\/comment$/);
    if (c) return withCors(await comment(request, env, Number(c[1])));
    const s = path.match(/^\/report\/(\d{1,9})$/);
    if (s) return withCors(await status(request, env, Number(s[1])));
    const m = path.match(/^\/room\/([A-Za-z0-9_-]{22})$/);
    if (!m) return withCors(new Response('Not found', { status: 404 }));
    return withCors(await env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(request));
  },
};

async function sha256Hex(b64url) {
  const bytes = Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class Room extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url), role = url.searchParams.get('role');
    if (!ROLES.includes(role)) return new Response('Bad role', { status: 400 });

    let hashes = await this.ctx.storage.get('hashes'), fresh = false;
    if (!hashes) {
      const reg = (url.searchParams.get('register') ?? '').split('.');
      // Only the PC creates a room, at pairing time; anything else on an unknown room is a 404.
      if (role !== 'pc' || reg.length !== 2 || !reg.every(h => HASH.test(h))) return new Response('Unknown room', { status: 404 });
      hashes = { pc: reg[0], phone: reg[1] };
      fresh = true;
    }
    let given;
    try { given = await sha256Hex(url.searchParams.get('auth') ?? ''); } catch { given = ''; }
    if (given !== hashes[role]) return new Response('Unauthorized', { status: 401 });
    if (fresh) await this.ctx.storage.put('hashes', hashes);

    if (request.method === 'DELETE') {
      for (const ws of this.ctx.getWebSockets()) try { ws.close(4002, 'unlinked'); } catch {}
      await this.ctx.storage.deleteAll();
      this.ctx.waitUntil(statsOf(this.env).gone(this.ctx.id.toString()).catch(() => {}));
      return new Response(null, { status: 204 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Upgrade required', { status: 426 });

    for (const old of this.ctx.getWebSockets(role)) try { old.close(4000, 'replaced'); } catch {}
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, second: 0, count: 0 });
    // Counted once a phone is there: a code shown on a PC and never scanned is no link.
    if (role === 'phone') this.ctx.waitUntil(statsOf(this.env).seen(this.ctx.id.toString(), /iPhone/.test(request.headers.get('User-Agent') ?? '') ? 'iphone' : 'android').catch(() => {}));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    const a = ws.deserializeAttachment(), now = Math.floor(Date.now() / 1000);
    if (a.second !== now) { a.second = now; a.count = 0; }
    a.count++;
    ws.serializeAttachment(a);
    if (typeof message === 'string' || message.byteLength > MAX_FRAME || a.count > MAX_PER_SECOND) {
      ws.close(4001, 'frame too large, not binary, or too many frames');
      return;
    }
    for (const peer of this.ctx.getWebSockets(a.role === 'pc' ? 'phone' : 'pc')) try { peer.send(message); } catch {}
  }

  webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {}
  }
}

/**
 * One instance ("all") counts reports and comments: 10 per hour per sender, 100 a day in total. Keeps only IP hashes,
 * for 24 hours, and the hash of each report's reply key. New online backups are counted apart, with their own limits.
 */
export class Reports extends DurableObject {
  async allow(ip, name = 'log', perHour = PER_IP_HOUR, perDay = PER_DAY) {
    const now = Date.now(), hour = 3600_000;
    const who = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip)))].map(b => b.toString(16).padStart(2, '0')).join('');
    const log = ((await this.ctx.storage.get(name)) ?? []).filter(e => now - e.t < 24 * hour);
    if (log.length >= perDay || log.filter(e => e.who === who && now - e.t < hour).length >= perHour) return false;
    log.push({ who, t: now });
    await this.ctx.storage.put(name, log);
    return true;
  }

  async setKey(number, hash) { await this.ctx.storage.put(`key:${number}`, hash); }

  async checkKey(number, hash) { return (await this.ctx.storage.get(`key:${number}`)) === hash; }
}

const DAY_MS = 24 * 3600_000, PHONE_DAYS = 90;

/** One instance ("all"): the last settings of each iPhone (deleted after 90 days unheard), and when each backup and PC link was last used. */
export class Stats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS phones (id TEXT PRIMARY KEY, at INTEGER, ${Object.keys(STAT_VALUES).map(k => `${k} TEXT`).join(', ')});
      CREATE TABLE IF NOT EXISTS used (id TEXT PRIMARY KEY, at INTEGER, kind TEXT);`);
  }

  phone(s) {
    const keys = Object.keys(STAT_VALUES);
    this.sql.exec(`INSERT OR REPLACE INTO phones (id, at, ${keys.join(', ')}) VALUES (?, ?${', ?'.repeat(keys.length)})`, s.id, Date.now(), ...keys.map(k => s[k]));
    this.#expire();
  }

  forget(id) { this.sql.exec('DELETE FROM phones WHERE id = ?', id); }

  seen(id, kind) { this.sql.exec('INSERT OR REPLACE INTO used (id, at, kind) VALUES (?, ?, ?)', id, Date.now(), kind); }
  gone(id) { this.sql.exec('DELETE FROM used WHERE id = ?', id); }

  read() {
    this.#expire();
    const now = Date.now(), month = now - 30 * DAY_MS, count = (q, ...a) => this.sql.exec(`SELECT COUNT(*) AS n FROM ${q}`, ...a).one().n;
    const active = kind => count('used WHERE kind = ? AND at > ?', kind, month), iphone = active('iphone'), android = active('android');
    return {
      // When something last arrived from a phone or a PC link, not when the page was opened.
      updated: this.sql.exec('SELECT MAX(at) AS at FROM (SELECT at FROM phones UNION ALL SELECT at FROM used)').one().at,
      week: count('phones WHERE at > ?', now - 7 * DAY_MS), month: count('phones WHERE at > ?', month),
      by: Object.fromEntries(Object.keys(STAT_VALUES).map(k => [k, this.sql.exec(`SELECT ${k} AS value, COUNT(*) AS n FROM phones WHERE at > ? GROUP BY ${k} ORDER BY n DESC`, month).toArray()])),
      phones: this.sql.exec('SELECT * FROM phones ORDER BY at DESC LIMIT 500').toArray(),
      backups: { total: count("used WHERE kind = 'backup'"), active: active('backup') },
      links: { total: count("used WHERE kind != 'backup'"), active: iphone + android, iphone, android },
    };
  }

  #expire() { this.sql.exec('DELETE FROM phones WHERE at < ?', Date.now() - PHONE_DAYS * DAY_MS); }
}

const KEEP_MS = 730 * 24 * 3600_000, MIN_GAP_MS = 2000; // untouched for 24 months: deleted

/**
 * One phone's online backup: { hash (of the token), phone (the one that saves), slots: { passkey, code: address } }, and 2
 * copies: the latest, and the last one of the previous day used (or of the phone before). The same class holds a slot,
 * under its own address: { owner, bytes }. Methods answer an HTTP status.
 */
export class Backup extends DurableObject {
  async #meta(hash) {
    const meta = await this.ctx.storage.get('meta');
    return !meta ? { status: 404 } : meta.hash !== hash ? { status: 401 } : { status: 200, meta };
  }

  async save(hash, { phone, day, create }, bytes) {
    let { status, meta } = await this.#meta(hash);
    if (status === 404 && create) meta = { hash, phone, slots: {} };
    else if (status !== 200) return status;
    if (meta.phone !== phone) return 409;
    const latest = await this.ctx.storage.get('latest'), at = Date.now();
    if (latest && at - latest.at < MIN_GAP_MS) return 429;
    await this.ctx.storage.put({ meta, latest: { at, day, phone, bytes }, ...(latest && (latest.day !== day || latest.phone !== phone) ? { previous: latest } : {}) });
    await this.ctx.storage.setAlarm(at + KEEP_MS);
    this.ctx.waitUntil(statsOf(this.env).seen(this.ctx.id.toString(), 'backup').catch(() => {})); // never in the way of a backup
    return 204;
  }

  async list(hash) {
    const { status, meta } = await this.#meta(hash);
    if (!meta) return { status };
    const copies = [];
    for (const which of ['latest', 'previous']) { const c = await this.ctx.storage.get(which); if (c) copies.push({ which, at: c.at }); }
    return { status, data: { phone: meta.phone, copies } };
  }

  async read(hash, which) {
    const { status, meta } = await this.#meta(hash);
    if (!meta) return { status };
    const copy = await this.ctx.storage.get(which);
    return copy ? { status, data: copy.bytes } : { status: 404 };
  }

  async claim(hash, phone) {
    const { status, meta } = await this.#meta(hash);
    if (!meta) return status;
    await this.ctx.storage.put('meta', { ...meta, phone });
    return 204;
  }

  /** A new way in; the one of the same kind before it stops working. */
  async putSlot(hash, kind, address, bytes) {
    const { status, meta } = await this.#meta(hash);
    if (!meta) return status;
    if (!await this.#slot(address).keepSlot(this.ctx.id.toString(), bytes)) return 409;
    const old = meta.slots[kind];
    await this.ctx.storage.put('meta', { ...meta, slots: { ...meta.slots, [kind]: address } });
    if (old && old !== address) await this.#slot(old).dropSlot(this.ctx.id.toString());
    return 204;
  }

  async remove(hash) {
    const { status, meta } = await this.#meta(hash);
    if (!meta) return status;
    await this.#clear(meta);
    return 204;
  }

  async alarm() { const meta = await this.ctx.storage.get('meta'); if (meta) await this.#clear(meta); }

  async #clear(meta) {
    for (const address of Object.values(meta.slots)) await this.#slot(address).dropSlot(this.ctx.id.toString());
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.ctx.waitUntil(statsOf(this.env).gone(this.ctx.id.toString()).catch(() => {}));
  }

  #slot(address) { return this.env.BACKUP.get(this.env.BACKUP.idFromName(`slot:${address}`)); }

  async keepSlot(owner, bytes) {
    const slot = await this.ctx.storage.get('slot');
    if (slot && slot.owner !== owner) return false;
    await this.ctx.storage.put('slot', { owner, bytes });
    return true;
  }
  async readSlot() { return (await this.ctx.storage.get('slot'))?.bytes ?? null; }
  async dropSlot(owner) { if ((await this.ctx.storage.get('slot'))?.owner === owner) await this.ctx.storage.deleteAll(); }
}
