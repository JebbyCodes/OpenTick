// The optional library account (0.10.1), inside this repository and with no other repository needed: a small stand-in for the library service checks every signature
// with Node's own crypto (an implementation independent of the app's), and the tests look at what the app sends, when, and what it keeps.
// (The real service and the app together are tested in the OpenTick-Packs repository; a real browser in test/browser/test_libaccount.py.)
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify, randomBytes } from 'node:crypto';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { readFileSync } from 'node:fs';

const J = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), q = JSON.stringify;
const SERVICE = 'https://lib.test', LIBRARY = 'https://jebbycodes.github.io/OpenTick-Packs/index.json';
const b64u = s => Buffer.from(s, 'base64url');
clock.t = Date.UTC(2026, 11, 7, 10, 0, 0);

/* ---------- the stand-in service: it checks the same things the real one does ---------- */
const svc = { codes: new Map(), devices: new Map(), nonces: new Set(), installed: [], reports: [], log: [], down: false, skew: 0, forget: false };
const pubOf = jwk => createPublicKey({ key: jwk, format: 'jwk' });
const sigOk = (jwk, msg, sig) => { const raw = b64u(sig); return raw.length === 64 && verify('sha256', Buffer.from(msg), { key: pubOf(jwk), dsaEncoding: 'ieee-p1363' }, raw); };
const reply = (status, body) => new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { 'content-type': 'application/json' } });
function signed(method, path, headers, body) { // -> { device } or a Response
  const h = headers.Authorization || ''; const m = /^OTDevice (dev_[A-Z0-9]+)\.(\d+)\.([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]+)$/.exec(h); if (!m) return reply(401, { error: 'sign in' });
  const [, dev, ts, nonce, sig] = m, d = svc.devices.get(dev); if (!d) return reply(401, { error: 'This device is not linked.' });
  if (Math.abs(Math.floor((clock.t + svc.skew) / 1000) - Number(ts)) > 300) return reply(401, { error: 'The clock on this device is too far off.' });
  if (svc.nonces.has(dev + nonce)) return reply(401, { error: 'replayed' });
  const msg = `${method}\n${path}\n${ts}\n${nonce}\n${createHash('sha256').update(body || '').digest('hex')}`;
  if (!sigOk(d.jwk, msg, sig)) return reply(401, { error: 'bad signature' }); svc.nonces.add(dev + nonce); return { device: dev };
}
const route = async (url, o = {}) => {
  url = String(url); const method = o.method || 'GET', headers = o.headers || {}; svc.log.push({ method, url, headers, body: o.body });
  if (url === LIBRARY) return reply(200, { opentick: 'pack-index', format: 1, updated: '2026-12-01', packs: [], bundles: [], service: SERVICE, usage: SERVICE });
  if (!url.startsWith(SERVICE + '/')) throw new TypeError('the app asked for an address it should not: ' + url);
  if (svc.down) throw new TypeError('offline');
  const path = url.slice(SERVICE.length);
  if (method === 'POST' && path === '/v1/pair/complete') {
    const j = JSON.parse(o.body), ok = svc.codes.get(j.code); if (!ok) return reply(404, { error: 'This code is not valid any more. Ask the website for a new one.' });
    if (!sigOk(j.publicKey, 'pair:' + j.code, j.proof)) return reply(400, { error: 'The proof does not match.' });
    svc.codes.delete(j.code); const id = 'dev_' + randomBytes(10).toString('hex').toUpperCase(); svc.devices.set(id, { jwk: j.publicKey, label: j.label }); return reply(200, { device: id, account: 'acc_X' });
  }
  if (path === '/v1/me/installed' && method === 'PUT') { const r = signed(method, path, headers, o.body); if (r instanceof Response) return r; svc.installed.push(JSON.parse(o.body)); return reply(200, { ok: true }); }
  if (path === '/v1/me/installed' && method === 'DELETE') { const r = signed(method, path, headers, o.body); if (r instanceof Response) return r; svc.installed.push(null); return reply(204); }
  if (path === '/v1/device/self' && method === 'DELETE') { const r = signed(method, path, headers, o.body); if (r instanceof Response) return r; svc.devices.delete(r.device); return reply(204); }
  if (path === '/v1/issues' && method === 'POST') { const j = JSON.parse(o.body); svc.reports.push(j); return j.category === 'security' ? reply(202, { private: true }) : reply(200, { issue: 5 }); }
  if (path === '/v1/install' && method === 'POST') return reply(204);
  return reply(404, {});
};
const code = () => { const c = 'ABCD-' + randomBytes(2).toString('hex').toUpperCase().replace(/[ILOU]/g, '7').replace(/0/g, '9'); svc.codes.set(c, true); return c; };

const mk = (prev = {}) => {
  const store = prev.store || {}, indexedDB = prev.indexedDB || fakeIndexedDB();
  if (!prev.indexedDB) { const set = indexedDB.kv.set.bind(indexedDB.kv); indexedDB.kv.set = (k, v) => set(k, structuredClone(v)); }
  const A = makeApp({ store, indexedDB, fetch: route, version: '0.10.1' }); A.store = store; A.indexedDB = indexedDB;
  A.__run(`globalThis.__said = []; toast = m => __said.push(m)`); A.said = () => J(A.__run('__said')); A.__run('LA.timeout = 5000');
  return A;
};
const fx = n => readFileSync(new URL('./fixtures/packs/' + n + '.json', import.meta.url), 'utf8');
const addPack = (A, n, src = { kind: 'library', code: 'ABCD-EFGH', sha256: 'a'.repeat(64), size: 10 }) => { const r = A.packParse(fx(n)); A.packInstall(r.pack, src); A.flush(); return r.pack; };
const settle = (ms = 25) => new Promise(r => setTimeout(r, ms));
const calls = () => svc.log.filter(r => new URL(r.url).origin === SERVICE);
const link = async (A, name = 'Laptop') => { const c = code(); svc.log.length = 0; const r = await A.__run(`lacctLink({ code: ${q(c)}, site: ${q(SERVICE)}, name: ${q(name)} })`); assert.equal(r.ok, true, r.error); return c; };

/* ---------- 1. nothing is linked: nothing is sent, whatever happens ---------- */
{
  const A = mk(); svc.log.length = 0; assert.equal(A.__run('laCfg()'), null);
  A.__run('lacctChanged()'); await A.__run('lacctPush(true)'); addPack(A, 'garden-journal'); await settle(); assert.deepEqual(svc.log, [], 'not linked: not one request');
  assert.match(A.__run('lacctSettingsHtml()'), /Not linked/); assert.equal(A.store['opentick.libacct.v1'], undefined);
}

/* ---------- 2. linking: public key only, proof verifies (checked by Node's crypto), key cannot be exported, nothing synced ---------- */
{
  const A = mk(), c = await link(A, 'Work\u0000 laptop');
  const sent = calls(); assert.deepEqual(sent.map(r => r.method + ' ' + r.url.slice(SERVICE.length)), ['POST /v1/pair/complete']); assert.equal(svc.log[0].url, LIBRARY, 'the address came from the library\'s own index');
  const body = JSON.parse(sent[0].body); assert.deepEqual(Object.keys(body).sort(), ['code', 'label', 'proof', 'publicKey']); assert.deepEqual(Object.keys(body.publicKey).sort(), ['crv', 'kty', 'x', 'y']); assert.equal(body.label, 'Work laptop (OpenTick 0.10.1)');
  assert.deepEqual(Object.keys(sent[0].headers), ['Content-Type']);
  const key = await A.__run('laKeyGet()'); assert.equal(key.extractable, false); await assert.rejects(() => crypto.subtle.exportKey('jwk', key));
  const cfg = J(A.__run('laCfg()')); assert.equal(cfg.share, false, 'sharing is OFF after linking');
  const all = JSON.stringify([A.buildPayload(), A.snapshot(), J(A.S.settings)]); for (const t of [cfg.device, body.proof, body.publicKey.x, 'libacct']) assert.ok(!all.includes(t), 'not in the data, a sync payload or a backup: ' + t.slice(0, 10));
  assert.match(A.__run('lacctSettingsHtml()'), /Linked/);
  svc.log.length = 0; assert.equal((await A.__run(`lacctLink({ code: ${q(c)}, site: ${q(SERVICE)} })`)).ok, false); assert.deepEqual(svc.log, [], 'already linked: nothing sent');
}

/* ---------- 3. refused before anything is sent ---------- */
{
  const A = mk(), c = code(); svc.log.length = 0;
  const bad = await A.__run(`lacctLink({ code: ${q(c)}, site: 'https://evil.example' })`); assert.equal(bad.ok, false); assert.match(bad.error, /evil\.example/); assert.deepEqual(calls(), [], 'the code was not spent, nothing went to the real service'); assert.ok(!svc.log.some(r => /evil/.test(r.url)), 'nor to the address a link named');
  for (const x of ['', 'ABCD', 'ABCD-EFGH-IJKL', 'UUUU-UUUU', null, 1234, '../etc']) { svc.log.length = 0; assert.equal((await A.__run(`lacctLink({ code: ${q(x)}, site: ${q(SERVICE)} })`)).ok, false); assert.deepEqual(calls(), [], 'not a code, not sent: ' + x); }
  assert.equal(await A.__run('laKeyGet()'), null); assert.equal(A.store['opentick.libacct.v1'], undefined);
  const unknown = await A.__run(`lacctLink({ code: 'ZZZZ-ZZZZ', site: ${q(SERVICE)} })`); assert.equal(unknown.ok, false); assert.equal(await A.__run('laKeyGet()'), null, 'a failed link leaves no key');
  svc.down = true; const off = await A.__run(`lacctLink({ code: ${q(c)}, site: ${q(SERVICE)} })`); svc.down = false; assert.equal(off.ok, false); assert.equal(await A.__run('laKeyGet()'), null);
  assert.equal((await A.__run(`lacctLink({ code: ${q(c)}, site: ${q(SERVICE)} })`)).ok, true, 'and the code still works after those');
}

/* ---------- 4. the link on the web page only offers ---------- */
{
  const A = mk(); A.__run(`globalThis.__offers = []; lacctOffer = g => { __offers.push(g); }`); const u = `opentick://library/pair?code=ABCD-EFGH&site=${encodeURIComponent(SERVICE)}`;
  assert.deepEqual(J(A.__run(`llParse(${q(u)})`)), { pair: { code: 'ABCD-EFGH', site: SERVICE } });
  for (const bad of ['opentick://library/pair', 'opentick://library/pair?code=ABCD-EFGH', `opentick://library/pair?code=UUUU-UUUU&site=${encodeURIComponent(SERVICE)}`, 'opentick://library/pair/x?code=ABCD-EFGH&site=https%3A%2F%2Flib.test']) { const r = J(A.__run(`llParse(${q(bad)})`)); assert.ok(!r || r.bad || typeof r.pair !== 'object', bad); }
  svc.log.length = 0; assert.equal(await A.bridgeHandleUrl(u), true); await settle(); assert.deepEqual(J(A.__run('__offers')), [{ code: 'ABCD-EFGH', site: SERVICE }]); assert.deepEqual(svc.log, [], 'the link sent nothing'); assert.equal(A.store['opentick.libacct.v1'], undefined, 'and linked nothing');
}

/* ---------- 5. the installed list: off until switched on; library packs only; every request verifies independently; replays refused ---------- */
{
  const A = mk(); await link(A); addPack(A, 'garden-journal'); addPack(A, 'study-planner', { kind: 'file' }); addPack(A, 'home-maintenance');
  svc.log.length = 0; A.__run('lacctChanged()'); await A.__run('lacctPush(false)'); assert.deepEqual(calls(), [], 'linked but not sharing: nothing about packs is sent');
  await A.__run('laSetShare(true)'); const puts = calls().filter(r => r.method === 'PUT'); assert.equal(puts.length, 1);
  assert.deepEqual(JSON.parse(puts[0].body), { packs: [{ id: 'garden-journal', version: '1.0.0' }, { id: 'home-maintenance', version: '1.0.0' }], bundles: [] }, 'library packs only: id and version');
  assert.deepEqual(svc.installed.at(-1).packs.map(p => p.id), ['garden-journal', 'home-maintenance'], 'and the stand-in accepted it: its own check of the signature passed');
  const rep = await route(SERVICE + '/v1/me/installed', { method: 'PUT', headers: puts[0].headers, body: puts[0].body }); assert.equal(rep.status, 401, 'a replayed request is refused');
  svc.log.length = 0; await A.__run('lacctPush(false)'); assert.deepEqual(calls(), [], 'nothing changed: nothing sent');
  addPack(A, 'calm-themes'); await A.__run('lacctPush(false)'); assert.deepEqual(JSON.parse(calls().at(-1).body).packs.map(p => p.id), ['calm-themes', 'garden-journal', 'home-maintenance']);
  A.__run('Vault.locked = true'); svc.log.length = 0; await A.__run('lacctPush(true)'); assert.deepEqual(svc.log, [], 'locked (encryption): nothing is read or sent'); A.__run('Vault.locked = false');
  svc.down = true; await A.__run('lacctPush(true)'); svc.down = false; let cfg = J(A.__run('laCfg()')); assert.equal(cfg.sent.ok, false); assert.match(A.__run('lacctSettingsHtml()'), /Could not send/); A.__run('clearTimeout(LA.timer)');
  svc.skew = 20 * 60e3; await A.__run('lacctPush(true)'); svc.skew = 0; assert.match(J(A.__run('laCfg()')).sent.why, /clock/); A.__run('clearTimeout(LA.timer)');
  await A.__run('lacctPush(true)'); assert.equal(J(A.__run('laCfg()')).sent.ok, true, 'recovers');
  svc.log.length = 0; await A.__run('laSetShare(false)'); assert.ok(calls().some(r => r.method === 'DELETE' && r.url.endsWith('/v1/me/installed')), 'switched off: the list at the library is emptied'); assert.equal(svc.installed.at(-1), null);
  svc.log.length = 0; addPack(A, 'study-planner'); A.__run('lacctChanged()'); await A.__run('lacctPush(false)'); assert.deepEqual(calls(), [], 'off: packs changing sends nothing'); A.__run('clearTimeout(LA.timer); clearTimeout(LA.debounce)');
}

/* ---------- 6. the website removed this device: the app lets go of its key ---------- */
{
  const A = mk(); await link(A); await A.__run('laSetShare(true)'); const dev = J(A.__run('laCfg()')).device; svc.devices.delete(dev);
  addPack(A, 'garden-journal'); await A.__run('lacctPush(true)'); assert.equal(A.__run('laCfg()'), null, 'it learns, and unlinks itself'); assert.equal(await A.__run('laKeyGet()'), null); assert.ok(A.said().some(m => /removed from your library account/.test(m)));
}

/* ---------- 7. unlinking; Delete all data unlinks ---------- */
{
  const A = mk(); await link(A); const dev = J(A.__run('laCfg()')).device; svc.log.length = 0; const r = await A.__run('lacctUnlink()'); assert.equal(r.told, true);
  assert.deepEqual(calls().map(x => x.method + ' ' + x.url.slice(SERVICE.length)), ['DELETE /v1/device/self']); assert.ok(!svc.devices.has(dev), 'gone at the service');
  assert.equal(A.__run('laCfg()'), null); assert.equal(await A.__run('laKeyGet()'), null); assert.equal(A.store['opentick.libacct.v1'], undefined);
  const B = mk(); await link(B); svc.down = true; const o = await B.__run('lacctUnlink()'); svc.down = false; assert.equal(o.told, false); assert.equal(B.__run('laCfg()'), null); assert.equal(await B.__run('laKeyGet()'), null, 'offline: the key is deleted anyway');
  const C = mk(); await link(C); const cd = J(C.__run('laCfg()')).device; await C.wipeAll({}); await settle(60); assert.equal(C.__run('laCfg()'), null, 'Delete all data: unlinked'); assert.equal(await C.__run('laKeyGet()'), null); assert.ok(!svc.devices.has(cd), 'and removed at the library');
}

/* ---------- 8. install counts: the opt-in is the "Pack usage counts" switch, once per pack per device, never for a file ---------- */
{
  const A = mk(); svc.log.length = 0; addPack(A, 'garden-journal'); await settle(); assert.deepEqual(calls().filter(r => /install/.test(r.url)), [], 'counting off: nothing');
  const B = mk(); B.__run('pkstSetOn(true)'); await settle(); svc.log.length = 0; addPack(B, 'garden-journal'); addPack(B, 'study-planner', { kind: 'file' }); await settle(60);
  const inst = calls().filter(r => r.url.endsWith('/v1/install')); assert.equal(inst.length, 1); assert.deepEqual(Object.keys(JSON.parse(inst[0].body)).sort(), ['pack', 'token', 'version']);
  svc.log.length = 0; addPack(B, 'garden-journal'); await settle(); assert.deepEqual(calls().filter(r => /install/.test(r.url)), [], 'not twice on one device');
  const D = mk(); await link(D); await D.__run('laSetShare(true)'); svc.log.length = 0; addPack(D, 'home-maintenance'); await settle(60); assert.deepEqual(calls().filter(r => r.url.endsWith('/v1/install')), [], 'linking and sharing are not counting'); D.__run('clearTimeout(LA.timer); clearTimeout(LA.debounce)');
}

/* ---------- 9. Report a problem ---------- */
{
  const A = mk(); const p = { kind: 'pack', id: 'garden-journal', version: '1.0.0', name: 'Garden journal', format: 3, warnings: ['An unknown field was ignored'] }; svc.log.length = 0;
  let r = await A.__run(`lacctSendReport(${q(p)}, { category: 'bug', description: 'The tick box does not save', details: true })`); assert.equal(r.done, true, r.msg); assert.match(r.msg, /public on GitHub as issue #5/);
  assert.deepEqual(svc.reports.at(-1), { kind: 'pack', id: 'garden-journal', version: '1.0.0', category: 'bug', description: 'The tick box does not save', diagnostics: { app: '0.10.1', platform: 'web', format: 3, warnings: ['An unknown field was ignored'] } });
  assert.ok(!Object.keys(calls().at(-1).headers).some(k => /^(authorization|cookie)$/i.test(k)), 'anonymous');
  r = await A.__run(`lacctSendReport(${q({ ...p, id: 'study-planner' })}, { category: 'docs', description: '', details: false })`); assert.deepEqual(svc.reports.at(-1), { kind: 'pack', id: 'study-planner', version: '1.0.0', category: 'docs' }, 'no details, none sent');
  r = await A.__run(`lacctSendReport(${q(p)}, { category: 'security', description: 'x', details: true })`); assert.match(r.msg, /kept private/);
  r = await A.__run(`lacctSendReport(${q(p)}, { category: '<script>', description: 'y'.repeat(5000), details: false })`); assert.equal(svc.reports.at(-1).category, 'other'); assert.equal(svc.reports.at(-1).description.length, 2000);
  svc.log.length = 0; r = await A.__run(`lacctSendReport({ kind: 'pack', id: '../../x' }, { category: 'bug' })`); assert.equal(r.bad, true); assert.deepEqual(svc.log, []);
  svc.down = true; r = await A.__run(`lacctSendReport(${q(p)}, { category: 'broken', description: 'down', details: true })`); svc.down = false; assert.equal(r.bad, true); assert.match(r.msg, /could not be reached/);
}

/* ---------- 10. the diagnostic log (most detailed level) holds no secret and nothing the person wrote ---------- */
{
  const A = mk(); A.__run(`lgSetCfg({ level: 'trace' })`); const NAME = 'PRIVATE-device-name-31f7', WORDS = 'PRIVATE-report-words-77ac';
  await link(A, NAME); const pc = JSON.parse(svc.log.find(r => r.url.endsWith('pair/complete')).body); addPack(A, 'garden-journal'); await A.__run('laSetShare(true)'); const auth = calls().find(r => r.method === 'PUT').headers.Authorization;
  await A.__run(`lacctSendReport({ kind: 'pack', id: 'garden-journal', version: '1.0.0' }, { category: 'bug', description: ${q(WORDS)}, details: true })`);
  const cfg = J(A.__run('laCfg()')); svc.down = true; await A.__run('lacctPush(true)'); svc.down = false; A.__run('clearTimeout(LA.timer)'); await A.__run('lacctUnlink()');
  const text = await A.__run('lgReadAll()'); assert.match(text, /library/); assert.match(text, /device linked/); assert.match(text, /unlink/i);
  for (const bad of [auth, auth.split('.').pop(), pc.proof, pc.publicKey.x, pc.publicKey.y, NAME, WORDS, cfg.device, 'OTDevice', 'Authorization']) assert.ok(bad.length > 3 && !text.includes(bad), 'not in the log: ' + bad.slice(0, 14));
}

console.log('library account: ok');
process.exit(0);
