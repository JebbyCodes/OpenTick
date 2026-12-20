/* Screenshots of library packs and bundles (0.11), and how the library's website learns which look this OpenTick has.

   • The library takes a picture of every pack and bundle in a real OpenTick, once for each look: Dark, Light and Glass (OpenTick's own) and one for each theme
     the pack brings. Its index lists them (a row's `shots`), and they sit at <library>/shots/<id>/<look>.jpg.
   • A pack's screen (and a bundle's) in the library shows the picture whose look is the one this OpenTick has now, with buttons for the other looks, so a person sees what
     a pack will really look like here. The picture is asked for when that screen opens (that is the person asking), it is a small JPEG, and nothing about the person
     is sent with it. Settings → Sections & packs → "Pictures in the library" turns it off: no picture is asked for then.
   • "Open the website" and "Open on the website" add the look to the address AFTER THE # (…/#K7QM-3XRD&ot=eyJ…): which of Dark, Light or Glass this is, and the theme's name. A browser
     never sends the part after the # to the server, so it never reaches the library's host; the page reads it to pick the picture. It holds nothing but those two things.
   Everything here is a function declaration on purpose: the app is one script, and a top-level const from a later file does not exist yet while the app starts. */

function pklShotId(v) { return typeof v === 'string' && /^(dark|light|glass|theme-[0-3])$/.test(v) ? v : ''; }
// a row's pictures: [{ id, name, kind }] (at most 8: three looks of the app and up to four of the pack's own themes)
function pklShots(e) {
  const raw = e && Array.isArray(e.shots) ? e.shots : [], out = [], seen = new Set();
  for (const s of raw.slice(0, 12)) {
    const id = pklShotId(s && s.id); if (!id || seen.has(id)) continue; seen.add(id);
    out.push({ id, name: String(s.name == null ? id : s.name).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || id, kind: s.kind === 'pack' ? 'pack' : 'app' });
    if (out.length >= 8) break;
  }
  return out;
}
function pkshotsOn() { return !(typeof S !== 'undefined' && S && S.settings && S.settings.pkShots === false); }
function pklShotUrl(id, look) { return typeof PKL !== 'undefined' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(id)) && pklShotId(look) ? PKL.base + 'shots/' + id + '/' + look + '.jpg' : ''; }

// is the page dark? from the colour of the page itself (the theme's --bg), so a custom theme counts too
function pklIsDark() {
  try {
    let c = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), r, g, b;
    const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
    if (h) { const x = h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1]; r = parseInt(x.slice(0, 2), 16); g = parseInt(x.slice(2, 4), 16); b = parseInt(x.slice(4, 6), 16); }
    else { const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c || getComputedStyle(document.body).backgroundColor); if (!m) return true; r = +m[1]; g = +m[2]; b = +m[3]; }
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5;
  } catch (e) { return true; }
}
function pklLookNow() {
  const t = typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset ? document.documentElement.dataset.theme || '' : '';
  if (/^glass/.test(t)) return 'glass';
  return pklIsDark() ? 'dark' : 'light';
}
function pklThemeName() {
  const t = (typeof document !== 'undefined' && document.documentElement.dataset.theme) || '';
  const th = typeof THEMES !== 'undefined' ? THEMES.find(x => x[0] === t) : null; if (th) return th[1];
  const c = typeof S !== 'undefined' && S.settings && Array.isArray(S.settings.customThemes) ? S.settings.customThemes.find(x => x.id === (S.settings.theme || '')) : null;
  return c ? String(c.name || '').slice(0, 40) : '';
}
// the hello the website reads: { v: 1, look: 'dark' | 'light' | 'glass', name: the theme's name }
function pklHello() {
  const o = { v: 1, look: pklLookNow(), name: pklThemeName() }, json = JSON.stringify(o);
  const b = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, 'utf8').toString('base64');
  return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// the library's address for a pack (or for the front page when there is no code), with the hello after the #
function pklSiteUrl(code) {
  const c = typeof pkCode === 'function' ? pkCode(code) : '';
  return PKL.base + '#' + (c ? encodeURIComponent(c) + '&' : '&') + 'ot=' + pklHello();
}

// the block in a pack's or a bundle's screen (nothing when there are no pictures, or the person turned them off)
function pkshotBlock(entry) {
  const s = entry && pkshotsOn() ? pklShots(entry) : []; if (!s.length || !entry.id || !pklShotUrl(entry.id, s[0].id)) return '';
  const want = pklLookNow(), cur = s.find(x => x.id === want) || s[0];
  const tabs = s.length > 1 ? `<div class="pks-tabs" role="group" aria-label="Look">${s.map(x => `<button type="button" class="pks-t" data-shot="${esc(x.id)}" aria-pressed="${x.id === cur.id}">${esc(x.name)}</button>`).join('')}</div>` : '';
  return `<figure class="pks" data-pks="${esc(entry.id)}">${tabs}<img class="pks-img" alt="${esc(entry.name || entry.id)} in the ${esc(cur.name)} look" src="${esc(pklShotUrl(entry.id, cur.id))}" width="960" height="600" decoding="async"><figcaption class="hint">${ic('camera', 12)} A picture the library made in a real OpenTick${s.length > 1 ? '. The buttons show the other looks' : ''}.</figcaption></figure>`;
}
// after the screen is on show: the buttons change the picture; a picture that cannot be loaded (offline, not made yet) takes its block away
function pkshotWire(m, entry) {
  const fig = m && m.querySelector ? m.querySelector('.pks') : null; if (!fig) return;
  const img = fig.querySelector('.pks-img'), shots = pklShots(entry); if (!img || typeof img.addEventListener !== 'function') return;
  img.addEventListener('error', () => { fig.remove(); });
  if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) fig.remove(); // (it may have failed before this ran)
  fig.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-shot]'); if (!b) return; e.stopPropagation();
    const id = pklShotId(b.dataset.shot), s = shots.find(x => x.id === id); if (!s) return;
    for (const x of fig.querySelectorAll('[data-shot]')) x.setAttribute('aria-pressed', String(x === b));
    img.src = pklShotUrl(entry.id, id); img.alt = `${entry.name || entry.id} in the ${s.name} look`;
  });
}

// Settings → Sections & packs
function pkshotSettingsHtml() {
  const on = pkshotsOn();
  return `<div class="pk-r pkst-r"><span class="pk-ic">${ic('camera', 18)}</span><span class="pk-n"><b>Pictures in the library: ${on ? 'on' : 'off'}</b><small>${on ? 'A pack’s screen shows a picture of it in a real OpenTick when you open it. That asks the library for one small image.' : 'No pictures are asked for. The library works as before.'}</small></span>`
    + `<button type="button" class="btn sm${on ? '' : ' pri'}" data-m="pkshots" aria-pressed="${on}">${on ? 'Turn off' : 'Turn on'}</button></div>`;
}
function pkshotAct(a, b, m, back) {
  if (a !== 'pkshots') return false;
  prefSet('pkShots', !pkshotsOn());
  toast(pkshotsOn() ? 'Pictures in the library are on' : 'Pictures in the library are off. None will be asked for.');
  if (typeof back === 'function') back();
  return true;
}
