// The online backup against `wrangler dev` (started here) or an already running relay: RELAY=http://localhost:8799.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { onlineBackup, openWay, newRecord, newCode, codeWay } from '../../link/online.js';
import { makeBackup } from '../../domain/backup.js';
import { randomBytes } from '../../link/crypto.js';

let base = process.env.RELAY, dev;
before(async () => {
  if (base) return;
  dev = spawn('npx', ['wrangler', 'dev', '--local', '--port', '8798'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('wrangler dev did not start')), 60000);
    const watch = d => { if (/Ready on/.test(d)) { clearTimeout(t); ok(); } };
    dev.stdout.on('data', watch); dev.stderr.on('data', watch);
  });
  base = 'http://localhost:8798';
});
after(() => { if (dev) process.kill(-dev.pid); });

const of = n => makeBackup({ lessons: [{ id: 1, date: '2026-12-01', student: `Ann ${n}`, durationMinutes: 60, notes: null, paidOn: null, rateId: null }], rates: [], events: [] }, {});
const name = b => b.data.lessons[0].student;
const gap = () => new Promise(r => setTimeout(r, 2100)); // the relay takes one copy every 2 seconds
const why = reason => e => e.reason === reason;

test('2 copies: the latest and the last of the previous day; both ways in; deleting leaves nothing', async () => {
  const rec = newRecord(), online = onlineBackup(rec, base);
  await assert.rejects(online.save(of(0), '2026-12-01'), why('gone')); // never made by accident
  await online.save(of(1), '2026-12-01', true);
  await assert.rejects(online.save(of(9), '2026-12-01'), why('busy'));
  await gap(); await online.save(of(2), '2026-12-01');
  assert.deepEqual(await online.copies(), ['latest']);
  await gap(); await online.save(of(3), '2026-12-02');
  await gap(); await online.save(of(4), '2026-12-02');
  assert.deepEqual([name(await online.load('latest')), name(await online.load('previous'))], ['Ann 4', 'Ann 2']);

  const passkey = { address: randomBytes(16), secret: randomBytes(32) }, code = newCode(), code2 = newCode();
  await online.addWay('passkey', passkey);
  await online.addWay('code', await codeWay(code));
  const typed = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
  for (const way of [passkey, await codeWay(typed)]) assert.equal((await openWay(way, base)).key, rec.key);
  await assert.rejects(openWay({ ...passkey, secret: randomBytes(32) }, base), why('unreadable'));
  await online.addWay('code', await codeWay(code2));
  await assert.rejects(openWay(await codeWay(code), base), why('gone')); // replaced
  await openWay(await codeWay(code2), base);

  await online.remove();
  await assert.rejects(online.load('latest'), why('gone'));
  for (const way of [passkey, await codeWay(code2)]) await assert.rejects(openWay(way, base), why('gone'));
});

test('one phone at a time: the new one takes over, the old one is told, its last copy is kept', async () => {
  const old = newRecord(), a = onlineBackup(old, base), way = { address: randomBytes(16), secret: randomBytes(32) };
  await a.save(of('old'), '2026-12-01', true); await a.addWay('passkey', way);
  const b = onlineBackup(await openWay(way, base), base);
  await assert.rejects(b.save(of('new'), '2026-12-01'), why('moved'));
  await b.claim(); await gap(); await b.save(of('new'), '2026-12-01');
  await assert.rejects(a.save(of('old 2'), '2026-12-01'), why('moved'));
  assert.deepEqual([name(await a.load('latest')), name(await a.load('previous'))], ['Ann new', 'Ann old']);
  await a.remove();
});

test('without the key nothing can be read, changed, or taken over', async () => {
  const rec = newRecord(), online = onlineBackup(rec, base), way = { address: randomBytes(16), secret: randomBytes(32) };
  await online.save(of(1), '2026-12-01', true); await online.addWay('passkey', way);
  const thief = onlineBackup({ ...rec, key: newRecord().key }, base);
  for (const f of [() => thief.load('latest'), () => thief.save(of(2), '2026-12-01', true), () => thief.claim(), () => thief.remove(), () => thief.addWay('code', way)]) await assert.rejects(f(), why('server'));
  const other = onlineBackup(newRecord(), base);
  await other.save(of(1), '2026-12-01', true);
  await assert.rejects(other.addWay('passkey', way), why('moved')); // a slot that belongs to another backup
  assert.equal((await openWay(way, base)).key, rec.key);
  assert.equal((await fetch(`${base}/backup/${rec.id}`)).status, 401);
  assert.equal((await fetch(`${base}/backup/nope`)).status, 404);
  await online.remove(); await other.remove();
});

test('a wrong code is caught before asking', async () => {
  assert.equal(await codeWay('ABCD-1234'), null);
  assert.equal(await codeWay('UUUU-UUUU-UUUU-UUUU-UUUU'), null);
  assert.match(newCode(), /^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
});
