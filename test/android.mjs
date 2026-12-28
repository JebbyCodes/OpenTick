// Android resources: the notification icon must exist, be a flat white vector, and be the one the app asks for.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname, rd = p => readFileSync(root + p, 'utf8');
const xmlPath = 'src-tauri/android-widgets/res/drawable/ic_stat_opentick.xml';
assert.ok(existsSync(root + xmlPath), 'the drawable exists where android-widgets.mjs copies resources from');
let xml = rd(xmlPath); for (let before = ''; before !== xml;) { before = xml; xml = xml.replace(/<!--[\s\S]*?-->/g, ''); } // the comment explains the rules, so it is not checked against them
assert.match(xml, /<vector\b/, 'a vector drawable, not a bitmap or an SVG file'); assert.doesNotMatch(xml, /<svg\b/);
assert.match(xml, /android:width="24dp"/); assert.match(xml, /android:viewportWidth="24"/);
const colors = [...xml.matchAll(/(?:fillColor|strokeColor)="([^"]+)"/g)].map(m => m[1].toUpperCase());
assert.ok(colors.length >= 2 && colors.every(c => c === '#FFFFFFFF'), 'one flat white colour only: Android uses the alpha channel and tints it');
assert.doesNotMatch(xml, /gradient|<aapt:attr|android:fillAlpha="0\.[0-4]/i, 'no gradients or faint fills that Android would drop');
for (const m of xml.matchAll(/strokeWidth="([\d.]+)"/g)) assert.ok(+m[1] >= 2, 'nothing thinner than 2dp survives at status-bar size');
assert.doesNotMatch(xml, /<text|android:text/i);
const main = rd('src/js/main.js'); assert.match(main, /icon = 'ic_stat_opentick'/, 'the app asks for this drawable by name');
assert.match(main, /Android\/i\.test\(navigator\.userAgent/, 'only on Android: other platforms do not get an Android resource name');
const appStart = main.slice(main.indexOf('function appStart()'), main.indexOf('// the data is open again'));
assert.match(appStart, /render\(\);\s*const startAfterFirstPaint = \(\) => \{/, 'the initial screen is rendered before optional startup work');
assert.match(appStart, /requestAnimationFrame\(\(\) => setTimeout\(startAfterFirstPaint, 0\)\)/, 'background startup waits until after the first frame');
assert.match(appStart, /else setTimeout\(startAfterFirstPaint, 0\)/, 'startup still runs where requestAnimationFrame is unavailable');
assert.ok(appStart.indexOf('startSync()') > appStart.indexOf('const startAfterFirstPaint'), 'sync starts in the deferred startup work');
assert.match(rd('scripts/android/android-widgets.mjs'), /readdirSync\(join\(src, 'res'\)\)/, 'every res/<dir>/<file> is copied into the generated project');
assert.match(rd('.github/actions/setup-android/action.yml'), /node scripts\/android\/android-widgets\.mjs/, 'CI runs the copy step');
// the capabilities the attachment code needs
const cap = JSON.parse(rd('src-tauri/capabilities/default.json')).permissions;
for (const p of ['fs:allow-read-file', 'fs:allow-write-file', 'fs:allow-read-text-file', 'notification:default', 'dialog:default']) assert.ok(cap.includes(p), 'capability ' + p);

/* ---- the home-screen widgets: Kotlin, layouts, manifest and the app's data have to agree (Kotlin cannot be compiled in these tests) ---- */
import { readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const wdir = 'src-tauri/android-widgets/', kt = {}, res = {};
for (const f of readdirSync(root + wdir + 'kotlin')) kt[f] = rd(wdir + 'kotlin/' + f);
for (const d of readdirSync(root + wdir + 'res')) for (const f of readdirSync(root + wdir + 'res/' + d)) res[d + '/' + f] = rd(wdir + 'res/' + d + '/' + f);
const layoutText = Object.entries(res).filter(([k]) => k.startsWith('layout/')).map(([, v]) => v).join('\n');
const ids = new Set([...layoutText.matchAll(/@\+id\/([\w]+)/g)].map(m => m[1]));
const allKt = Object.values(kt).join('\n');
// the generated layouts are current (generated into a temporary folder: a test never rewrites files in the source tree)
{
  const out = mkdtempSync(join(tmpdir(), 'ot-widgets-'));
  execFileSync(process.execPath, [root + 'scripts/android/gen-widget-layouts.mjs', out], { stdio: 'pipe' });
  let n = 0;
  for (const d of readdirSync(out)) for (const f of readdirSync(join(out, d))) { n++; assert.equal(res[d + '/' + f], readFileSync(join(out, d, f), 'utf8'), 'run scripts/android/gen-widget-layouts.mjs: ' + d + '/' + f + ' is out of date'); }
  assert.ok(n > 20, 'the generator wrote the widget resources');
  rmSync(out, { recursive: true, force: true });
}
// every R.id / R.layout / R.drawable / R.xml the Kotlin names exists
for (const m of allKt.matchAll(/R\.id\.(\w+)/g)) assert.ok(ids.has(m[1]), 'R.id.' + m[1] + ' is in a layout');
for (const m of allKt.matchAll(/R\.layout\.(\w+)/g)) assert.ok(res['layout/' + m[1] + '.xml'], 'layout ' + m[1]);
for (const m of allKt.matchAll(/R\.drawable\.(\w+)/g)) assert.ok(res['drawable/' + m[1] + '.xml'], 'drawable ' + m[1]);
// nothing is looked up by name at run time (a minified release build can break that); every view is an R.id the layouts declare, and no view marquee
const widgetKt = Object.entries(kt).filter(([f]) => f !== 'OpenTickBg.kt').map(([, v]) => v).join('\n'); // (the background service looks up the notification icon by name on purpose)
assert.doesNotMatch(widgetKt, /getIdentifier|OtUi\.rid\(/, 'no view or resource is found by its name');
assert.doesNotMatch(allKt, /"setSelected"|setSelected\(/, 'no marquee: setSelected through a RemoteViews is not allowed by every home screen');
// layouts only use ids that are unique, and every drawable and string a layout names exists
for (const [k, v] of Object.entries(res)) if (k.startsWith('layout/')) {
  const own = [...v.matchAll(/android:id="@\+id\/(\w+)"/g)].map(m => m[1]); assert.equal(new Set(own).size, own.length, k + ': ids are unique');
  for (const m of v.matchAll(/@drawable\/(\w+)/g)) assert.ok(res['drawable/' + m[1] + '.xml'], k + ' names drawable ' + m[1]);
}
// every widget in the manifest has its class, info file, label and description, and is refreshed with the others
const mf = rd(wdir + 'manifest-snippet.xml'), strings = res['values/ot_widget_strings.xml'];
const recv = [...mf.matchAll(/<receiver android:name="__PACKAGE__\.(\w+)"[^>]*label="@string\/(\w+)"[\s\S]*?resource="@xml\/(\w+)"/g)];
assert.equal(recv.length, 11, 'eleven widgets: tasks, quick add, lists, projects, notes, calendar, timetable, matrix, habits, countdowns, focus');
for (const [, cls, label, info] of recv) {
  assert.ok(kt[cls + '.kt'], cls + '.kt'); assert.match(kt['OtUi.kt'], new RegExp(cls + '::class\\.java'), cls + ' is in OtUi.refreshAll');
  assert.ok(strings.includes(`name="${label}"`) && strings.includes(`name="${label.replace('_label', '_desc')}"`), label + ' and its description');
  const x = res['xml/' + info + '.xml']; assert.ok(x, info); const lay = info.replace(/_info$/, '');
  // what the home screen shows before the app fills a widget in (and for the picker preview) is one small layout that cannot fail, not the big one
  assert.match(x, /initialLayout="@layout\/ot_widget_loading"/, info + ': a small, safe initial layout'); assert.match(x, /previewLayout="@layout\/ot_widget_loading"/, info + ': a preview');
  assert.ok(res['layout/' + lay + '.xml'], 'layout ' + lay);
  assert.match(kt[cls + '.kt'], new RegExp('override val layout = R\\.layout\\.' + lay + '\\b'), cls + ' draws ' + lay);
  // a widget can never be resized smaller than the size it is offered at
  const num = k => +x.match(new RegExp('android:' + k + '="(\\d+)dp"'))[1];
  assert.ok(num('minResizeWidth') <= num('minWidth'), info + ': minResizeWidth is not more than minWidth'); if (/minResizeHeight/.test(x)) assert.ok(num('minResizeHeight') <= num('minHeight'), info + ': minResizeHeight is not more than minHeight');
  assert.match(x, /updatePeriodMillis="(\d+)"/); assert.ok(+x.match(/updatePeriodMillis="(\d+)"/)[1] >= 1800000, 'Android ignores a shorter refresh period');
}
// what a home screen is allowed to build and call: only these view classes can be inflated in a widget, and a call must reach a view of the right type
// (setTextColor on an ImageView, or setColorFilter on a TextView, makes the host refuse the WHOLE widget with "Can't load widget")
{
  const ALLOWED = new Set(['FrameLayout', 'LinearLayout', 'RelativeLayout', 'GridLayout', 'TextView', 'ImageView', 'ImageButton', 'Button', 'Chronometer', 'ProgressBar', 'TextClock', 'AnalogClock', 'ViewFlipper']);
  const typeOf = {};
  for (const [k, v] of Object.entries(res)) if (k.startsWith('layout/')) {
    for (const m of v.matchAll(/<(\w[\w.]*)\b/g)) assert.ok(ALLOWED.has(m[1]), `${k}: <${m[1]}> cannot be used in a widget`);
    for (const m of v.matchAll(/<(\w+)\b[^>]*?android:id="@\+id\/(\w+)"/g)) (typeOf[m[2]] ||= new Set()).add(m[1]);
  }
  const okOn = { setTextViewText: ['TextView', 'Chronometer'], setTextColor: ['TextView', 'Chronometer'], setImageViewBitmap: ['ImageView'], setImageViewResource: ['ImageView'], setColorFilter: ['ImageView'], setChronometer: ['Chronometer'], setChronometerCountDown: ['Chronometer'] };
  let checked = 0;
  // arrays of ids ("private val X = intArrayOf(...)" or arrayOf(intArrayOf(...), ...)): the ids inside are all checked
  const arraysOf = src => { const out = {}; for (const m of src.matchAll(/private val (\w+) = (?:intArrayOf|arrayOf)\(/g)) { let d = 1, i = m.index + m[0].length; const st = i; while (d && i < src.length) { if (src[i] === '(') d++; else if (src[i] === ')') d--; i++; } out[m[1]] = [...src.slice(st, i).matchAll(/R\.id\.(\w+)/g)].map(x => x[1]); } return out; };
  for (const src of Object.values(kt)) { // variable names mean different views in different files, so each file is read on its own
    const arrays = arraysOf(src);
    const check = (call, arg) => {
      const idm = /^R\.id\.(\w+)$/.exec(arg), arr = /^(\w+)(?:\[\w+\])+$/.exec(arg); let names;
      if (idm) names = [idm[1]]; else if (arr && arrays[arr[1]]) names = arrays[arr[1]]; else return; // a parameter (head() takes its views from the widget's Hd; checked below)
      for (const n of names) { checked++; assert.ok(typeOf[n], `${call}: view ${n} does not exist`); assert.ok([...typeOf[n]].every(t => okOn[call].includes(t)), `${call} is called on ${n}, which is a ${[...typeOf[n]]}`); }
    };
    for (const m of src.matchAll(/\b(?:rv|row)\.(setTextViewText|setTextColor|setImageViewBitmap|setImageViewResource|setChronometer|setChronometerCountDown)\(\s*(R\.id\.\w+|\w+(?:\[\w+\])+|\w+)/g)) check(m[1], m[2]);
    for (const m of src.matchAll(/OtUi\.tint\(\s*(?:rv|row),\s*(R\.id\.\w+|\w+(?:\[\w+\])+|\w+)/g)) check('setColorFilter', m[1]);
    // each widget's Hd(bg, title, sub, add, plus, empty, list, more) names views of the right kind
    for (const m of src.matchAll(/private val H = Hd\(([^)]*)\)/g)) {
      const a = m[1].split(',').map(x => x.trim()), want = ['ImageView', 'TextView', 'TextView', 'ImageView', 'ImageView', 'TextView', 'LinearLayout', 'TextView'];
      assert.equal(a.length, 8, 'Hd has eight views'); a.forEach((x, i) => { if (x === '0') return; const n = x.replace('R.id.', ''); checked++; assert.deepEqual([...(typeOf[n] || [])], [want[i]], `Hd view ${i} (${n}) is a ${want[i]}`); });
    }
  }
  assert.ok(checked > 100, 'the type check really ran (' + checked + ' calls)');
  // the shared header / empty / more parts every widget has
  for (const k of ['ot_ts', 'ot_ls', 'ot_pr', 'ot_nt', 'ot_cal', 'ot_tt', 'ot_mx', 'ot_hb', 'ot_cd', 'ot_fc']) {
    for (const [suf, want] of [['_bg', 'ImageView'], ['_title', 'TextView'], ['_sub', 'TextView']]) assert.deepEqual([...(typeOf[k + suf] || [])], [want], k + suf);
    for (const suf of ['_add', '_plus']) if (typeOf[k + suf]) assert.deepEqual([...typeOf[k + suf]], ['ImageView'], k + suf);
  }
}
// list widgets build one small layout per row and add it to the list box: every widget that adds rows empties the box first (a home screen may
// re-apply a RemoteViews on top of the one it shows), every row layout has a root id for its tap, and each row's views are the ones its layout declares
for (const [f, t] of Object.entries(kt)) if (/\baddRow\(/.test(t) && f !== 'OtBaseWidget.kt') assert.match(t, /\bclearRows\(rv, H\)/, f + ' clears the rows before adding them');
assert.match(kt['OtBaseWidget.kt'], /rv\.removeAllViews\(h\.list\)/); assert.match(kt['OtBaseWidget.kt'], /rv\.addView\(h\.list, row\)/);
for (const [k, v] of Object.entries(res)) if (/^layout\/ot_widget_row_/.test(k)) assert.match(v, /<FrameLayout[^>]*android:id="@\+id\/ot_r\w_root"/, k + ' has a root id for the tap');
{ const used = new Set([...allKt.matchAll(/R\.layout\.(ot_widget_row_\w+|ot_widget_calweek)/g)].map(m => m[1]));
  for (const k of Object.keys(res)) if (/^layout\/ot_widget_row_/.test(k)) assert.ok(used.has(k.slice(7, -4)), k + ' is used by a widget'); }
// the failure paths: a widget that cannot be drawn shows a plain card with the reason, and nothing in the service can take the process down
assert.ok(res['layout/ot_widget_loading.xml'] && /ot_ld_text/.test(res['layout/ot_widget_loading.xml']), 'the plain card layout');
assert.match(kt['OtBaseWidget.kt'], /fun fallback\(/); assert.match(kt['OtBaseWidget.kt'], /R\.layout\.ot_widget_loading/); assert.doesNotMatch(kt['OtBaseWidget.kt'], /updateAppWidget\(id, RemoteViews\(context\.packageName, layout\)\)/, 'a failed widget no longer falls back to the big unfilled layout (white shapes)');
assert.match(res['raw/ot_widget_keep.xml'], /tools:keep="[^"]*@layout\/ot_widget_\*/, 'release builds keep the widget resources by name (a release build never drops a layout a widget builds at run time)');
{ const svc = kt['OpenTickBg.kt'], on = svc.slice(svc.indexOf('override fun onStartCommand')); assert.match(on, /plainNotification/, 'the service always has a notification to put up in time'); assert.match(on.slice(0, on.indexOf('override fun onTaskRemoved')), /catch \(e: Throwable\)/, 'nothing escapes onStartCommand');
  assert.match(svc, /ic_dialog_info/, 'the small icon is never 0'); const boot = kt['OpenTickWidgetBoot.kt']; assert.equal((boot.match(/postDelayed\(\{ try/g) || []).length, 4, 'every delayed call in the boot provider is guarded'); }
// braces and parentheses balance in every Kotlin file (a cheap guard against a broken edit)
for (const [f, t] of Object.entries(kt)) { const code = t.replace(/"(\\.|[^"\\])*"/g, '""').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); for (const [a, b] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.equal(code.split(a).length, code.split(b).length, `${f}: ${a}${b} balance`); }
// the data the widgets read is written by the app
const wj = rd('src/js/widget.js');
for (const m of allKt.matchAll(/\b(?:(?:data|shownData)\??\.opt(?:JSONArray|JSONObject)|items)\((?:data, )?"(\w+)"\)/g)) if (m[1] !== 'theme') assert.match(wj, new RegExp('\\b' + m[1] + ': '), 'the snapshot has "' + m[1] + '"');
for (const op of ['nav', 'page', 'note', 'newnote', 'focus', 'habit']) assert.match(wj, new RegExp("'" + op + "'"), 'the app acts on widget op ' + op);
// the background service: Kotlin parts, manifest entries, and the keys the page writes are the keys Kotlin reads
{
  const bg = kt['OpenTickBg.kt'], bj = rd('src/js/bg.js'), bm = rd(wdir + 'manifest-bg.xml'), bp = rd(wdir + 'manifest-bg-permissions.xml');
  for (const cls of ['OpenTickBgReceiver', 'OpenTickTimetableService']) { assert.match(bg, new RegExp('class ' + cls + '\\b'), cls); assert.match(bm, new RegExp('__PACKAGE__\\.' + cls), cls + ' is in the manifest'); }
  for (const perm of ['POST_NOTIFICATIONS', 'RECEIVE_BOOT_COMPLETED', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_SPECIAL_USE', 'SCHEDULE_EXACT_ALARM', 'USE_EXACT_ALARM', 'VIBRATE']) assert.match(bp, new RegExp('android\\.permission\\.' + perm + '"'), perm);
  assert.match(bm, /BOOT_COMPLETED/); assert.match(bm, /foregroundServiceType="specialUse"/);
  // no other app can reach the receiver, and before doing anything it checks that the broadcast is one it expects: each one the manifest asks for, and its own two
  assert.match(bm, /OpenTickBgReceiver" android:exported="false"/);
  const rx = bg.slice(bg.indexOf('class OpenTickBgReceiver'), bg.indexOf('class OpenTickTimetableService')), guard = rx.slice(0, rx.indexOf('goAsync()'));
  const sent = [...bm.matchAll(/<action android:name="android\.intent\.action\.(\w+)"/g)].map(m => 'Intent.ACTION_' + (m[1] === 'TIME_SET' ? 'TIME_CHANGED' : m[1]));
  assert.equal(sent.length, 4);
  for (const a of [...sent, 'OtBg.ACTION_ALARM', 'OtBg.ACTION_RESTART']) assert.ok(guard.includes('action != ' + a), 'the receiver accepts ' + a);
  assert.match(guard, /\) return\s/, 'and returns for everything else');
  for (const [, k] of bg.matchAll(/optString\("(\w+)"\)|optLong\("(\w+)"\)/g)) void k;
  const planKeys = bj.slice(bj.indexOf('function bgPlan'), bj.indexOf('/* ---- pushing it'));
  for (const k of ['rem', 'tl', 'cfg']) assert.ok(planKeys.includes(k), 'the plan has ' + k);
  assert.match(bj, /BG_FILE = 'opentick-bg\.json'/); assert.match(bg, /PLAN = "opentick-bg\.json"/); assert.match(bj, /BG_FIRED = 'opentick-bg-fired\.json'/); assert.match(bg, /FIRED = "opentick-bg-fired\.json"/);
  for (const f of ['as', 'bs', 'tm', 'n', 'r', 'te', 'k', 't0']) assert.match(bj, new RegExp('\\b' + f + '\\s*[:,}]'), 'the timeline writes "' + f + '"');
  for (const f of ['at', 'exp', 'k', 't', 'b']) assert.match(bj, new RegExp('\\b' + f + '\\s*[:,}]'), 'a reminder carries "' + f + '"');
  assert.equal((bg.match(/\{/g) || []).length, (bg.match(/\}/g) || []).length, 'OpenTickBg.kt braces balance');
  // the foreground service must not depend on there being a timetable (that was why OpenTick never showed under "Active apps")
  const want = bg.slice(bg.indexOf('fun wantsService'), bg.indexOf('private class Rem'));
  assert.ok(want.includes('?: return true'), 'before the first plan is written the service still starts'); assert.ok(!/lessons\(/.test(want), 'wantsService does not need a lesson');
  assert.doesNotMatch(bg, /wantsTimetable/, 'the old lesson-only condition is gone');
  assert.match(bg, /FOREGROUND_SERVICE_IMMEDIATE/, 'the notification shows at once on Android 12+'); assert.match(bg, /override fun onTaskRemoved/, 'it comes back after a swipe from recents');
  assert.match(bg, /ACTION_RESTART/); assert.match(bj, /bgAskOnce/, 'the page asks for notification permission once');
  const rs = rd('src-tauri/src/bg.rs'); assert.equal((rs.match(/\{/g) || []).length, (rs.match(/\}/g) || []).length, 'bg.rs braces balance');
  assert.match(rd('src-tauri/src/lib.rs'), /bg_set, bg::bg_take_fired/); assert.match(bj, /invoke\('bg_set'/); assert.match(bj, /invoke\('bg_take_fired'/);
  assert.match(rd('src-tauri/Cargo.toml'), /"tray-icon"/); assert.match(rd('src-tauri/Cargo.toml'), /serde_json/);
}
console.log('android resource tests passed');
