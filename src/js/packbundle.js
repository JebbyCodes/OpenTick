/* Bundles (0.10).  A bundle is a short list of packs from the library that belong together (a theme and the section it was made for, an icon set and a pack of buttons…), with one code of its own.
   Typing the code (or opening the bundle in the library) shows what is in it; each pack can be ticked or unticked, so a person takes the theme and leaves the section.
   A bundle holds no data of its own and is not remembered once it is installed: its packs are installed one by one as the packs they are (they update, switch off and remove one by one),
   each fetched from the library with its own checksum. The file looks like this (bundles/<id>.json in the library, or a file or pasted text):
     { "opentick": "bundle", "format": 1, "id": "study-kit", "name": "Study kit", "version": "1.0.0", "author": "…", "description": "…", "license": "CC0-1.0",
       "packs": [ { "id": "night-owl", "note": "The theme" }, { "id": "reading-list", "note": "A section for books" }, { "id": "soft-icons", "optional": true } ] }
   A pack that is new, asks for no permission and opens with no warning goes in with the one press of Install. One that asks for permissions, one the person already has (an update) and one with
   something to say gets its own look first, exactly as when it is opened alone: nothing is ever added that the person was not shown. */
const BN = { format: 1, max: 12, fileMax: 64 * 1024, tok: 0 };
const bnSlug = v => typeof v === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 40 ? v : '';

function bundleSniff(text) { // does this text look like a bundle file? (a pasted or opened file is tried as a bundle before it is tried as a pack)
  const t = String(text == null ? '' : text); if (t.length > BN.fileMax * 2 || !/"opentick"\s*:\s*"bundle"/.test(t)) return false;
  try { const j = JSON.parse(t); return !!j && typeof j === 'object' && j.opentick === 'bundle'; } catch (e) { return false; }
}
// raw JSON -> { bundle, warnings }; throws (pkErr) when it is not usable
function bundleClean(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.opentick !== 'bundle') throw pkErr('That is not an OpenTick bundle.');
  const warnings = [], fmt = Number(raw.format);
  if (!(fmt >= 1)) throw pkErr('That bundle file has no format number, so it was not opened.');
  if (fmt > BN.format) warnings.push('This bundle was made for a newer OpenTick. It is opened as far as this version understands it.');
  const packs = [], seen = new Set(); let bad = 0;
  for (const x of Array.isArray(raw.packs) ? raw.packs : []) {
    const o = typeof x === 'string' ? { id: x } : x, id = o && typeof o === 'object' ? bnSlug(o.id) : '';
    if (!id || seen.has(id)) { bad++; continue; } if (packs.length >= BN.max) { bad++; continue; } seen.add(id);
    const sug = {}; if (o.slots && typeof o.slots === 'object' && !Array.isArray(o.slots)) for (const k of Object.keys(o.slots).slice(0, 4)) { const v = String(o.slots[k] == null ? '' : o.slots[k]); if (/^[a-z0-9-]{1,24}$/.test(k) && /^[a-z0-9-]{1,40}:[\w-]{1,24}$/.test(v)) sug[k] = v; } // a SUGGESTION: "my slot 'books' probably means the section 'library' of pack 'x' (listed earlier)". The person still chooses.
    packs.push({ id, note: pkLine(o.note, 120), optional: o.optional === true, ...(Object.keys(sug).length ? { slots: sug } : {}) });
  }
  if (bad) warnings.push(bad === 1 ? 'One entry in the list of packs could not be used and was left out.' : `${bad} entries in the list of packs could not be used and were left out.`);
  if (!packs.length) throw pkErr('This bundle has no packs in it.');
  const id = bnSlug(raw.id) || bnSlug(String(raw.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)) || 'bundle';
  return { bundle: { id, name: pkLine(raw.name, 60) || id, version: pkLine(raw.version, 20), author: pkLine(raw.author, 60), description: pkLine(raw.description, 400), license: pkLine(raw.license, 40), packs }, warnings };
}
async function bundleFetch(entry) { // a library row -> { bundle, warnings }, checked against the index like a pack is
  const text = await pkGet(entry.file, BN.fileMax);
  if (entry.sha) { const h = await pkSha(text); if (h && h !== entry.sha) throw pkErr('The file does not match the library’s index, so it was not opened. Try again in a few minutes.'); }
  let j; try { j = JSON.parse(text); } catch (e) { throw pkErr('The bundle could not be read.'); }
  const r = bundleClean(j); if (entry.id && r.bundle.id !== entry.id) throw pkErr('The file is not the bundle the library lists under that code, so it was not opened.');
  return r;
}
// what it adds, in a few words
const bundleWhat = p => [p.sections.length ? plural(p.sections.length, 'section') : '', p.themes.length ? plural(p.themes.length, 'theme') : '', (p.icons || []).length ? plural(p.icons.length, 'icon set') : '', (p.extends || []).length ? 'extra task or note fields' : '', (p.buttons || []).length ? plural(p.buttons.length, 'quick button') : ''].filter(Boolean).join(' · ') || 'nothing yet';
// a pack that goes in with no look of its own: new, no permissions, nothing to warn about, not one that was removed before
function bundleQuiet(it) {
  if (!it.pack || it.pack.permissions || (it.warnings || []).length) return false;
  const plan = typeof pkuPlan === 'function' ? pkuPlan(it.pack) : { mode: 'new' };
  return plan.mode === 'new' && !plan.otherAuthor && !(typeof pksState === 'function' && pksState(it.pack.id) === 'removed');
}
// the library's packs a bundle names, each fetched and read: [{ ref, row, pack, warnings, error }]
async function bundleLoad(bundle) {
  let idx = await pkIndex(); const find = id => idx.packs.find(p => p.id === id);
  if (bundle.packs.some(x => !find(x.id)) && Date.now() - PKL.at > 30000) idx = await pkIndex(true);
  return Promise.all(bundle.packs.map(async ref => {
    const row = find(ref.id); if (!row) return { ref, error: 'This pack is not in the library (any more).' };
    try { const r = await pkFetchPack(row); return { ref, row, pack: r.pack, warnings: r.warnings || [] }; } catch (e) { return { ref, row, error: e && e.pk ? e.message : 'The pack could not be opened.' }; }
  }));
}
function bundleBox(b, entry, items) {
  const rows = items.map(it => {
    const have = it.pack ? pkInstalled({ id: it.pack.id, version: it.pack.version }) : null, n = it.pack ? it.pack.name : it.ref.id;
    if (!it.pack) return `<div class="bn-p bad"><span class="bn-t"><b>${esc(n)}</b><small>${ic('alert', 12)} ${esc(it.error || 'Not available.')}</small></span></div>`;
    return `<label class="bn-p"><input type="checkbox" data-bp="${esc(it.ref.id)}"${it.ref.optional ? '' : ' checked'}><span class="bn-t"><span class="pkl-t"><b>${esc(n)}</b>${it.pack.version ? ` <em>v${esc(it.pack.version)}</em>` : ''}${have ? `<span class="pkl-badge">${have.newer ? 'Update' : 'Installed'}</span>` : ''}${it.ref.optional ? '<span class="pkl-badge bn-opt">Optional</span>' : ''}</span>`
      + `${it.ref.note ? `<small>${esc(it.ref.note)}</small>` : ''}<small>${esc(bundleWhat(it.pack))}${it.pack.permissions ? ' · asks for permissions' : ''}${it.pack.author ? ' · by ' + esc(it.pack.author) : ''}</small></span></label>`;
  }).join('');
  return `<h3>${ic('package', 18)} ${esc(b.name)}</h3><p class="hint">${[b.version ? 'Version ' + esc(b.version) : '', b.author ? 'by ' + esc(b.author) : '', b.license ? esc(b.license) : '', entry ? 'Code <code class="pkl-cc">' + esc(entry.code) + '</code>' : ''].filter(Boolean).join(' · ')}</p>`
    + (b.description ? `<p>${esc(b.description)}</p>` : '') + (typeof pkshotBlock === 'function' ? pkshotBlock(entry) : '') + `<div class="bn-list">${rows}</div>`
    + `<p class="hint">${ic('shield', 13)} A bundle is only a list. Each pack in it is data (the one kind of code a pack can carry, a panel, stays off until you turn it on) and installs as a pack of its own: one that asks for permissions, or that you already have, is shown to you first.</p>`
    + (typeof lacctLinksHtml === 'function' ? lacctLinksHtml(entry) : '')
    + `<div class="mact"><span class="sp"></span><button type="button" data-m="no">Cancel</button><button type="button" class="pri" data-m="ok" id="bn-ok">Install</button></div>`;
}
// the screen with the checkboxes
function bundleChoose(bundle, warnings, items, entry, again) {
  openModal(bundleBox(bundle, entry, items) + (warnings.length ? `<p class="hint">${ic('alert', 12)} ${warnings.map(esc).join('<br>')}</p>` : ''), m => {
    const ok = $('#bn-ok', m), box = it => m.querySelector(`[data-bp="${it.ref.id}"]`), picked = () => items.filter(it => it.pack && box(it) && box(it).checked);
    const label = () => { const n = picked().length; ok.disabled = !n; ok.textContent = n ? (n === 1 ? 'Install 1 pack' : `Install ${n} packs`) : 'Nothing chosen'; };
    m.onchange = label; label(); if (typeof pkshotWire === 'function') pkshotWire(m, entry);
    m.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) { if (e.target.classList.contains('mback')) { closeModal(); if (again) again(); } return; }
      if (typeof lacctLinkClick === 'function' && lacctLinkClick(b, entry, { kind: 'bundle', id: bundle.id, version: bundle.version, name: bundle.name }, () => bundleChoose(bundle, warnings, items, entry, again))) return;
      if (b.dataset.m === 'ok') { const list = picked(); if (!list.length) return; closeModal(); bundleRun(bundle, list); } else { closeModal(); if (again) again(); }
    };
  }, 'wide xs-modal');
}
// installs what was chosen: the quiet ones at once, the others through their own look. Resolves to { added: [names], skipped: [names] }
async function bundleRun(bundle, list) {
  const added = [], skipped = []; let n = 0;
  for (const it of list) {
    n++;
    if (bundleQuiet(it)) { try { packInstall(it.pack, { kind: 'library', code: it.row.code, sha256: it.row.sha, size: it.row.size }); added.push(it.pack.name); } catch (e) { skipped.push(it.pack.name); logW('packs', 'a pack in a bundle could not be added', { pack: String(it.row && it.row.id || '').slice(0, 40), err: e && e.pk ? null : e }); } continue; }
    const suggest = {}; for (const [slot, v] of Object.entries(it.ref.slots || {})) { const [pid, sk] = v.split(':'), sec = S.csections.find(x => x.packId === pid && x.pk === sk); if (sec) suggest[slot] = 'sec:' + sec.id; } // (only what is already installed: the pack that provides it comes earlier in the list)
    const r = await new Promise(res => packPreview(it.pack, it.warnings, () => res(null), it.row, { label: `${bundle.name} · pack ${n} of ${list.length}. Cancel leaves this one out and goes on.`, suggest, done: x => res(x || {}) }));
    if (r) added.push(it.pack.name); else skipped.push(it.pack.name);
  }
  if (typeof icoSync === 'function') icoSync(true);
  logI('packs', 'bundle finished', { added: added.length, leftOut: skipped.length });
  if (typeof render === 'function') render(); if (typeof sfx === 'function') sfx('add');
  toast(added.length ? `${bundle.name}: added ${plural(added.length, 'pack')}${skipped.length ? `, left out ${skipped.length}` : ''}` : `${bundle.name}: nothing was added`);
  return { added, skipped };
}
async function bundleShow(bundle, warnings, entry, again, retry) {
  const tok = ++BN.tok;
  openModal(`<h3>${ic('package', 18)} ${esc(bundle.name)}</h3><p class="hint pkl-wait">${ic('package', 14)} Getting ${plural(bundle.packs.length, 'pack')} from the library…</p><div class="mact"><span class="sp"></span><button type="button" data-m="no">Cancel</button></div>`, m => {
    m.onclick = e => { const b = e.target.closest('[data-m]'); if (b || e.target.classList.contains('mback')) { BN.tok++; closeModal(); if (again) again(); } };
  }, 'wide');
  try {
    const items = await bundleLoad(bundle); if (tok !== BN.tok) return;
    if (!items.some(it => it.pack)) { pkProblem('None of the packs in this bundle could be opened. ' + (items[0] && items[0].error || ''), retry, again); return; }
    bundleChoose(bundle, warnings, items, entry, again);
  } catch (e) { if (tok !== BN.tok) return; pkProblem(e && e.pk ? e.message : 'Something went wrong while opening the bundle.', retry, again); }
}
async function bundleOpenEntry(entry, again) {
  const tok = ++BN.tok;
  openModal(`<h3>${esc(entry.name)}</h3><p class="hint pkl-wait">${ic('package', 14)} Getting it from the library…</p><div class="mact"><span class="sp"></span><button type="button" data-m="no">Cancel</button></div>`, m => {
    m.onclick = e => { const b = e.target.closest('[data-m]'); if (b || e.target.classList.contains('mback')) { BN.tok++; closeModal(); if (again) again(); } };
  }, 'wide');
  try { const r = await bundleFetch(entry); if (tok !== BN.tok) return; bundleShow(r.bundle, r.warnings, entry, again, () => bundleOpenEntry(entry, again)); }
  catch (e) { if (tok !== BN.tok) return; pkProblem(e && e.pk ? e.message : 'Something went wrong while opening the bundle.', () => bundleOpenEntry(entry, again), again); }
}
// a bundle that came as a file or as pasted text
function bundleOpenText(text, again) {
  let r; try { r = bundleClean(JSON.parse(String(text))); } catch (e) { pkProblem(e && e.pk ? e.message : 'That bundle could not be read.', null, again); return; }
  bundleShow(r.bundle, r.warnings, null, again, () => bundleOpenText(text, again));
}
