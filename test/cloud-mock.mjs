// A small local imitation of the three cloud services' OAuth token endpoints and file APIs (just what OpenTick uses), with failure injection.
// It checks what a real service checks: PKCE (S256 of the verifier), the redirect URI, single-use codes, Bearer tokens that expire, refresh-token rotation (Microsoft).
import http from 'node:http';
import crypto from 'node:crypto';
const b64u = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function cloudServer() {
  const st = { codes: new Map(), access: new Map(), refresh: new Map(), invalidAccess: new Set(), revokedRefresh: new Set(), files: { gdrive: new Map(), onedrive: new Map(), dropbox: new Map() }, sessions: new Map(), calls: [], n: 0, fail: null, expires: 3600, secret: 'g-client-secret', gFolder: null, refreshCalls: 0, revoked: [] };
  const id = () => String(++st.n), json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const srv = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks), url = new URL(req.url, 'http://x'), p = url.pathname; st.calls.push(`${req.method} ${p}`);
    try {
      /* ---- token endpoints: /oauth/<provider>/token ---- */
      let m = /^\/oauth\/(\w+)\/token$/.exec(p);
      if (m) {
        const prov = m[1], f = new URLSearchParams(body.toString());
        if (f.get('grant_type') === 'authorization_code') {
          const c = st.codes.get(f.get('code')); st.codes.delete(f.get('code')); // single use
          if (!c || c.prov !== prov) return json(res, 400, { error: 'invalid_grant', error_description: 'bad or used code' });
          if (f.get('client_id') !== c.cid) return json(res, 400, { error: 'invalid_client', error_description: 'wrong client' });
          if (f.get('redirect_uri') !== c.redirect) return json(res, 400, { error: 'invalid_grant', error_description: 'redirect_uri mismatch' });
          if (b64u(crypto.createHash('sha256').update(f.get('code_verifier') || '').digest()) !== c.challenge) return json(res, 400, { error: 'invalid_grant', error_description: 'PKCE verification failed' });
          if (prov === 'gdrive' && f.get('client_secret') !== st.secret) return json(res, 400, { error: 'invalid_client', error_description: 'client_secret is missing' });
          return st.issue(res, prov, true);
        }
        if (f.get('grant_type') === 'refresh_token') {
          st.refreshCalls++; const r = st.refresh.get(f.get('refresh_token'));
          if (!r || r.prov !== prov || st.revokedRefresh.has(f.get('refresh_token'))) return json(res, 400, { error: 'invalid_grant', error_description: 'refresh token revoked' });
          if (prov === 'gdrive' && f.get('client_secret') !== st.secret) return json(res, 400, { error: 'invalid_client' });
          if (prov === 'onedrive') st.refresh.delete(f.get('refresh_token')); // Microsoft rotates
          return st.issue(res, prov, prov === 'onedrive');
        }
        return json(res, 400, { error: 'unsupported_grant_type' });
      }
      if (p === '/revoke/gdrive' || p === '/db/2/auth/token/revoke') { st.revoked.push(p === '/revoke/gdrive' ? 'gdrive:' + url.searchParams.get('token') : 'dropbox:' + (req.headers.authorization || '')); return json(res, 200, {}); }
      if (p.startsWith('/od-upload/')) { // an upload session: the file exists only after the last fragment
        const s = st.sessions.get(p.slice(11)); if (!s) return json(res, 404, {}); const cr = /bytes (\d+)-(\d+)\/(\d+)/.exec(req.headers['content-range'] || ''); if (!cr || +cr[3] !== body.length) return json(res, 400, {});
        const fid = id(); st.files.onedrive.set(fid, { name: s.name, body }); return json(res, 201, { id: fid, size: body.length });
      }
      /* ---- everything else needs a Bearer token ---- */
      const tok = (req.headers.authorization || '').replace(/^Bearer /, ''), a = st.access.get(tok);
      if (!a || a.exp < Date.now() || st.invalidAccess.has(tok)) return json(res, 401, { error: { message: 'invalid token' } });
      const prov = a.prov, files = st.files[prov];
      const injected = () => { if (!st.fail) return false; const f = st.fail; if (f.once) st.fail = null; if (f.kind === 'short') { st.shortNext = true; return false; } if (f.kind === 'drop') { req.socket.destroy(); return true; } if (f.kind === 'quota') { json(res, prov === 'onedrive' ? 507 : 403, { error: { errors: [{ reason: 'storageQuotaExceeded' }], code: 'quotaLimitReached', message: 'quota' }, error_summary: 'insufficient_space/..' }); return true; } if (f.kind === '500') { json(res, 500, {}); return true; } return false; };
      const store = (name, data) => { const fid = id(), cut = st.shortNext ? data.subarray(0, Math.floor(data.length / 2)) : data; st.shortNext = false; files.set(fid, { name, body: cut }); return { fid, size: cut.length }; };
      if (prov === 'gdrive' && m === null) {
        if (req.method === 'GET' && p === '/gd/drive/v3/files') { const q = url.searchParams.get('q') || ''; if (/vnd\.google-apps\.folder/.test(q)) return json(res, 200, { files: st.gFolder ? [{ id: st.gFolder }] : [] }); return json(res, 200, { files: [...files].map(([fid, f]) => ({ id: fid, name: f.name, size: String(f.body.length) })) }); }
        if (req.method === 'POST' && p === '/gd/drive/v3/files') { st.gFolder = 'folder-' + id(); return json(res, 200, { id: st.gFolder }); }
        if (req.method === 'POST' && p === '/gd/upload/drive/v3/files') {
          if (injected()) return; const bd = /boundary=(.+)$/.exec(req.headers['content-type'] || '')[1], parts = body.toString('utf8').split('--' + bd).slice(1, -1).map(x => x.replace(/^\r\n/, '').replace(/\r\n$/, '')); const meta = JSON.parse(parts[0].split('\r\n\r\n')[1]), data = Buffer.from(parts[1].split('\r\n\r\n').slice(1).join('\r\n\r\n'), 'utf8');
          if (!meta.parents || meta.parents[0] !== st.gFolder) return json(res, 404, {}); const r = store(meta.name, data); return json(res, 200, { id: r.fid, size: String(r.size) });
        }
        m = /^\/gd\/drive\/v3\/files\/(\w+)$/.exec(p); if (m && req.method === 'GET') { const f = files.get(m[1]); return f ? (res.writeHead(200), res.end(f.body)) : json(res, 404, {}); } if (m && req.method === 'DELETE') { files.delete(m[1]); res.writeHead(204); return res.end(); }
      }
      if (prov === 'onedrive') {
        if (req.method === 'GET' && p === '/od/me/drive/special/approot/children') return json(res, 200, { value: [...files].map(([fid, f]) => ({ id: fid, name: f.name, size: f.body.length })) });
        m = /^\/od\/me\/drive\/special\/approot:\/(.+):\/content$/.exec(p); if (m && req.method === 'PUT') { if (injected()) return; const name = decodeURIComponent(m[1]); if ([...files.values()].some(f => f.name === name)) return json(res, 409, { error: { code: 'nameAlreadyExists' } }); const r = store(name, body); return json(res, 201, { id: r.fid, size: r.size }); }
        m = /^\/od\/me\/drive\/special\/approot:\/(.+):\/createUploadSession$/.exec(p); if (m && req.method === 'POST') { if (injected()) return; const t = id(); st.sessions.set(t, { name: decodeURIComponent(m[1]) }); return json(res, 200, { uploadUrl: `http://${req.headers.host}/od-upload/${t}` }); }
        m = /^\/od\/me\/drive\/items\/(\w+)(\/content)?$/.exec(p); if (m && req.method === 'GET') { const f = files.get(m[1]); return f ? (res.writeHead(200), res.end(f.body)) : json(res, 404, {}); } if (m && req.method === 'DELETE') { files.delete(m[1]); res.writeHead(204); return res.end(); }
      }
      if (prov === 'dropbox') {
        const arg = req.headers['dropbox-api-arg'] ? JSON.parse(req.headers['dropbox-api-arg']) : body.length ? JSON.parse(body.toString()) : {};
        if (p === '/db/2/files/list_folder') return json(res, 200, { entries: [...files].map(([fid, f]) => ({ '.tag': 'file', name: f.name, path_lower: '/' + f.name.toLowerCase(), size: f.body.length })), has_more: false, cursor: 'c' });
        if (p === '/db/2/files/upload') { if (injected()) return; const name = arg.path.slice(1); if ([...files.values()].some(f => f.name === name)) return json(res, 409, { error_summary: 'path/conflict' }); const r = store(name, body); return json(res, 200, { size: r.size, name }); }
        if (p === '/db/2/files/download') { const e = [...files].find(([, f]) => '/' + f.name.toLowerCase() === arg.path); return e ? (res.writeHead(200), res.end(e[1].body)) : json(res, 409, { error_summary: 'path/not_found' }); }
        if (p === '/db/2/files/delete_v2') { const e = [...files].find(([, f]) => '/' + f.name.toLowerCase() === (arg.path || '').toLowerCase()); if (e) files.delete(e[0]); return json(res, 200, {}); }
      }
      json(res, 404, { error: 'no route ' + req.method + ' ' + p });
    } catch (e) { console.error('cloud mock failed:', e); json(res, 500, { error: 'internal error in the cloud mock (see the test output)' }); }
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  st.issue = (res, prov, withRefresh) => { const access = 'acc-' + crypto.randomBytes(9).toString('hex'), out = { access_token: access, expires_in: st.expires, token_type: 'Bearer' }; st.access.set(access, { prov, exp: Date.now() + st.expires * 1000 }); if (withRefresh) { out.refresh_token = 'ref-' + crypto.randomBytes(9).toString('hex'); st.refresh.set(out.refresh_token, { prov }); } else { /* the same refresh token stays valid */ } json(res, 200, out); };
  st.base = base; st.close = () => srv.close();
  // what the app would send the browser to: the test reads the challenge from the address and asks for a code, as the service would after sign-in
  st.authorise = (prov, authUrl) => { const u = new URL(authUrl), code = 'code-' + crypto.randomBytes(8).toString('hex'); st.codes.set(code, { prov, cid: u.searchParams.get('client_id'), redirect: u.searchParams.get('redirect_uri'), challenge: u.searchParams.get('code_challenge') }); return { code, state: u.searchParams.get('state') }; };
  st.endpoints = (A) => A.__run(`Object.assign(CL_P.gdrive, { token: ${JSON.stringify(base + '/oauth/gdrive/token')}, revoke: ${JSON.stringify(base + '/revoke/gdrive')}, api: ${JSON.stringify(base + '/gd')} }); Object.assign(CL_P.onedrive, { token: ${JSON.stringify(base + '/oauth/onedrive/token')}, api: ${JSON.stringify(base + '/od')} }); Object.assign(CL_P.dropbox, { token: ${JSON.stringify(base + '/oauth/dropbox/token')}, revoke: ${JSON.stringify(base + '/db/2/auth/token/revoke')}, api: ${JSON.stringify(base + '/db')}, content: ${JSON.stringify(base + '/db')} });`);
  return st;
}
