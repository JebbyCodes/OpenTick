// Bundles src/ into one standalone dist/index.html (+ PWA files). No dependencies.
// - The version comes from package.json (the single source of truth; `npm run bump -- X.Y.Z` keeps every manifest in step).
// - `node build-app.mjs --watch` (or OPENTICK_WATCH=1) builds the smartwatch edition: the same app with the watch layout (src/js/watch.js) on by default.
// - `node build-app.mjs --eink` (or OPENTICK_EINK=1) builds the e-ink edition: the same app, with e-ink mode on by default (Settings can still turn it off).
//   `--out <dir>` writes somewhere other than dist/ (the web deploy builds both: dist/ and dist/eink/).
// - The logo is src/logo.png. If it is missing the build falls back to src/icon.svg and says so.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = dirname(fileURLToPath(import.meta.url)), src = join(root, 'src'), DIST = join(root, 'dist');
import { generate as licenceSource } from './scripts/legal/licenses.mjs';
export const JS_ORDER = ['vault', 'applog', 'core', 'sfx', 'md', 'files', 'csound', 'views', 'icons', 'home', 'notes', 'taskref', 'taglinks', 'templates', 'blocks', 'bed', 'banner', 'batch', 'batch2', 'textadd', 'print', 'zoom', 'bgfx', 'help', 'licenses.gen', 'privacy.gen', 'about', 'diag', 'secret', 'mxdrag', 'habitmap', 'sync', 'backup', 'cloudbk', 'bkserver', 'plan321', 'notify', 'calint', 'update', 'import', 'gantt', 'school', 'contacts', 'holiday', 'remind', 'recur', 'forms', 'countdown', 'zones', 'kanban', 'bridge', 'ui', 'search', 'keys', 'shortcuts', 'pins', 'ctxmenu', 'tips', 'prefs', 'eink', 'marquee', 'themes', 'looks', 'formula', 'xfields', 'xfform', 'xfedit', 'xsections', 'secaccess', 'secnative', 'secmore', 'secref', 'packui', 'packs', 'packfields', 'packlib', 'packshot', 'packbundle', 'packstats', 'packperm', 'packapi', 'packrem', 'packstate', 'packext', 'icopack', 'packupd', 'packpermui', 'liblink', 'libaccount', 'stats', 'data', 'widget', 'watch', 'bg', 'exitsync', 'undo', 'qbtn', 'timefmt', 'secedit', 'clip', 'integrity', 'histx', 'kwords', 'cfields', 'subtree', 'draw', 'drawui', 'drawio', 'packsync', 'packdraw', 'packjs', 'packembed', 'packlook', 'glass', 'vaultui', 'main'];
// extra style sheets (src/css/<name>.css), appended after src/styles.css in this order: one small file per feature
// one source file's text. The licence data is generated from the lock files every time, so a stale committed copy can never reach the app.
export const readJs = n => n === 'licenses.gen' ? licenceSource() : readFileSync(join(root, 'src', 'js', n + '.js'), 'utf8');
export const CSS_EXTRA = ['packui', 'looks', 'exitsync', 'undo', 'qbtn', 'secref', 'timefmt', 'secedit', 'integrity', 'kwords', 'cfields', 'subtree', 'draw', 'glass', 'packjs', 'packlook', 'packembed', 'packshot', 'landscape', 'diag', 'plan'];
const INLINE_MAX = 200 * 1024; // logos up to this size are embedded in index.html, so the single file still stands alone

export const readVersion = () => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
// width/height of a PNG, read from its header (no image library needed)
function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
export function resolveLogo() {
  const png = join(src, 'logo.png');
  if (existsSync(png)) {
    const buf = readFileSync(png), size = pngSize(buf);
    return { file: 'logo.png', path: png, mime: 'image/png', buf, size, placeholder: false };
  }
  const svg = join(src, 'icon.svg');
  return { file: 'icon.svg', path: svg, mime: 'image/svg+xml', buf: readFileSync(svg), size: null, placeholder: true };
}

export function build(opt = {}) {
  const eink = opt.eink ?? /^(1|true|on)$/i.test(process.env.OPENTICK_EINK || ''), watch = opt.watch ?? /^(1|true|on)$/i.test(process.env.OPENTICK_WATCH || ''), dist = opt.out ? resolve(root, opt.out) : DIST;
  mkdirSync(dist, { recursive: true });
  const version = readVersion(), logo = resolveLogo(), built = new Date().toISOString().slice(0, 10);
  if (logo.placeholder) console.warn('! src/logo.png not found: using the src/icon.svg placeholder. Add your logo as src/logo.png and rebuild.');
  else if (logo.size && logo.size.w !== logo.size.h) console.warn(`! logo.png is ${logo.size.w}x${logo.size.h}; a square image looks best as an app icon.`);
  const js = JS_ORDER.map(readJs).join('\n');
  // the script is inlined in index.html: a closing script tag anywhere in it would end it early and the whole app would be gone. Write them with a backslash in a string.
  { const bad = /<\/script/i.exec(js); if (bad) { const line = js.slice(0, bad.index).split('\n').length; throw new Error(`The JavaScript has "${bad[0]}" (line ${line} of the joined script); inlined in index.html it would end the script early. Write it as "<\\/script".`); } }
  const css = [readFileSync(join(src, 'styles.css'), 'utf8'), ...CSS_EXTRA.map(n => readFileSync(join(src, 'css', n + '.css'), 'utf8'))].join('\n');
  const logoHref = logo.buf.length <= INLINE_MAX ? `data:${logo.mime};base64,${logo.buf.toString('base64')}` : logo.file;
  // OAuth client IDs for the cloud backups are public names, not secrets; they come from the environment of whoever builds (docs/CLOUD-BACKUPS.md). None is stored in the source.
  // which source this build came from: the commit (short) and the channel (release when built from a tag by CI). Neither holds anything personal, both are shown in the diagnostics.
  const commit = (() => { const e = (process.env.GITHUB_SHA || '').trim(); if (/^[0-9a-f]{7,40}$/i.test(e)) return e.slice(0, 7).toLowerCase(); try { const o = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); return /^[0-9a-f]{7,40}$/.test(o) ? o : ''; } catch (e) { return ''; } })();
  const channel = /^[a-z0-9.-]{1,20}$/.test(process.env.OPENTICK_CHANNEL || '') ? process.env.OPENTICK_CHANNEL : process.env.GITHUB_REF_TYPE === 'tag' ? 'release' : process.env.GITHUB_ACTIONS ? 'ci' : 'source';
  const oauth = Object.fromEntries([['gdrive', 'OPENTICK_OAUTH_GDRIVE'], ['onedrive', 'OPENTICK_OAUTH_ONEDRIVE'], ['dropbox', 'OPENTICK_OAUTH_DROPBOX']].map(([k, e]) => [k, process.env[e] || '']).filter(([, v]) => /^[\w.~:@/-]{6,200}$/.test(v)));
  const meta = JSON.stringify({ version, built, ...(commit ? { commit } : {}), channel, logo: logoHref, logoFile: logo.file, ...(eink ? { eink: true } : {}), ...(watch ? { watch: true } : {}), ...(Object.keys(oauth).length ? { oauth } : {}) });
  const html = readFileSync(join(src, 'index.html'), 'utf8')
    .replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js)
    .replace('/*__META__*/null', () => meta).replace(/%%LOGO%%/g, () => logoHref).replace(/%%VERSION%%/g, () => version);
  writeFileSync(join(dist, 'index.html'), html);
  // PWA manifest: generated so the name, version and icon always match
  const icon = logo.placeholder
    ? [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
    : [{ src: logo.file, sizes: logo.size ? `${logo.size.w}x${logo.size.h}` : 'any', type: logo.mime, purpose: 'any' }];
  writeFileSync(join(dist, 'manifest.webmanifest'), JSON.stringify({
    name: eink ? 'OpenTick (e-ink)' : watch ? 'OpenTick (watch)' : 'OpenTick', short_name: 'OpenTick', description: 'Open-source to-do, calendar, notes, habit and focus app', version,
    start_url: '.', display: 'standalone', background_color: eink ? '#ffffff' : watch ? '#000000' : '#1d2021', theme_color: eink ? '#ffffff' : watch ? '#000000' : '#1d2021', icons: icon,
    // other apps can reach the installed web app with web+opentick: links (the OpenTick Bridge, docs/INTEGRATION.md)
    protocol_handlers: [{ protocol: 'web+opentick', url: './?link=%s' }],
  }, null, 2));
  // service worker: the cache name carries the version, so every release drops the old cache
  const files = ['./', 'index.html', 'manifest.webmanifest', logo.file];
  writeFileSync(join(dist, 'sw.js'), readFileSync(join(src, 'sw.js'), 'utf8').replace(/__VERSION__/g, version + (eink ? '-eink' : watch ? '-watch' : '')).replace('__FILES__', JSON.stringify(files)));
  copyFileSync(logo.path, join(dist, logo.file));
  console.log(`built OpenTick v${version}${eink ? ' (e-ink)' : watch ? ' (watch)' : ''} -> ${relative(root, join(dist, 'index.html'))} (${(html.length / 1024).toFixed(1)} KB, logo: ${logo.file})`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), o = a.indexOf('--out');
  build({ ...(a.includes('--eink') ? { eink: true } : {}), ...(a.includes('--watch') ? { watch: true } : {}), ...(o >= 0 && a[o + 1] ? { out: a[o + 1] } : {}) });
}
