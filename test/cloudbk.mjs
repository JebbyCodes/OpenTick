// Cloud backups (0.10.1): OAuth 2.0 + PKCE against local mock services, the three providers' file APIs, encryption before upload, token storage and refresh,
// interruption handling, and that no token ever reaches the data, an export, sync or a pack. A live sign-in with each service needs a registered client ID, which
// this test cannot have: the protocol and failure handling are what is proven here.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { makeApp, fakeIndexedDB, clock, quiet } from './harness.mjs';
import { cloudServer } from './cloud-mock.mjs';
const PASS = 'correct horse battery staple', srv = await cloudServer(), J = o => JSON.parse(JSON.stringify(o)), D = 86400e3;
const idle = A => quiet(() => A.BK.busy, 'the backup to finish');
const opened = [];
const mk = (prev, o = {}) => {
  const store = prev ? prev.store : {}, indexedDB = prev ? prev.indexedDB : fakeIndexedDB(), A = makeApp({ store, indexedDB }); A.indexedDB = indexedDB; srv.endpoints(A);
  A.__mock('openExternal', u => { opened.push(u); }); 
  A.ev(`globalThis.location = { protocol: 'https:', origin: 'https://opentick.example', pathname: '/app/', search: '', hash: '', assign(u) { globalThis.__assigned = u; } }; globalThis.history = { replaceState(a, b, c) { globalThis.__hist = c; } };`);
  if (o.app) { A.calls = []; A.win.__TAURI__ = { core: { invoke: async (c, a) => { A.calls.push([c, a]); return []; } } }; }
  return A;
};
const addTask = (A, title, body) => { A.S.tasks.push(A.newTask({ title, ...(body ? { notes: body } : {}) })); A.flush(); };
const cid = (A, id, v = 'test-client-' + id) => { A.bkPut({ dest: id, on: true }); A.cloudChange({ dataset: { cl: 'cid' }, value: v }, null); };
const connect = async (A, id) => { // what the person does: press Connect, sign in elsewhere, come back
  cid(A, id); opened.length = 0; A.ev('globalThis.__assigned = null'); const r = await A.BK_DEST[id].pick(true); assert.equal(r, 'pending', 'Connect opens the sign-in and waits');
  const url = opened.at(-1) || A.ev('globalThis.__assigned'); assert.ok(url, 'the sign-in address was opened'); const { code, state } = srv.authorise(id, url); const f = await A.oaFinish({ code, state }); assert.equal(f.ok, true, f.error); return { url, code, state };
};
const go = async (A, id) => { opened.length = 0; A.ev('globalThis.__assigned = null'); const r = await A.BK_DEST[id].pick(true); assert.equal(r, 'pending'); return opened.at(-1) || A.ev('globalThis.__assigned'); };
const files = id => [...srv.files[id].values()];
const names = id => files(id).map(f => f.name).sort();
const OURS = /^opentick-backup-\d{4}-\d{2}-\d{2}_\d{6}(-encrypted)?\.json$/;

/* ---------- 1. what each platform can do, said plainly ---------- */
{
  const F = mk(); F.ev("globalThis.location = { protocol: 'file:' }"); for (const id of ['gdrive', 'onedrive', 'dropbox']) { const s = F.clSupport(id); assert.equal(s.ok, false); assert.match(s.why, /web address \(https\)/, id + ': opened from a file, sign-in cannot return'); }
  const W = mk(); for (const id of ['gdrive', 'onedrive', 'dropbox']) { const s = W.clSupport(id); assert.equal(s.ok, false); assert.equal(s.setup, true, id + ': no client ID is built in, and none is invented'); assert.match(s.why, /CLOUD-BACKUPS\.md/); }
  cid(W, 'dropbox'); assert.equal(W.clSupport('dropbox').ok, true, 'a client ID the person pasted makes it work'); assert.equal(W.clRedirect('dropbox'), 'https://opentick.example/app/', 'the page itself is the return address on the web');
  const A = mk(null, { app: true }); cid(A, 'gdrive'); const g = A.clSupport('gdrive'); assert.equal(g.ok, false); assert.match(g.why, /only lets a website sign in this way/, 'Google cannot return to an installed app: stated, not faked'); cid(A, 'dropbox'); assert.equal(A.clSupport('dropbox').ok, true); assert.equal(A.clRedirect('dropbox'), 'opentick://oauth/dropbox'); cid(A, 'onedrive'); assert.equal(A.clRedirect('onedrive'), 'opentick://oauth/onedrive');
  assert.match(A.BK_DEST.gdrive.settingsHtml(A.bkCfg()), /only lets a website/); assert.match(W.BK_DEST.onedrive.settingsHtml(W.bkCfg()), /disabled/, 'Connect is disabled when it cannot work');
  const src = A.ev('[CL_P, OTMETA.oauth || null]'); assert.equal(src[1], null, 'no client ID is shipped in the source');
}

/* ---------- 2. PKCE, state, and what is in the address ---------- */
{
  const A = mk(); cid(A, 'dropbox'); const { url, state, challenge } = await A.oaStart('dropbox'), u = new URL(url), q = u.searchParams;
  assert.equal(u.origin + u.pathname, 'https://www.dropbox.com/oauth2/authorize'); assert.equal(q.get('response_type'), 'code'); assert.equal(q.get('client_id'), 'test-client-dropbox'); assert.equal(q.get('code_challenge_method'), 'S256'); assert.equal(q.get('redirect_uri'), 'https://opentick.example/app/'); assert.equal(q.get('token_access_type'), 'offline'); assert.match(q.get('scope'), /files\.content\.write/);
  assert.ok(q.get('state').length >= 30, 'an unguessable state'); assert.equal(q.get('state'), state); assert.ok(!url.includes('client_secret'), 'no secret in the address');
  const pend = JSON.parse(A.store['opentick.cloud.pending']); assert.ok(pend.verifier.length >= 43, 'a long verifier'); assert.equal(crypto.createHash('sha256').update(pend.verifier).digest('base64url'), q.get('code_challenge'), 'the challenge is S256 of the verifier'); assert.ok(!url.includes(pend.verifier), 'the verifier never leaves the device until the token call');
  const again = await A.oaStart('dropbox'); assert.notEqual(again.state, state, 'every attempt is different');
  // Google: its auth call asks for offline access and consent, and only the narrow scope
  cid(A, 'gdrive'); const g = new URL((await A.oaStart('gdrive')).url).searchParams; assert.equal(g.get('scope'), 'https://www.googleapis.com/auth/drive.file', 'only files OpenTick made'); assert.equal(g.get('access_type'), 'offline');
  cid(A, 'onedrive'); assert.equal(new URL((await A.oaStart('onedrive')).url).searchParams.get('scope'), 'Files.ReadWrite.AppFolder offline_access', 'one app folder, not the whole drive');
}

/* ---------- 3. finishing a sign-in: forged, reused, late, refused, tampered ---------- */
{
  const A = mk(); cid(A, 'dropbox'); const { code, state } = srv.authorise('dropbox', await go(A, 'dropbox'));
  assert.equal((await A.oaFinish({ code, state: 'forged-state' })).ignored, true, 'a made-up state is ignored'); assert.equal(A.CL.tok.dropbox, undefined); assert.ok(A.store['opentick.cloud.pending'], 'and the real attempt is still waiting');
  assert.equal(A.oaHandleUrl(`opentick://oauth/dropbox?code=${code}&state=forged`), true, 'a forged link is consumed without effect'); await idle(A); assert.equal(A.CL.tok.dropbox, undefined);
  assert.equal(A.oaHandleUrl('opentick://x-callback-url/tasks.list'), false, 'other links still go to the Bridge'); assert.equal(await A.bridgeHandleUrl('opentick://oauth/dropbox?state=zzz'), true);
  const ok = await A.oaFinish({ code, state }); assert.equal(ok.ok, true, ok.error); assert.ok(A.CL.tok.dropbox.access && A.CL.tok.dropbox.refresh); assert.equal(A.store['opentick.cloud.pending'], undefined, 'the attempt is used up');
  assert.equal((await A.oaFinish({ code, state })).ignored, true, 'the same answer cannot be replayed');
  // late
  cid(A, 'onedrive'); const l = srv.authorise('onedrive', await go(A, 'onedrive')); clock.t += 11 * 60e3; const late = await A.oaFinish(l); assert.equal(late.ok, false); assert.match(late.error, /took too long/); assert.equal(A.CL.tok.onedrive, undefined);
  // refused by the person, or an error from the service
  const d = srv.authorise('onedrive', await go(A, 'onedrive')); assert.match((await A.oaFinish({ state: d.state, error: 'access_denied' })).error, /did not allow/);
  const e = srv.authorise('onedrive', await go(A, 'onedrive')); assert.match((await A.oaFinish({ state: e.state, error: 'server_error', error_description: 'try later' })).error, /try later/);
  // a verifier that does not match the challenge (an attacker who got only the code): the service refuses
  const t = srv.authorise('onedrive', await go(A, 'onedrive')); const pend = JSON.parse(A.store['opentick.cloud.pending']); pend.verifier = 'x'.repeat(50); A.store['opentick.cloud.pending'] = JSON.stringify(pend);
  const bad = await A.oaFinish(t); assert.equal(bad.ok, false); assert.match(bad.error, /PKCE verification failed/, 'PKCE is what the service checks'); assert.equal(A.CL.tok.onedrive, undefined, 'nothing is stored');
}

/* ---------- 4. each service: an encrypted backup goes up, comes back, is pruned ---------- */
for (const [id, app] of [['gdrive', false], ['onedrive', true], ['dropbox', true]]) {
  const A = mk(null, { app }), label = A.CL_P[id].label + ': ';
  addTask(A, 'Buy milk'); await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain();
  if (id === 'gdrive') { cid(A, id); const { url, ...rest } = {}; opened.length = 0; await A.BK_DEST.gdrive.pick(true); const au = A.ev('globalThis.__assigned'); const g = srv.authorise('gdrive', au); const miss = await A.oaFinish(g); assert.equal(miss.ok, false, 'Google: the token call without the client secret is refused'); assert.match(miss.error, /client_secret/); A.cloudChange({ dataset: { cl: 'secret' }, value: srv.secret }, null); assert.ok(A.CL.tok.gdrive.secret); assert.ok(!A.store['opentick.cloud.v1'].includes(srv.secret), 'the secret is kept with the tokens, not with the names'); }
  await connect(A, id); assert.equal(A.BK_DEST[id].connected(), true);
  A.bkPut({ last: 0, next: 0 }); const r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, label + (r.error || '')); const got = names(id).filter(n => OURS.test(n)); assert.equal(got.length, 1, label + 'one file'); assert.match(got[0], /-encrypted\.json$/);
  const raw = files(id).find(f => OURS.test(f.name)).body.toString('utf8'); assert.ok(!raw.includes('Buy milk'), label + 'the service stores nothing readable'); assert.equal(JSON.parse(raw).enc, 1);
  const list = await A.BK_DEST[id].list(); assert.equal(list.length, 1); const back = await A.backupParse(await A.BK_DEST[id].get(list[0])); assert.ok(back.tasks.some(t => t.title === 'Buy milk'), label + 'and it comes back and opens');
  assert.equal(A.bkLocal().sealed, true); assert.equal(A.bkLocal().size, raw.length);
  { const rt = await A.backupRestoreTest({}); assert.equal(rt.ok, true, label + 'a restore test finds the file by the id the service gave it: ' + rt.msg); assert.match(rt.msg, /can be restored/); } // (0.12.0: it used to look a file up by name, which these services cannot do)
  // retention through the provider: only ours, newest kept
  for (let i = 0; i < 12; i++) { const fid = 'seed' + i; srv.files[id].set(fid, { name: A.backupName(Date.UTC(2026, 0, 1 + i, 3), true), body: Buffer.from('{}') }); } srv.files[id].set('seedx', { name: 'notes.txt', body: Buffer.from('mine') });
  A.backupSettingsChange({ dataset: { bk: 'keep' }, value: '10' }, null); clock.t += D; addTask(A, 'later'); const r2 = await A.backupRun({ manual: true }); assert.equal(r2.ok, true, label + (r2.error || '')); const left = names(id); assert.equal(left.filter(n => OURS.test(n)).length, 10, label + 'only the newest 10 of ours remain'); assert.ok(left.includes('notes.txt'), label + 'a file that is not ours is never deleted');
  assert.ok(!left.includes(A.backupName(Date.UTC(2026, 0, 1, 3), true)), label + 'the oldest went');
  // an interrupted or refused upload leaves nothing, and does not prune
  const before = names(id).slice(); clock.t += D; addTask(A, 'broken ' + id);
  srv.fail = { kind: 'drop', once: true }; const d = await A.backupRun({ manual: true }); assert.equal(d.ok, false); assert.deepEqual(names(id), before, label + 'a dropped connection leaves no file');
  srv.fail = { kind: 'quota', once: true }; const q = await A.backupRun({ manual: true }); assert.equal(q.ok, false); assert.match(q.error, /out of space/, label + 'a full account is said plainly'); assert.deepEqual(names(id), before);
  srv.fail = { kind: 'short', once: true }; const s = await A.backupRun({ manual: true }); assert.equal(s.ok, false); assert.match(s.error, /not the size expected/, label + 'a file stored wrongly is caught'); assert.deepEqual(names(id), before, label + 'and removed again');
  assert.ok(A.bkLocal().err.length > 0 && A.bkLocal().last > 0); const ok = await A.backupRun({ manual: true }); assert.equal(ok.ok, true, label + 'recovers'); assert.equal(A.bkLocal().err, '');
}
// OneDrive: a big file goes through an upload session (the file appears only when it is complete)
{
  const A = mk(null, { app: true }); addTask(A, 'big', crypto.randomBytes(2.6 * 1048576).toString('hex')); await connect(A, 'onedrive'); A.cloudChange({ dataset: { cl: 'plainok', checked: true }, checked: true }, null); const r = await A.backupRun({ manual: true });
  assert.equal(r.ok, true, r.error); assert.ok(srv.calls.some(c => c.startsWith('PUT /od-upload/')), 'over 3.5 MB: an upload session'); assert.equal(files('onedrive').find(f => f.name === A.bkLocal().file).body.length, A.bkLocal().size);
}

/* ---------- 5. never uploaded readable by accident ---------- */
{
  const A = mk(null, { app: true }); addTask(A, 'Plain secret'); await connect(A, 'dropbox'); const n = names('dropbox').length;
  assert.match(A.BK_DEST.dropbox.settingsHtml(A.bkCfg()), /readable by Dropbox/, 'with encryption off the page says so'); const r = await A.backupRun({ manual: true }); assert.equal(r.ok, false); assert.match(r.error, /encrypted before they leave your device/); assert.equal(names('dropbox').length, n, 'nothing was uploaded');
  A.cloudChange({ dataset: { cl: 'plainok' }, checked: true }, null); assert.equal(A.bkLocal().plainOk, true); const r2 = await A.backupRun({ manual: true }); assert.equal(r2.ok, true, 'only after the person says so'); assert.ok(files('dropbox').some(f => f.body.toString().includes('Plain secret')));
  await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain(); clock.t += D; addTask(A, 'now sealed'); const r3 = await A.backupRun({ manual: true }); assert.equal(r3.ok, true); assert.ok(!files('dropbox').filter(f => /-encrypted/.test(f.name)).some(f => f.body.toString().includes('now sealed')), 'once encryption is on the files are sealed again');
}

/* ---------- 6. tokens: refresh, rotation, revocation ---------- */
{
  const A = mk(null, { app: true }); addTask(A, 'x'); await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain(); await connect(A, 'dropbox');
  A.CL.tok.dropbox.exp = 0; const before = srv.refreshCalls; await Promise.all([A.BK_DEST.dropbox.list(), A.BK_DEST.dropbox.list(), A.BK_DEST.dropbox.list()]); assert.equal(srv.refreshCalls, before + 1, 'three calls at once make ONE refresh');
  srv.invalidAccess.add(A.CL.tok.dropbox.access); const b2 = srv.refreshCalls; await A.BK_DEST.dropbox.list(); assert.equal(srv.refreshCalls, b2 + 1, 'a token the service no longer accepts is refreshed once and the call repeated');
  const O = mk(null, { app: true }); addTask(O, 'x'); await O.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await O.vDrain(); await connect(O, 'onedrive'); const r1 = O.CL.tok.onedrive.refresh; O.CL.tok.onedrive.exp = 0; await O.BK_DEST.onedrive.list(); const r2 = O.CL.tok.onedrive.refresh; assert.notEqual(r2, r1, 'Microsoft rotates the refresh token: the new one is kept'); O.CL.tok.onedrive.exp = 0; await O.BK_DEST.onedrive.list(); assert.notEqual(O.CL.tok.onedrive.refresh, r2, 'and it keeps working (the stored one was the valid one)');
  // revoked at the service: reported, with a way back, not retried every minute
  srv.revokedRefresh.add(A.CL.tok.dropbox.refresh); A.CL.tok.dropbox.exp = 0; clock.t += D; addTask(A, 'after revoke'); const before2 = names('dropbox').length; const r = await A.backupRun({}); assert.equal(r.ok, false); assert.equal(r.kind, 'auth'); assert.match(r.error, /Reconnect/); assert.equal(names('dropbox').length, before2);
  assert.ok(A.bkLocal().next >= clock.t + 14 * 60e3, 'backs off'); assert.match(A.BK_DEST.dropbox.settingsHtml(A.bkCfg()), /Reconnect/, 'with a Reconnect button'); assert.match(A.backupSettingsHtml(), /Reconnect/);
}

/* ---------- 7. where the tokens live ---------- */
{
  const A = mk(null, { app: true }); addTask(A, 'Buy milk'); await connect(A, 'dropbox'); A.cloudSave(); await A.cloudDrain(); const tok = A.CL.tok.dropbox, SEC = 'opentick.cloud.v1.sec';
  assert.ok(!A.store[SEC].includes(tok.access) && !A.store[SEC].includes(tok.refresh), 'even without device encryption no token is stored as readable text'); assert.equal(JSON.parse(A.store[SEC]).dev, 1, 'sealed with the key of this device');
  assert.equal(A.indexedDB.kv.get('device-login-key').extractable, false, 'and nothing can read that key out');
  const R = mk(A, { app: true }); await R.clReady(); assert.equal(R.CL.tok.dropbox.refresh, tok.refresh, 'after a restart the sign-in is still there'); assert.ok((await R.BK_DEST.dropbox.list()).length >= 0, 'and works');
  assert.ok(!A.store['opentick.cloud.v1'].includes(tok.access) && !A.store['opentick.cloud.v1'].includes(tok.refresh), 'the names entry holds no token');
  for (const [what, text] of [['the data', JSON.stringify(A.S)], ['an export', A.exportBody()], ['what sync uploads', JSON.stringify(A.snapshot())], ['the backup state', JSON.stringify(A.bkLocal())]]) assert.ok(!text.includes(tok.access) && !text.includes(tok.refresh), 'no token in ' + what);
  assert.ok(!JSON.stringify(A.saTargets()).match(/cloud|dropbox|token/i), 'a pack cannot even discover it: it is not a section, a field or a permission target'); assert.equal(A.pkpTarget ? A.pkpTarget('cloud') : null, null);
  // turn device encryption on: the tokens are sealed in place
  await A.vaultEnable(PASS, { local: true, backup: true, sync: false }, {}); await A.vDrain(); await A.cloudDrain(); const sealed = A.store[SEC]; assert.ok(!sealed.includes(tok.access) && !sealed.includes(tok.refresh), 'sealed with the device passphrase'); assert.ok(!JSON.parse(sealed).plain, 'not in the readable form any more');
  // a restart: locked, so the tokens are not read, not overwritten, and nothing is sent
  const E = mk(A, { app: true }); await new Promise(r => setTimeout(r, 40)); assert.equal(E.Vault.locked, true); assert.equal(E.CL.secOk, false); assert.equal(E.BK_DEST.dropbox.connected(), true, 'still shown as connected'); await assert.rejects(E.BK_DEST.dropbox.ready(), /Unlock encryption/); E.cloudSave(); E.saveSyncCfg(); assert.equal(E.store[SEC], sealed, 'the sealed tokens are untouched while locked'); const calls = srv.calls.length; await E.backupTick(); assert.equal(srv.calls.length, calls, 'no request while locked');
  await E.vaultUnlockWith('p', PASS); await new Promise(r => setTimeout(r, 60)); assert.equal(E.CL.tok.dropbox.access, tok.access, 'unlocked: the tokens are back'); assert.ok((await E.BK_DEST.dropbox.list()).length >= 0);
}

/* ---------- 7b. upgrades and losses ---------- */
{
  const SEC = 'opentick.cloud.v1.sec', T = { access: 'OLD-ACCESS-TOKEN', refresh: 'OLD-REFRESH-TOKEN', exp: clock.t + D };
  // what 0.12.0 and earlier left on the web and on Android: a readable entry. It is read, and sealed at the first start
  const store = { [SEC]: JSON.stringify({ plain: { dropbox: T } }) }, indexedDB = fakeIndexedDB(), U = mk({ store, indexedDB }, { app: true }); await U.clReady(); await U.cloudDrain();
  assert.equal(U.CL.tok.dropbox.refresh, T.refresh, 'still signed in after the upgrade'); assert.ok(!store[SEC].includes('OLD-'), 'and the readable copy is gone'); assert.equal(JSON.parse(store[SEC]).dev, 1);
  const again = mk(U, { app: true }); await again.clReady(); assert.equal(again.CL.tok.dropbox.access, T.access);
  // the key is gone (site data partly cleared, or the entry was copied to another profile): signed out, and signing in again works
  indexedDB.kv.delete('device-login-key'); const lost = mk(U, { app: true }); await lost.clReady(); assert.equal(lost.CL.secOk, true); assert.equal(lost.BK_DEST.dropbox.connected(), false, 'an entry nothing can read is not "connected"');
  await connect(lost, 'dropbox'); await lost.cloudDrain(); const back = mk(U, { app: true }); await back.clReady(); assert.ok(back.CL.tok.dropbox.access, 'connected again, and kept');
  // the key store cannot be read just now: nothing is overwritten, and it is read the next time it can be
  const sealed = store[SEC], broken = { open() { const o = {}; setTimeout(() => o.onerror && o.onerror(), 0); return o; } }, off = mk({ store, indexedDB: broken }, { app: true }); await off.clReady(); off.cloudSave(); await off.cloudDrain();
  assert.equal(off.CL.secOk, false); assert.equal(store[SEC], sealed, 'the stored entry is untouched');
  // signing in to another service at such a moment writes nothing over the others; once they can be read, the new sign-in joins them
  const flip = { down: true, open() { if (!flip.down) return indexedDB.open(); const o = {}; setTimeout(() => o.onerror && o.onerror(), 0); return o; } };
  const half = mk({ store, indexedDB: flip }, { app: true }); await half.clReady(); await connect(half, 'onedrive'); await half.cloudDrain(); assert.equal(store[SEC], sealed, 'not overwritten'); assert.ok(half.CL.tok.onedrive);
  flip.down = false; await half.clReady(); await half.cloudDrain();
  const merged = mk(U, { app: true }); await merged.clReady(); assert.deepEqual(Object.keys(merged.CL.tok).sort(), ['dropbox', 'onedrive'], 'both are kept');
  // no way to keep a key at all: the new sign-in stays in memory, nothing readable is written
  const none = mk({ store: {}, indexedDB: broken }, { app: true }); await connect(none, 'dropbox'); await none.cloudDrain();
  assert.ok(none.CL.tok.dropbox.access); assert.equal(none.store[SEC], undefined); assert.ok(!JSON.stringify(none.store).includes(none.CL.tok.dropbox.refresh));
}

/* ---------- 8. coming back: the app's link and the page's address ---------- */
{
  const A = mk(null, { app: true }); addTask(A, 'x'); await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain(); cid(A, 'dropbox'); opened.length = 0; A.calls.length = 0;
  await A.BK_DEST.dropbox.pick(true); assert.deepEqual(J(A.calls[0]), ['link_scheme', { on: true }], 'the system is told to send opentick:// links here BEFORE the browser opens'); assert.equal(A.clSchemeWanted(), true, 'and keeps it that way while a sign-in or an account is there');
  const { code, state } = srv.authorise('dropbox', opened.at(-1)); assert.equal(new URL(opened.at(-1)).searchParams.get('redirect_uri'), 'opentick://oauth/dropbox'); assert.equal(await A.bridgeHandleUrl(`opentick://oauth/dropbox?code=${code}&state=${state}`), true); await idle(A); await new Promise(r => setTimeout(r, 300)); await idle(A);
  assert.ok(A.CL.tok.dropbox, 'the link finished the sign-in'); assert.equal(names('dropbox').filter(n => OURS.test(n)).length >= 1, true, 'and made the first backup'); assert.equal(A.bkLocal().dest, 'dropbox');
  // the page itself (web)
  const W = mk(); addTask(W, 'x'); await W.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await W.vDrain(); cid(W, 'onedrive'); assert.equal(W.oaResumeWeb(), false, 'nothing to finish: the address is left alone');
  assert.equal(await W.BK_DEST.onedrive.pick(true), 'pending'); const au = W.ev('globalThis.__assigned'); assert.ok(au.startsWith('https://login.microsoftonline.com/'), 'the page goes to the service'); const w = srv.authorise('onedrive', au);
  W.ev(`globalThis.location.search = '?code=${w.code}&state=${w.state}'`); assert.equal(W.oaResumeWeb(), true); await idle(W); await new Promise(r => setTimeout(r, 300)); await idle(W);
  assert.equal(W.ev('globalThis.__hist'), '/app/', 'the code is removed from the address and the history'); assert.ok(W.CL.tok.onedrive); assert.ok(names('onedrive').some(n => OURS.test(n)));
}

/* ---------- 9. disconnecting ---------- */
{
  const A = mk(null, { app: true }); addTask(A, 'x'); await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain(); await connect(A, 'dropbox'); A.bkPut({ last: 0, next: 0 }); await A.backupRun({ manual: true }); const remote = names('dropbox').length, access = A.CL.tok.dropbox.access;
  await A.cloudDisconnect('dropbox'); assert.equal(A.CL.tok.dropbox, undefined, 'the tokens are gone'); assert.equal(A.store['opentick.cloud.v1.sec'], undefined, 'and not left in storage'); assert.ok(srv.revoked.includes('dropbox:Bearer ' + access), 'the service was told to revoke it'); assert.equal(A.bkLocal().on, false); assert.equal(names('dropbox').length, remote, 'the backups already there are left alone'); assert.equal(A.clSchemeWanted(), false, 'the link scheme is no longer needed');
  assert.equal(A.BK_DEST.dropbox.connected(), false); assert.equal(A.backupDue(), false);
}
console.log('cloud backup tests passed (support matrix, PKCE + state, forged/replayed/late/tampered sign-ins, three providers: encrypted upload/restore/prune/interruptions, plain refused until confirmed, refresh single-flight and rotation, revocation, sealed tokens, app link and page return, disconnect)');
srv.close(); process.exit(0);
