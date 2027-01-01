// Notifications to other apps (0.12.0): ntfy, Gotify, Apprise and a generic webhook, against a local mock.
// The request each kind makes, opt-in (nothing is sent unless on + a service + a wanted event), secrets kept out of data/export/log/diagnostics, repeat guard, per-event
// switches, quiet hours with one digest, retry with growing waits and giving up, one service down while another works, and that every event is really emitted somewhere.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
const J = o => JSON.parse(JSON.stringify(o)), D = 86400e3, MIN = 60e3, H = 3600e3, TOPIC = 'zx-secret-topic-8842', TOKEN = 'tok-AbC123-secret', PASS = 'pw-very-secret-77';
const mk = () => { const store = {}, indexedDB = fakeIndexedDB(), A = makeApp({ store, indexedDB }); A.indexedDB = indexedDB; return A; };
const wait = async (f, ms = 1500) => { const t0 = process.hrtime.bigint(); while (!f()) { if (Number(process.hrtime.bigint() - t0) / 1e6 > ms) return false; await new Promise(r => setTimeout(r, 5)); } return true; };
const settle = async A => { await new Promise(r => setTimeout(r, 30)); await wait(() => !A.NF.busy); await new Promise(r => setTimeout(r, 10)); };

// a tiny notification server: records every request, answers with whatever status the test sets
function mock() {
  const reqs = [], srv = { reqs, status: 200, statusFor: null };
  srv.server = http.createServer((req, res) => {
    let body = ''; req.on('data', c => (body += c)); req.on('end', () => {
      reqs.push({ method: req.method, path: req.url, headers: req.headers, body }); const st = srv.statusFor ? srv.statusFor(req) : srv.status;
      res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(st < 300 ? '{"ok":true}' : '{"error":"no"}');
    });
  });
  return new Promise(r => srv.server.listen(0, '127.0.0.1', () => { srv.url = 'http://127.0.0.1:' + srv.server.address().port; r(srv); }));
}
const srvA = await mock(), srvB = await mock();
const chan = (o = {}) => ({ id: 'ch' + Math.random().toString(36).slice(2, 8), kind: 'ntfy', name: 'phone', enabled: true, server: srvA.url, auth: 'none', user: '', priority: 'auto', tags: '', click: '', preset: 'json', tpl: '', ...o });
async function setup(A, channels, patch = {}) { // channels: [[channel, secret]]
  for (const [c, s] of channels) await A.credPut('nf-' + c.id, s);
  A.nfPut(cfg => { cfg.on = true; cfg.channels = channels.map(([c]) => c); Object.assign(cfg, patch); });
  A.ev('NF.sec = {}; 0');
}
const queued = A => J(A.nfQueue());

/* ---------- 1. defaults and the pure rules ---------- */
{
  const A = mk(), d = J(A.nfCfg());
  assert.equal(d.on, false, 'off until the person turns it on'); assert.equal(d.only, true, 'only problems by default'); assert.equal(d.details, false, 'no error text in messages by default'); assert.deepEqual(d.channels, []);
  assert.equal(d.events['backup-failed'], true); assert.equal(d.events['backup-ok'], false); assert.equal(d.events['permission-denied'], false);
  assert.equal(A.nfWanted(d, 'backup-failed'), false, 'off: nothing is wanted'); const on = { ...d, on: true };
  assert.equal(A.nfWanted(on, 'backup-failed'), false, 'on but no service: nothing is wanted');
  const withCh = { ...on, channels: [{ enabled: true }] }; assert.equal(A.nfWanted(withCh, 'backup-failed'), true); assert.equal(A.nfWanted(withCh, 'backup-ok'), false, 'good news is off while "only problems" is on');
  assert.equal(A.nfWanted({ ...withCh, only: false, events: { ...d.events, 'backup-ok': true } }, 'backup-ok'), true); assert.equal(A.nfWanted({ ...withCh, only: false }, 'backup-ok'), false, 'and also needs its own switch');
  assert.equal(A.nfWanted({ ...withCh, channels: [{ enabled: false }] }, 'backup-failed'), false, 'a service switched off does not count'); assert.equal(A.nfWanted(withCh, 'no-such-event'), false);
  assert.deepEqual(J(A.nfNorm({ on: 'yes', channels: [{ id: 'x', kind: 'ntfy' }, { id: 'abcd1234', kind: 'telegram' }, { id: 'abcd1234', kind: 'gotify' }, { id: 'abcd1234', kind: 'ntfy' }] }).channels.map(c => c.kind)), ['gotify'], 'only known kinds, valid and unique ids'); assert.equal(A.nfNorm({ on: 'yes' }).on, false, 'only a real true turns it on');
  // quiet hours: overnight and same-day windows
  const q = { on: true, from: '22:00', to: '07:00' }, at = (h, m = 0) => new Date(2026, 9, 8, h, m);
  assert.equal(A.nfQuietEnd(q, at(12)), 0); assert.equal(A.nfQuietEnd(q, at(21, 59)), 0); assert.ok(A.nfQuietEnd(q, at(22)) > 0);
  const end = new Date(A.nfQuietEnd(q, at(23, 30))); assert.equal(end.getDate(), 9); assert.equal(end.getHours(), 7); assert.equal(end.getMinutes(), 0, 'after midnight is tomorrow’s 07:00');
  const e2 = new Date(A.nfQuietEnd(q, at(3))); assert.equal(e2.getDate(), 8); assert.equal(e2.getHours(), 7); assert.equal(A.nfQuietEnd(q, at(7)), 0);
  assert.equal(A.nfQuietEnd({ on: true, from: '09:00', to: '17:00' }, at(8)), 0); assert.ok(A.nfQuietEnd({ on: true, from: '09:00', to: '17:00' }, at(12)) > 0); assert.equal(A.nfQuietEnd({ on: false, from: '00:00', to: '23:00' }, at(12)), 0); assert.equal(A.nfQuietEnd({ on: true, from: '08:00', to: '08:00' }, at(8)), 0, 'an empty window is no window');
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(t => A.nfBackoff(t) / MIN), [1, 2, 4, 8, 16, 32]); assert.equal(A.nfBackoff(12), 2 * H, 'never longer than two hours');
  assert.equal(A.nfScrub(`failed https://${TOPIC}.example.com/x?key=${TOKEN} for ${TOPIC}`, { server: 'https://ntfy.example.com' }, { topic: TOPIC, token: TOKEN }).includes(TOPIC), false); assert.equal(A.nfScrub(`bad ${TOKEN}`, null, { token: TOKEN }).includes(TOKEN), false);
  assert.ok(!A.nfScrub('see https://hooks.example.com/services/T000/B000/XXXX now').includes('XXXX'), 'a web address is cut back to its host');
}

/* ---------- 2. the request each kind makes (no network) ---------- */
{
  const A = mk(), m = { event: 'backup-failed', title: 'OpenTick: Backup failed', message: 'The automatic backup did not complete.', prio: 4, problem: true, time: '2026-10-08T10:00:00.000Z' }, ok = { ...m, event: 'backup-ok', prio: 2, problem: false };
  const nt = A.NF_KIND.ntfy.build(chan({ server: 'https://ntfy.example.com/', tags: 'warning, floppy_disk', click: 'https://example.com/x' }), { topic: TOPIC }, m);
  assert.equal(nt.method, 'POST'); assert.equal(nt.url, 'https://ntfy.example.com/', 'JSON publish goes to the server root'); const b = JSON.parse(nt.body);
  assert.deepEqual(J(b), { topic: TOPIC, title: m.title, message: m.message, priority: 4, tags: ['warning', 'floppy_disk'], click: 'https://example.com/x' }); assert.equal(typeof b.priority, 'number'); assert.equal(nt.headers.Authorization, undefined);
  assert.equal(JSON.parse(A.NF_KIND.ntfy.build(chan({ priority: '5' }), { topic: 't' }, ok).body).priority, 5, 'a priority the person chose wins'); assert.equal(JSON.parse(A.NF_KIND.ntfy.build(chan(), { topic: 't' }, ok).body).priority, 2);
  assert.equal(A.NF_KIND.ntfy.build(chan({ auth: 'bearer' }), { topic: 't', token: TOKEN }, m).headers.Authorization, 'Bearer ' + TOKEN);
  assert.equal(A.NF_KIND.ntfy.build(chan({ auth: 'basic', user: 'me' }), { topic: 't', pass: PASS }, m).headers.Authorization, 'Basic ' + Buffer.from('me:' + PASS).toString('base64'));
  assert.equal(A.NF_KIND.ntfy.build(chan({ auth: 'none' }), { topic: 't', token: TOKEN }, m).headers.Authorization, undefined, 'a login is only sent when the service is set to use one');
  const u = A.NF_KIND.ntfy.build(chan(), { topic: 't' }, { ...m, title: 'OpenTick: Säkerhetskopia misslyckades ✓', message: 'ångra' }); assert.equal(JSON.parse(u.body).title, 'OpenTick: Säkerhetskopia misslyckades ✓', 'UTF-8 survives (it is in the body, not a header)');
  const gt = A.NF_KIND.gotify.build(chan({ kind: 'gotify', server: 'https://gotify.example.com//' }), { token: TOKEN }, m); assert.equal(gt.url, 'https://gotify.example.com/message'); assert.equal(gt.headers['X-Gotify-Key'], TOKEN); assert.ok(!gt.url.includes(TOKEN), 'the token is a header, never in the address');
  assert.deepEqual(J(JSON.parse(gt.body)), { title: m.title, message: m.message, priority: 7 }); assert.equal(JSON.parse(A.NF_KIND.gotify.build(chan({ kind: 'gotify' }), { token: 't' }, ok).body).priority, 3);
  const ap = A.NF_KIND.apprise.build(chan({ kind: 'apprise', server: 'https://apprise.example.com' }), { key: 'my config/1' }, m); assert.equal(ap.url, 'https://apprise.example.com/notify/my%20config%2F1'); assert.deepEqual(J(JSON.parse(ap.body)), { title: m.title, body: m.message, type: 'failure' });
  const au = A.NF_KIND.apprise.build(chan({ kind: 'apprise', server: 'https://apprise.example.com' }), { key: 'tgram://bot/chat' }, ok); assert.equal(au.url, 'https://apprise.example.com/notify'); assert.deepEqual(J(JSON.parse(au.body)), { urls: 'tgram://bot/chat', title: ok.title, body: ok.message, type: 'info' });
  const wh = p => A.NF_KIND.webhook.build(chan({ kind: 'webhook', preset: p.preset || 'json', tpl: p.tpl || '', auth: p.auth || 'none' }), { url: 'https://hooks.example.com/abc', token: TOKEN }, m);
  assert.equal(wh({}).url, 'https://hooks.example.com/abc'); assert.deepEqual(J(Object.keys(JSON.parse(wh({}).body)).sort()), ['app', 'event', 'message', 'priority', 'time', 'title']);
  assert.match(JSON.parse(wh({ preset: 'discord' }).body).content, /^\*\*OpenTick: Backup failed\*\*/); assert.match(JSON.parse(wh({ preset: 'slack' }).body).text, /^\*OpenTick: Backup failed\*/);
  const tx = wh({ preset: 'text' }); assert.match(tx.headers['Content-Type'], /^text\/plain/); assert.equal(tx.body, m.title + '\n' + m.message);
  const cu = wh({ preset: 'custom', tpl: '{"head":{title},"body":{message},"n":{priority},"e":{event}}' }); assert.deepEqual(J(JSON.parse(cu.body)), { head: m.title, body: m.message, n: 4, e: 'backup-failed' }, 'placeholders become JSON values');
  assert.equal(wh({ auth: 'bearer' }).headers.Authorization, 'Bearer ' + TOKEN);
  const evil = A.NF_KIND.webhook.build(chan({ kind: 'webhook', preset: 'custom', tpl: '{"x":{message}}' }), { url: 'https://h.example.com/' }, { ...m, message: 'a"b},{"c":"d' }); assert.doesNotThrow(() => JSON.parse(evil.body)); assert.equal(JSON.parse(evil.body).x, 'a"b},{"c":"d', 'message text cannot break out of the template');
}

/* ---------- 3. opt-in: nothing leaves unless on + a service + a wanted event ---------- */
{
  const A = mk(); srvA.reqs.length = 0;
  A.nfEmit('backup-failed', { key: 'a' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'off: nothing'); assert.equal(queued(A).length, 0, 'off: nothing is even queued');
  A.nfPut(c => { c.on = true; }); A.nfEmit('backup-failed', { key: 'b' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'on without a service: nothing'); assert.equal(queued(A).length, 0);
  const c = chan(); await setup(A, [[c, { topic: TOPIC }]]);
  A.nfBoot(); await settle(A); assert.equal(srvA.reqs.length, 0, 'start-up sends nothing by itself'); assert.equal(A.nfDiag(false).find(r => r[0] === 'notifyQueue')[2], '0');
  A.nfEmit('backup-ok', { key: 'c' }); A.nfEmit('backup-started', { key: 'c' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'good news is off by default'); assert.equal(queued(A).length, 0);
  A.nfEmit('permission-denied', { key: 'p' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'and so is permission-denied');
  A.nfEmit('backup-failed', { key: 'd', detail: 'disk full' }); assert.ok(await wait(() => srvA.reqs.length === 1), 'a problem is sent'); await settle(A);
  const r = srvA.reqs[0]; assert.equal(r.method, 'POST'); assert.equal(r.path, '/'); assert.match(r.headers['content-type'], /json/); const b = JSON.parse(r.body); assert.equal(b.topic, TOPIC); assert.equal(b.title, 'OpenTick: Backup failed'); assert.equal(b.priority, 4);
  assert.ok(!b.message.includes('disk full'), 'the reason is not sent unless the person allowed it'); assert.equal(queued(A).length, 0, 'sent: gone from the queue'); assert.equal(J(A.nfCfg().hist.at(-1)).ok, true);
  // the same event again is not repeated; a different one is
  srvA.reqs.length = 0; A.nfEmit('backup-failed', { key: 'd' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'same event inside an hour: not again'); A.nfEmit('sync-failed', { key: 'e' }); assert.ok(await wait(() => srvA.reqs.length === 1)); await settle(A);
  clock.t += H + MIN; A.nfEmit('backup-failed', { key: 'd' }); assert.ok(await wait(() => srvA.reqs.length === 2), 'an hour later it is news again'); await settle(A);
  // details only when allowed
  A.nfPut(x => { x.details = true; }); clock.t += 2 * H; srvA.reqs.length = 0; A.nfEmit('backup-failed', { key: 'f', detail: 'disk full' }); assert.ok(await wait(() => srvA.reqs.length === 1)); await settle(A); assert.match(JSON.parse(srvA.reqs[0].body).message, /disk full/);
  // per-event switch
  A.nfPut(x => { x.events['sync-failed'] = false; }); clock.t += 2 * H; srvA.reqs.length = 0; A.nfEmit('sync-failed', { key: 'g' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'an event switched off is not sent');
  // only-problems off + switch on: good news is sent
  A.nfPut(x => { x.only = false; x.events['backup-ok'] = true; }); A.nfEmit('backup-ok', { key: 'h' }); assert.ok(await wait(() => srvA.reqs.length === 1)); await settle(A); assert.equal(JSON.parse(srvA.reqs[0].body).priority, 2);
  // the test message ignores the switches
  A.nfPut(x => { x.on = false; }); srvA.reqs.length = 0; const t = await A.nfTest(c.id); assert.equal(t.ok, true, t.msg); assert.equal(srvA.reqs.length, 1); assert.equal(JSON.parse(srvA.reqs[0].body).title, 'OpenTick: test notification'); assert.equal(A.nfCfg().channels[0].testOk, true);
  srvA.reqs.length = 0; A.nfEmit('backup-failed', { key: 'zzz' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'and it did not turn the feature on');
}

/* ---------- 4. every kind, over the wire; logins ---------- */
{
  const A = mk(); srvA.reqs.length = 0;
  const n = chan({ auth: 'bearer', tags: 'warning' }), g = chan({ kind: 'gotify', name: 'g' }), a = chan({ kind: 'apprise', name: 'a', auth: 'basic', user: 'me' }), w = chan({ kind: 'webhook', name: 'w', auth: 'bearer', preset: 'slack' });
  await setup(A, [[n, { topic: TOPIC, token: TOKEN }], [g, { token: TOKEN }], [a, { key: 'cfg1', pass: PASS }], [w, { url: srvA.url + '/hook/AAA-secret-hook-key', token: TOKEN }]]);
  for (const c of [n, g, a, w]) { const r = await A.nfTest(c.id); assert.equal(r.ok, true, c.kind + ': ' + r.msg); }
  const by = p => srvA.reqs.find(r => r.path === p || r.path.startsWith(p));
  assert.equal(JSON.parse(by('/').body).topic, TOPIC); assert.equal(by('/').headers.authorization, 'Bearer ' + TOKEN);
  assert.equal(by('/message').headers['x-gotify-key'], TOKEN); assert.equal(by('/notify/cfg1').headers.authorization, 'Basic ' + Buffer.from('me:' + PASS).toString('base64')); assert.match(JSON.parse(by('/hook/').body).text, /test notification/); assert.equal(by('/hook/').headers.authorization, 'Bearer ' + TOKEN);
  // a refused login / unknown topic / rate limit say what happened, without the secret
  for (const [st, re] of [[401, /refused the login \(401\)/], [403, /refused the login \(403\)/], [404, /address or topic \(404\)/], [429, /slow down \(429\)/], [500, /answered 500/]]) { srvA.status = st; const r = await A.nfTest(n.id); assert.equal(r.ok, false); assert.match(r.msg, re); assert.ok(!r.msg.includes(TOKEN) && !r.msg.includes(TOPIC)); } srvA.status = 200;
  const dead = await mock(); const url = dead.url; await new Promise(r => dead.server.close(r)); await A.credPut('nf-' + g.id, { token: TOKEN }); A.nfPut(x => { x.channels.find(c => c.id === g.id).server = url; }); A.ev('NF.sec = {}; 0');
  const r = await A.nfTest(g.id); assert.equal(r.ok, false); assert.match(r.msg, /Could not reach the service/); assert.ok(!r.msg.includes(TOKEN));
  // a plain-http address on the open internet is refused before anything is sent
  A.nfPut(x => { x.channels.find(c => c.id === g.id).server = 'http://gotify.example.com'; }); srvB.reqs.length = 0; const r2 = await A.nfTest(g.id); assert.equal(r2.ok, false); assert.match(r2.msg, /not encrypted/);
  // not fully set up
  const e = chan({ id: 'emptych1' }); A.nfPut(x => { x.channels.push(e); }); const r3 = await A.nfTest(e.id); assert.equal(r3.ok, false); assert.match(r3.msg, /not saved|not fully|missing/i);
}

/* ---------- 5. where the secrets are, and where they are not ---------- */
{
  const A = mk(); const c = chan({ auth: 'bearer' }); await setup(A, [[c, { topic: TOPIC, token: TOKEN }]]); srvA.reqs.length = 0;
  A.nfEmit('backup-failed', { key: 'secret-check', detail: TOPIC }); assert.ok(await wait(() => srvA.reqs.length === 1)); await settle(A);
  const cfgText = A.store['opentick.notify.v1']; assert.ok(cfgText && !cfgText.includes(TOPIC) && !cfgText.includes(TOKEN), 'the settings hold neither the topic nor the token'); assert.ok(cfgText.includes(srvA.url), 'the server address is a plain, device-local setting');
  assert.ok(A.nfCfg().channels[0].store === '' || ['os', 'local'].includes(A.nfCfg().channels[0].store));
  const credKey = 'opentick.cred.nf-' + c.id; assert.ok(A.store[credKey] && !A.store[credKey].includes(TOPIC) && !A.store[credKey].includes(TOKEN), 'the credential entry is not readable'); assert.equal((await A.credGet('nf-' + c.id)).topic, TOPIC, 'and the app opens it');
  const others = Object.entries(A.store).filter(([k]) => k !== credKey); for (const [k, v] of others) assert.ok(!String(v).includes(TOPIC) && !String(v).includes(TOKEN), `not in ${k}`);
  assert.ok(!A.exportBody().includes(TOPIC) && !A.exportBody().includes(TOKEN), 'not in an export'); assert.ok(!JSON.stringify(A.S).includes(TOPIC) && !JSON.stringify(A.S).includes(TOKEN), 'not in the data that is synced and backed up');
  const log = A.ev("LG.q.join('\\n')") + (await A.lgReadAll()); assert.ok(!log.includes(TOPIC) && !log.includes(TOKEN), 'not in the log'); assert.ok(!log.includes(srvA.url), 'nor the server address');
  const rep = A.diagText(await A.diagCollect({ identifiers: false })); assert.ok(!rep.includes(TOPIC) && !rep.includes(TOKEN) && !rep.includes(srvA.url), 'not in a diagnostics report'); assert.match(rep, /Notifications to other apps\s*:?\s*on/);
  const ids = A.diagText(await A.diagCollect({ identifiers: true })); assert.ok(!ids.includes(TOPIC) && !ids.includes(TOKEN), 'not even when identifiers are asked for'); assert.ok(ids.includes('127.0.0.1'), 'the host is shown only when identifiers are asked for');
  const dg = A.nfDiag(false).map(r => r.join(' ')).join('\n'); assert.ok(!dg.includes('127.0.0.1'));
  // an error that quotes the address does not leak it into the history either
  assert.ok(!JSON.stringify(A.nfCfg().hist).includes(TOPIC));
}

/* ---------- 6. quiet hours: hold, then one digest ---------- */
{
  const A = mk(); const c = chan(); await setup(A, [[c, { topic: TOPIC }]], { quiet: { on: true, from: '22:00', to: '07:00' } }); srvA.reqs.length = 0;
  clock.t = new Date(2026, 9, 9, 23, 30).getTime();
  A.nfEmit('backup-failed', { key: 'q1' }); A.nfEmit('sync-failed', { key: 'q2' }); A.nfEmit('restore-failed', { key: 'q3' }); await settle(A); assert.equal(srvA.reqs.length, 0, 'held during quiet hours');
  const q = queued(A); assert.equal(q.length, 3, 'all three waited'); const end = new Date(2026, 9, 10, 7, 0).getTime(); assert.ok(q.every(x => x.next === end), 'until the quiet hours end');
  clock.t = end + MIN; await A.nfPump(); await settle(A); assert.equal(srvA.reqs.length, 1, 'one message, not three'); const b = JSON.parse(srvA.reqs[0].body); assert.equal(b.title, 'OpenTick: 3 updates'); assert.match(b.message, /Backup failed/); assert.match(b.message, /Sync stopped/); assert.match(b.message, /Restore test failed/); assert.equal(b.priority, 4);
  assert.equal(queued(A).length, 0);
  // a single held message is sent as itself
  clock.t = new Date(2026, 9, 10, 23, 0).getTime() + D; A.nfEmit('backup-failed', { key: 'q9' }); await settle(A); srvA.reqs.length = 0; clock.t += 9 * H; await A.nfPump(); await settle(A); assert.equal(srvA.reqs.length, 1); assert.equal(JSON.parse(srvA.reqs[0].body).title, 'OpenTick: Backup failed');
}

/* ---------- 7. retry with growing waits, then give up; one service down while another works ---------- */
{
  const A = mk(); const c = chan({ name: 'down' }), c2 = chan({ kind: 'gotify', name: 'up', server: srvB.url }); await setup(A, [[c, { topic: TOPIC }], [c2, { token: TOKEN }]]); srvA.reqs.length = 0; srvB.reqs.length = 0; srvA.status = 500; clock.t = new Date(2026, 9, 12, 12, 0).getTime();
  A.nfEmit('backup-failed', { key: 'r1' }); assert.ok(await wait(() => srvA.reqs.length === 1)); await settle(A);
  assert.equal(srvB.reqs.length, 1, 'the working service got it at once'); let q = queued(A); assert.equal(q.length, 1, 'kept for the one that is down'); assert.deepEqual(q[0].done, [c2.id]); assert.equal(q[0].tries, 1); assert.equal(q[0].next, clock.t + MIN);
  await A.nfPump(); await settle(A); assert.equal(srvA.reqs.length, 1, 'not before its time');
  const waits = [MIN]; for (let tries = 2; tries <= 5; tries++) { clock.t = queued(A)[0].next; await A.nfPump(); await settle(A); q = queued(A); assert.equal(q[0].tries, tries); waits.push(q[0].next - clock.t); }
  assert.deepEqual(waits.map(w => w / MIN), [1, 2, 4, 8, 16], 'growing waits'); assert.equal(srvA.reqs.length, 5); assert.equal(srvB.reqs.length, 1, 'the service that worked is not sent the same message again');
  clock.t = queued(A)[0].next; await A.nfPump(); await settle(A); assert.equal(srvA.reqs.length, 6); assert.equal(queued(A).length, 0, 'given up after six tries'); assert.ok(A.nfCfg().hist.some(h => /Given up/.test(h.msg)), 'and the history says so');
  assert.ok(A.nfDiag(false).find(r => r[0] === 'notifyFails')[2] >= '6');
  // it recovers: the service is back, the next event goes through
  srvA.status = 200; clock.t += 2 * H; A.nfEmit('backup-failed', { key: 'r2' }); assert.ok(await wait(() => srvA.reqs.length === 7)); await settle(A); assert.equal(queued(A).length, 0);
  // locked / secret missing: kept, not lost, and nothing is sent
  const B = mk(); const c3 = chan(); await setup(B, [[c3, { topic: TOPIC }]]); delete B.store['opentick.cred.nf-' + c3.id]; B.ev('NF.sec = {}; 0'); srvA.reqs.length = 0; B.nfEmit('backup-failed', { key: 'l1' }); await settle(B); assert.equal(srvA.reqs.length, 0); assert.equal(queued(B).length, 1, 'waits until the login can be read again');
  // turning it off drops what was waiting
  B.nfPut(x => { x.on = false; }); await B.nfPump(); assert.equal(queued(B).length, 0);
}

/* ---------- 8. a real backup failure reaches the service ---------- */
{
  const dav = await davServer({ dirs: ['/dav'] }), A = mk(), c = chan(); await setup(A, [[c, { topic: TOPIC }]]); srvA.reqs.length = 0; A.S.tasks.push(A.newTask({ title: 'x' })); A.flush();
  const form = o => { for (const [k, v] of Object.entries(o)) A.bksChange({ dataset: { bks: k, kind: 'webdav' }, value: v }); };
  form({ url: dav.url(), user: 'me', folder: 'OpenTick backups', pass: 'secret' }); assert.equal(await A.bksSave('webdav'), true, A.BKS.note);
  A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'webdav' }, null); A.bksChange({ dataset: { bks: 'plainok', kind: 'webdav' }, checked: true });
  let r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); await settle(A); assert.equal(srvA.reqs.length, 0, 'a good backup says nothing by default');
  clock.t += D; dav.getHook = p => (/opentick-backup/.test(p) ? { body: 'garbage' } : null); r = await A.backupRun({ manual: true }); assert.equal(r.ok, false);
  assert.ok(await wait(() => srvA.reqs.length >= 1)); await settle(A); const b = JSON.parse(srvA.reqs.at(-1).body); assert.equal(b.title, 'OpenTick: Backup failed'); assert.ok(!JSON.stringify(b).includes('garbage') && !JSON.stringify(b).includes('did not match'), 'no reason without permission');
  dav.getHook = null; A.nfPut(x => { x.only = false; x.events['backup-ok'] = true; x.events['restore-ok'] = true; }); clock.t += D; srvA.reqs.length = 0; r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); assert.ok(await wait(() => srvA.reqs.length >= 1)); await settle(A);
  assert.ok(srvA.reqs.some(q => JSON.parse(q.body).title === 'OpenTick: Backup made'), 'a good backup, when asked for'); const rt = await A.backupRestoreTest({}); assert.equal(rt.ok, true, rt.msg); assert.ok(await wait(() => srvA.reqs.some(q => JSON.parse(q.body).title === 'OpenTick: Restore verified'))); await settle(A);
  dav.server.close();
}

/* ---------- 9. every event is emitted somewhere, and the settings page can be built ---------- */
{
  const src = fs.readdirSync('src/js').filter(f => f !== 'notify.js').map(f => fs.readFileSync('src/js/' + f, 'utf8')).join('\n'), A = mk();
  for (const e of A.NF_EVENTS) assert.ok(src.includes(`'${e.id}'`), `${e.id} is emitted somewhere`);
  assert.ok(/nfBoot\(\)/.test(fs.readFileSync('src/js/main.js', 'utf8')), 'start-up finishes what is waiting'); assert.ok(!/setInterval\([^)]*nf/.test(fs.readFileSync('src/js/notify.js', 'utf8')), 'no timer that polls');
  const html = A.nfHtml(); assert.match(html, /Send notifications/); assert.match(html, /Only tell me about problems/); assert.match(html, /Quiet hours/); assert.ok(!/<script/i.test(html));
  const c = chan({ name: '<img src=x onerror=alert(1)>' }); await setup(A, [[c, { topic: TOPIC }]]); A.NF.sec[c.id] = { topic: TOPIC }; const h2 = A.nfHtml(); assert.ok(!h2.includes('<img src=x'), 'a name is escaped'); assert.ok(h2.includes('Send test notification'));
  assert.ok(!h2.includes(TOKEN));
}

srvA.server.close(); srvB.server.close();
console.log('notification tests passed (defaults, request per kind, opt-in, logins, secrets kept apart, repeat guard, switches, quiet hours + digest, backoff + give-up, one service down, real backup events)');
