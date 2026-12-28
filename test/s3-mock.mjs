// Minimal in-memory S3 for tests: path-style buckets, SigV4 checked (the Authorization header is recomputed from the request with the same
// published algorithm, using Node's crypto, so a request signed wrongly is refused with 403 like the real service), PUT / GET / DELETE / ListObjectsV2 (paged).
import http from 'node:http';
import crypto from 'node:crypto';
const sha = d => crypto.createHash('sha256').update(d).digest('hex'), hm = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
export function s3Server({ access = 'AKIATEST', secret = 'secret-key-123', region = 'us-east-1', bucket = 'bk', pageSize = 1000 } = {}) {
  const objects = new Map(), log = []; const srv = { objects, log, noDelete: false, noList: false, corrupt: false };
  srv.server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); log.push(req.method + ' ' + u.pathname + (u.search ? '?' + u.searchParams.get('prefix') : ''));
    const done = (c, h = {}, b = '') => { res.writeHead(c, h); res.end(b); };
    const err = (c, code) => (process.env.S3DBG && console.log('S3 mock refused:', c, code, req.method, req.url), done(c, { 'Content-Type': 'application/xml' }, `<?xml version="1.0"?><Error><Code>${code}</Code><Message>x</Message></Error>`));
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const auth = req.headers.authorization || '', m = /^AWS4-HMAC-SHA256 Credential=([^/,=]+)\/(\d{8})\/([^/,=]+)\/s3\/aws4_request,\s*SignedHeaders=([^,]+),\s*Signature=([0-9a-f]+)$/.exec(auth); // anchored, one place to start: no rescanning of a long header
      if (!m || m[1] !== access) return err(403, 'InvalidAccessKeyId');
      const signed = m[4].split(';'), hdrs = signed.map(h => h + ':' + String(req.headers[h] || '').trim().replace(/\s+/g, ' ') + '\n').join('');
      const q = [...u.searchParams].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
      const canon = [req.method, u.pathname, q, hdrs, m[4], req.headers['x-amz-content-sha256']].join('\n');
      const toSign = ['AWS4-HMAC-SHA256', req.headers['x-amz-date'], `${m[2]}/${m[3]}/s3/aws4_request`, sha(canon)].join('\n');
      let k = hm('AWS4' + secret, m[2]); for (const p of [m[3], 's3', 'aws4_request']) k = hm(k, p);
      if (hm(k, toSign).toString('hex') !== m[5] || m[3] !== region) return err(403, 'SignatureDoesNotMatch');
      if (req.headers['x-amz-content-sha256'] !== sha(body)) return err(400, 'XAmzContentSHA256Mismatch');
      const parts = decodeURIComponent(u.pathname).split('/').filter(Boolean); if (parts[0] !== bucket) return err(404, 'NoSuchBucket');
      const key = parts.slice(1).join('/');
      if (req.method === 'GET' && !key && u.searchParams.get('list-type') === '2') {
        if (srv.noList) return err(403, 'AccessDenied');
        const pre = u.searchParams.get('prefix') || '', all = [...objects.keys()].filter(x => x.startsWith(pre)).sort(), start = u.searchParams.get('continuation-token') ? +Buffer.from(u.searchParams.get('continuation-token'), 'base64url').toString() : 0, page = all.slice(start, start + pageSize), more = start + pageSize < all.length;
        const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        return done(200, { 'Content-Type': 'application/xml' }, `<?xml version="1.0"?><ListBucketResult><Name>${bucket}</Name><Prefix>${esc(pre)}</Prefix><KeyCount>${page.length}</KeyCount><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${Buffer.from(String(start + pageSize)).toString('base64url')}</NextContinuationToken>` : ''}${page.map(x => `<Contents><Key>${esc(x)}</Key><Size>${Buffer.byteLength(objects.get(x))}</Size></Contents>`).join('')}</ListBucketResult>`);
      }
      if (req.method === 'PUT') { if (srv.readOnly) return err(403, 'AccessDenied'); objects.set(key, body); return done(200, { ETag: '"' + sha(body).slice(0, 32) + '"' }); }
      if (req.method === 'GET') { if (!objects.has(key)) return err(404, 'NoSuchKey'); return done(200, {}, srv.corrupt ? objects.get(key).slice(0, -3) + 'XYZ' : objects.get(key)); }
      if (req.method === 'DELETE') { if (srv.noDelete) return err(403, 'AccessDenied'); objects.delete(key); return done(204); }
      err(405, 'MethodNotAllowed');
    });
  });
  srv.url = () => `http://127.0.0.1:${srv.server.address().port}`;
  srv.opts = { endpoint: undefined, region, bucket, access, secret };
  return new Promise(r => srv.server.listen(0, '127.0.0.1', () => { srv.opts.endpoint = srv.url(); r(srv); }));
}
