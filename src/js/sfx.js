'use strict';
/* OpenTick sound effects: short cues synthesized with the Web Audio API, so there are no audio files to ship or cache.
   Per device (S.settings.sound): { on, vol, haptic }. Browsers only allow audio after a tap or key press, so the audio
   context is created, and resumed, on the first pointer / key event. */
const SFX = { ctx: null, master: null, last: {} };
// note = [frequency Hz, start s, length s, wave, gain, bell]; "bell" adds a soft overtone for a glassy ring
const SOUNDS = {
  done: { label: 'Task complete', n: [[659.25, 0, .16, 'sine', 1, 1], [987.77, .075, .34, 'sine', .95, 1], [1318.5, .15, .5, 'sine', .35, 1]], buzz: [12] },
  undo: { label: 'Reopen', n: [[392, 0, .09, 'triangle', .8], [311.13, .07, .14, 'triangle', .7]], buzz: [8] },
  tick: { label: 'Tick (subtask, checklist)', n: [[1046.5, 0, .07, 'triangle', .7]], buzz: [6] },
  add: { label: 'Task added', n: [[523.25, 0, .07, 'sine', .8], [783.99, .06, .12, 'sine', .8]], buzz: [6] },
  sched: { label: 'Scheduled', n: [[587.33, 0, .06, 'sine', .8], [880, .05, .1, 'sine', .7]], buzz: [8] },
  trash: { label: 'Deleted', n: [[330, 0, .08, 'triangle', .9], [196, .06, .18, 'triangle', .8]], buzz: [14] },
  start: { label: 'Timer start', n: [[660, 0, .09, 'sine', .9, 1]], buzz: [10] },
  chime: { label: 'Timer / reminder', n: [[523.25, 0, .3, 'sine', .9, 1], [659.25, .18, .3, 'sine', .9, 1], [783.99, .36, .3, 'sine', .9, 1], [1046.5, .54, .9, 'sine', .9, 1]], buzz: [30, 60, 30] },
  streak: { label: 'Streak', n: [[523.25, 0, .12, 'triangle', .8, 1], [659.25, .09, .12, 'triangle', .8, 1], [783.99, .18, .14, 'triangle', .8, 1], [1046.5, .28, .55, 'sine', 1, 1], [1318.5, .36, .5, 'sine', .4, 1]], buzz: [10, 40, 10, 40, 24] },
  error: { label: 'Error', n: [[196, 0, .11, 'square', .35], [174.6, .12, .16, 'square', .35]], buzz: [40, 40, 40] },
};
const sfxDuration = k => (k === 'chime' && typeof CS !== 'undefined' && CS.buf && csMeta() ? CS.buf.duration : SOUNDS[k] ? Math.max(0.2, ...((typeof plookSound === 'function' && plookSound(k)) || SOUNDS[k]).n.map(n => n[1] + n[2])) : 0.3) + 0.1; // seconds a cue lasts, so a play button can show "playing" for as long
const sfxCfg = () => (S.settings && S.settings.sound) || { on: true, vol: 0.7, haptic: true };
function sfxCtx() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!SFX.ctx) {
      SFX.ctx = new AC();
      SFX.master = SFX.ctx.createGain();
      const comp = SFX.ctx.createDynamicsCompressor(); // keeps several quick cues from clipping
      SFX.master.connect(comp); comp.connect(SFX.ctx.destination);
    }
    if (SFX.ctx.state === 'suspended' && SFX.ctx.resume) SFX.ctx.resume();
    return SFX.ctx;
  } catch (e) { return null; }
}
function sfxPlay(name) {
  if (name === 'chime' && typeof csoundPlay === 'function' && csoundPlay()) return true; // the sound the person chose (csound.js), when there is one
  const def = (typeof plookSound === 'function' && plookSound(name)) || SOUNDS[name], ctx = sfxCtx(); if (!def || !ctx) return false; // a theme's own notes (packlook.js) when it has them
  const now = ctx.currentTime + 0.01, vol = Math.max(0, Math.min(1, +sfxCfg().vol)) ** 1.6 * 0.4;
  SFX.master.gain.setValueAtTime(vol, now);
  for (const [f, at, len, wave, g = 1, bell] of def.n) {
    const voice = (freq, gain, type) => {
      const o = ctx.createOscillator(), e = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, now + at);
      e.gain.setValueAtTime(0.0001, now + at);
      e.gain.linearRampToValueAtTime(gain, now + at + 0.008);            // quick attack: no click
      e.gain.exponentialRampToValueAtTime(0.0001, now + at + len);       // natural decay
      o.connect(e); e.connect(SFX.master); o.start(now + at); o.stop(now + at + len + 0.05);
    };
    voice(f, g, wave);
    if (bell) voice(f * 2.01, g * 0.22, 'sine');
  }
  return true;
}
/* ---------- tactile feedback (Settings → Accessibility, off by default) ----------
   A short buzz for what you do: a light tap when you press a button, a firmer pattern when something is finished, deleted or goes wrong. It does not depend
   on the sound setting (it is for people who turn the sound off, or cannot hear it), and "Vibrate on phones" under Sound is left as it was. Per device, like the other
   accessibility options.

   Two ways to reach the motor (0.12.0 — before it, only the second, and it was too faint to feel on many phones and absent on iPhone and iPad):
   1. the apps' own haptics (tauri-plugin-haptics): the Taptic Engine on iPhone, the vibrator's effects on Android. Used whenever the app shell has it;
   2. the web page's navigator.vibrate (Android browsers, web apps, and the Android app if the first is unavailable). Pulses are 15–50 ms at the default strength
      (a 6–14 ms pulse, what 0.11 sent, is below what most vibration motors can start and stop in), and "Tactile strength" scales them.
   Computers and iPhones/iPads in a browser cannot vibrate; the setting says so instead of doing nothing quietly. */
const TACTILE = { tap: [15], tick: [16], add: [20], sched: [22], done: [32, 55, 20], undo: [20], trash: [45], start: [26], chime: [45, 70, 45], streak: [20, 55, 20, 55, 45], error: [55, 55, 55], press: [28] };
const TAC_LEVEL = { light: 0.6, medium: 1, strong: 1.9 };
const TAC = { bad: false, last: 0 };
const tactileOn = () => !!(S && S.settings && S.settings.a11y && S.settings.a11y.tactile);
const tactileLevel = () => { const l = S && S.settings && S.settings.a11y && S.settings.a11y.tacLevel; return TAC_LEVEL[l] ? l : 'medium'; };
const tactileScale = pat => pat.map((n, i) => i % 2 === 0 ? Math.max(10, Math.round(n * TAC_LEVEL[tactileLevel()])) : n); // pulses grow, the pauses between them do not
const tactileNative = () => { try { const T = typeof TAURI === 'function' ? TAURI() : null; return !TAC.bad && !!(T && T.core && T.core.invoke) && (isAndroidApp() || isIosApp()); } catch (e) { return false; } };
const tactileCan = () => tactileNative() || (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function');
// which feel the app shell is asked for, per kind and strength: [command, argument]
const TAC_NAT = { tap: 'sel', tick: 'sel', press: 'imp:light', add: 'imp:light', sched: 'imp:light', undo: 'imp:light', start: 'imp:medium', trash: 'imp:heavy', done: 'not:success', error: 'not:error', chime: 'not:warning', streak: 'not:success' };
const TAC_STEP = ['soft', 'light', 'medium', 'heavy', 'rigid'];
function tactileNativeCmd(kind) {
  const base = TAC_NAT[kind] || 'sel', lv = tactileLevel(), [t, v] = base.split(':');
  if (t === 'not') return ['notification_feedback', { type: v }];
  if (t === 'sel') return lv === 'light' ? ['selection_feedback', {}] : ['impact_feedback', { style: lv === 'strong' ? 'medium' : 'light' }];
  const i = TAC_STEP.indexOf(v); return ['impact_feedback', { style: TAC_STEP[Math.max(0, Math.min(TAC_STEP.length - 1, i + (lv === 'strong' ? 1 : lv === 'light' ? -1 : 0)))] }];
}
// one buzz of the named kind (a key of TACTILE); true when it was asked of the device
function tactile(kind = 'tap', force) {
  try {
    if (!(force || tactileOn()) || !tactileCan()) return false;
    const t = Date.now();
    if (!force && kind === 'tap' && t - TAC.last < 40) return false; TAC.last = t;
    if (tactileNative()) {
      const [cmd, args] = tactileNativeCmd(kind);
      TAURI().core.invoke('plugin:haptics|' + cmd, args).catch(() => { TAC.bad = true; if (typeof navigator !== 'undefined' && navigator.vibrate) { try { navigator.vibrate(tactileScale(TACTILE[kind] || TACTILE.tap)); } catch (e) { /* no motor */ } } }); // (a shell without the plugin: from now on the web page's vibration)
      return true;
    }
    navigator.vibrate(tactileScale(TACTILE[kind] || TACTILE.tap)); return true;
  } catch (e) { return false; /* a buzz is a nicety, never a failure */ }
}
// a plain buzz of about so many milliseconds, for the things that always buzz (a long press picking something up): the app's haptics when there are some
function buzz(ms) {
  try {
    if (tactileNative()) { TAURI().core.invoke('plugin:haptics|vibrate', { duration: Math.max(25, ms | 0) }).catch(() => { TAC.bad = true; }); return; }
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(Math.max(20, ms | 0));
  } catch (e) { /* a buzz is a nicety */ }
}
// play a named cue; honours the on/off setting, and never throws
function sfx(name, force) {
  try {
    const c = sfxCfg(), tac = !force && tactileOn();
    if (tac && TACTILE[name]) tactile(name); // the cue is felt even when the sound is off
    if (!force && c.on === false) return;
    const t = Date.now(); if (!force && SFX.last[name] && t - SFX.last[name] < 45) return; SFX.last[name] = t;
    sfxPlay(name);
    if (!force && !tac && c.haptic !== false && SOUNDS[name] && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(SOUNDS[name].buzz);
  } catch (e) { /* sound is a nicety, never a failure */ }
}
function sfxUnlock() { if (sfxCfg().on !== false) sfxCtx(); }
if (typeof document !== 'undefined' && document.addEventListener) {
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, sfxUnlock, { passive: true, capture: true });
  // a light tap under the finger for anything that can be pressed (touch and pen only: a mouse click needs no buzz)
  const TAC_SEL = 'button,a[href],[data-act],[data-m],[role=button],[role=tab],summary,select,input[type=checkbox],input[type=radio],.chk,.pg,.nav,.task,.card,.blk,.chip';
  document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || e.isPrimary === false || !tactileOn()) return; const t = e.target; if (t && t.closest && t.closest(TAC_SEL) && !t.closest('[disabled],[aria-disabled=true]')) tactile('tap'); }, { passive: true, capture: true });
}
