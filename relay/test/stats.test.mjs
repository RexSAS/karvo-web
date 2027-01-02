// The owner's statistics, against its own `wrangler dev` with empty storage.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onlineBackup, newRecord } from '../../link/online.js';
import { makeBackup } from '../../domain/backup.js';
import { deriveKeys, randomBytes, b64url, sha256Hex } from '../../link/crypto.js';
import { usageOf } from '../../ui/m/usage.js';

const base = 'http://localhost:8797', dir = mkdtempSync(join(tmpdir(), 'karvo-stats-'));
let dev;
before(async () => {
  dev = spawn('npx', ['wrangler', 'dev', '--local', '--port', '8797', '--persist-to', dir, '--var', 'STATS_PASSWORD:secret'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('wrangler dev did not start')), 60000);
    const watch = d => { if (/Ready on/.test(d)) { clearTimeout(t); ok(); } };
    dev.stdout.on('data', watch); dev.stderr.on('data', watch);
  });
});
after(() => { process.kill(-dev.pid); rmSync(dir, { recursive: true, force: true }); });

const post = body => fetch(`${base}/stats`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.status);
const page = (password = 'secret', user = 'rexsas') => fetch(`${base}/stats`, { headers: { Authorization: `Basic ${btoa(`${user}:${password}`)}` } });
const text = async () => (await (await page()).text()).replace(/<[^>]*>/g, '');
const eventually = async re => { for (let i = 0; i < 50; i++) { if (re.test(await text())) return; await new Promise(r => setTimeout(r, 100)); } assert.match(await text(), re); };
const usage = (id, look, n) => usageOf(id, { version: 'web-1', snapshot: { lessons: Array(n).fill({}), racers: null }, meta: { lang: 'it', look }, online: true, pcs: 0 });

test('only the password opens the page', async () => {
  assert.equal((await fetch(`${base}/stats`)).status, 401);
  assert.equal((await page('wrong')).status, 401);
  assert.equal((await page('secret', 'me')).status, 401);
  assert.equal((await page()).status, 200);
  assert.match(await text(), /No data yet/);
});

test('an iPhone counts once, with its last settings; anything unexpected is refused', async () => {
  const a = b64url(randomBytes(16)), b = b64url(randomBytes(16));
  assert.deepEqual([await post(usage(a, 'glass', 0)), await post(usage(a, 'night', 12)), await post(usage(b, undefined, 60))], [204, 204, 204]);
  const s = await text();
  assert.match(s, /Last updated just now \(\d{1,2} \w+ \d{4}, \d{2}:\d{2}\), Italian time/);
  const updated = async () => /<time datetime="([^"]+)"/.exec(await (await page()).text())[1], first = await updated();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(await updated(), first); // opening the page is no update
  assert.equal(await post(usage(b, undefined, 60)), 204); assert.ok(await updated() > first);
  assert.match(s, /iPhones2 in 7 days · 2 in 30 days/);
  assert.match(s, /night 50% \(1\)/); assert.match(s, /glass 50% \(1\)/); assert.match(s, /it 100% \(2\)/);
  const row = id => new RegExp(`${id.slice(0, 6)}just now \\(\\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}\\)(.*)`).exec(s)?.[1];
  assert.match(row(a), /^onoffoff11–50itnightweb-1/); // one row each, the last settings
  const name = s => new RegExp(`([A-Z][a-z]+ [A-Z][a-z]+) ${a.slice(0, 6)}`).exec(s)?.[1];
  assert.ok(name(s)); assert.equal(name(await text()), name(s)); // a funny name that stays
  assert.match(row(b), /^onoffoff50\+itglassweb-1/);
  for (const bad of [null, {}, { ...usage(a, 'glass', 0), id: 'x' }, { ...usage(a, 'glass', 0), theme: '<script>' }]) assert.equal(await post(bad), 400);
  assert.equal((await fetch(`${base}/stats/${a}`, { method: 'DELETE' })).status, 204); // turned off
  assert.match(await text(), /iPhones1 in 7 days/);
});

test('online backups and PC links are counted when used and leave when deleted', async () => {
  const online = onlineBackup(newRecord(), base);
  await online.save(makeBackup({ lessons: [], rates: [], events: [] }, {}), '2026-12-01', true);
  await eventually(/Online backups1 total · 1 in 30 days/);
  await online.remove();
  await eventually(/Online backups0 total/);

  const roomId = b64url(randomBytes(16)), k = await deriveKeys(randomBytes(32), randomBytes(16));
  const url = (role, auth) => `${base}/room/${roomId}?role=${role}&auth=${b64url(auth)}`;
  const open = (u, headers) => new Promise((ok, fail) => { const ws = new WebSocket(u.replace(/^http/, 'ws'), { headers }); ws.onopen = () => ok(ws); ws.onerror = fail; });
  const pc = await open(`${url('pc', k.authPc)}&register=${await sha256Hex(k.authPc)}.${await sha256Hex(k.authPhone)}`);
  assert.match(await text(), /PC links0 total/); // a code nobody scanned
  const phone = await open(url('phone', k.authPhone), { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' });
  await eventually(/PC links1 total · 1 in 30 days \(1 iPhone, 0 Android\)/);
  pc.close(); phone.close();
  await fetch(url('pc', k.authPc), { method: 'DELETE' });
  await eventually(/PC links0 total/);
});
