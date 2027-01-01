// Loads the app's scripts into an isolated VM context with a fake DOM, so several "devices" can run side by side.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { JS_ORDER, readJs } from '../build-app.mjs';
const code = JS_ORDER.map(readJs).join('\n');

// A value written into code that __run evaluates. JSON alone is not enough for code: the characters that can end a line or a tag are written as \uXXXX, which reads back as the very same value.
export const q = v => String(JSON.stringify(v)).replace(/[<>/\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export const clock = { t: Date.UTC(2026, 9, 8, 10, 0, 0) };
const nap = ms => new Promise(r => setTimeout(r, ms));
// Tests are self-contained: the app reaches the mock servers on this machine and nothing else, so a real site being slow or down can neither
// fail a test nor hold it up. (A test that wants an answer from elsewhere passes its own fetch to makeApp.)
const localFetch = (input, init) => {
  const u = new URL(String((input && input.url) || input), 'http://relative.invalid');
  if (['data:', 'blob:'].includes(u.protocol) || ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return fetch(input, init);
  return Promise.reject(new TypeError(`fetch failed (tests have no network: ${u.hostname})`));
};
// Waiting for the app's background work. A test never guesses how long it takes (a busy CI runner is many times slower than a laptop):
// until() waits for a condition; quiet() waits until `busy()` has stayed false for a moment, so work that is about to start gets to start.
// A minute is a hang: it is reported as one, instead of letting the next assertion fail in a puzzling way.
export async function until(done, what = 'the work to finish', limit = 60000) {
  for (const t0 = performance.now(); !done(); await nap(5)) if (performance.now() - t0 > limit) throw new Error(`gave up after ${limit / 1000} s waiting for ${what}`);
}
export async function quiet(busy, what = 'background work', limit = 60000) {
  const t0 = performance.now();
  for (let calm = 0, since = t0; calm < 5 || performance.now() - since < 30;) {
    await nap(5);
    if (busy()) { calm = 0; since = performance.now(); } else calm++;
    if (performance.now() - t0 > limit) throw new Error(`gave up after ${limit / 1000} s waiting for ${what}`);
  }
}
class FDate extends Date { static now() { return clock.t; } constructor(...a) { if (a.length) super(...a); else super(clock.t); } }

// a small in-memory IndexedDB (just the get / put / delete / getAllKeys the app uses), so attachments can be tested without a browser
export function fakeIndexedDB() {
  const kv = new Map(), store = { put: (v, k) => { kv.set(k, v); return { result: k }; }, add: (v, k) => { if (kv.has(k)) throw new Error('ConstraintError'); kv.set(k, v); return { result: k }; }, get: k => ({ result: kv.get(k) }), delete: k => { kv.delete(k); return { result: undefined }; }, getAllKeys: () => ({ result: [...kv.keys()] }) };
  return { kv, open() { const o = {}; setTimeout(() => { o.result = { createObjectStore() {}, transaction() { const tx = { objectStore: () => store }; setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return tx; } }; o.onsuccess && o.onsuccess(); }, 0); return o; } };
}
export function makeApp({ fetch = localFetch, store = {}, indexedDB, version, patch } = {}) { // patch(code): a changed copy of the app's source (a test can make a device that behaves like an older release) // version: what a built app reports as APP_VERSION (unbuilt code says 'dev')
  const els = {}, LST = {}, win = { addEventListener() {}, innerWidth: 1800, ...(version ? { OT: { version } } : {}) };
  const el = () => ({ innerHTML: '', value: '', dataset: {}, style: {}, textContent: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, focus() {}, select() {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, click() {}, querySelector: () => el(), querySelectorAll: () => [], setSelectionRange() {}, value: '' });
  const ctx = vm.createContext({
    Event: class { constructor(t, o) { this.type = t; Object.assign(this, o || {}); } },
    console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref && t.unref(); return t; }, clearTimeout, setInterval: () => 0, URL, URLSearchParams, Date: FDate, Math, JSON, Intl, Promise, fetch, btoa, atob, TextEncoder, TextDecoder, Blob, Response, DecompressionStream, CompressionStream, crypto: globalThis.crypto, Uint8Array, DataView, Map, Set, File, indexedDB,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }, get length() { return Object.keys(store).length; }, key: i => Object.keys(store)[i] ?? null },
    navigator: { language: 'en-GB', onLine: true, userAgent: '' }, location: { protocol: 'file:' },
    window: win,
    document: { querySelector: s => (els[s] ??= el()), querySelectorAll: () => [], addEventListener: (t, f) => (LST[t] ||= []).push(f), activeElement: null, hidden: false, title: '', documentElement: { dataset: {} }, body: { classList: { toggle() {}, add() {}, remove() {} } }, createElement: el },
  });
  const api = vm.runInContext((patch ? patch(code) : code) + `\n;({ md, mdInline, mdToggleLine, mdStats, parseQuick, quickAdd, toggleDone, newTask, render, renderMain, renderDetail, renderSide, U, P, COLL, get S() { return S; },
    stamp, flush, save, snapshot, fingerprint, mergeData, applyMerged, replaceAll, initSeen, getT, Sync, syncNow, syncBadge, syncStatusText, buildPayload, parsePayload, PROVIDERS, dav, hooks, undoMerge: undoMerge,
    nextDue, pSet, pToggle, checkReminders, reorder, sortTasks, scopeTasks, repeatKey, repeatLabel, noteBadge, titleHtml, notesHtml, ACT, mdEnter, mdFormat,
    tagChip, tagColor, setTagColor, renameTag, ttDays, ttItems, ttLayout, renderTimetable, ttDrop, toMin, fromMin, slotById, nextSlotDate, fmtDur, metaX, THEMES, applyTheme, migrate, ttRange, slotClashes, toggleDone, ACT,
    ganttRows, renderGantt, ganttDates, gtApply, gtStatus, gtPct, GT_COLS, gtCols, gtSetCols, gtDrop, uiToggle, uiFocus, uiNavDrop, pagesShown, uiMovePage, sectionsShown, sectionsAll, sectionTarget, secOf, viewsOf, uiMoveSection, SECTIONS, VIEW_TAB, vtabsHtml, skCycleView, clockPaint, UIC, uiSetWidth, listOf,
    sfx, SOUNDS, noteById, noteTitle, newNote, noteList, noteInput, renderNotes, NOTE_ACT, gtDetailHtml, gtSummary, openNoteExpand, APP_VERSION, ttView, ttStrip, mdHighlight, PROVIDERS, sigV4, sha256hex, bytesToB64, b64ToText, DAV_PRESETS, IMPORTERS, importParse, importApply, importDetect, draftCounts, csvParse, parseWhen, unzipEntries, readImportFiles, repeatFromText, rruleToRepeat, listTree, listDescendants, listLabel, listIds, projectListIds, projectOf, listIcon, LIST_ICONS, sortDir, tagFiltered, groupTasks, repeatDates, calItems, mxMove, mxOf, MQ, parseDur, pCustom, pAdd, pActive, pTick, fdHandler, fdStatus, habitGoal, habitProgress, streak, clockParts, HIST_ACT, histDetail, histFiltered, histNote, FIRE_MIN, fmtClock,
    TT_HH, TT_MINH, noteTitleSrc, noteTitleHtml, mdPlain, durHtml, durRead, remHtml, remRead, remLabel, remParts, REM_PRESETS, themeImport, themeScope, themeNormalise, themeList, customTheme, themeRemove, themeSectionHtml, themeFile,
    filesHtml, fileKind, fileMd, fileBadge, fileSize, FILE_KINDS, linkedNotes, linkedTasks, setLink, batchStart, batchApplyChanges, batchSnapshot, batchUndo, bIds, openBatchEdit, BATCH_ACT, renderTasks, openLinkPicker, linkedNotesHtml, noteLinksHtml,
    gtSvg, gtModel, gtPages, gtRaw, gtCol, gtAllCols, GT_ACT, editedCls, EDITED, editedText, fitTa, openTTSchedule, filesGC, noteSnippet, noteByTitle, todayStr, edSetMode, BATCH_ACT, themeSectionHtml,
    blkParse, blkSerialize, blkDoc, blkSrc, blkTurn, blkShortcut, blkSplit, blkMergeUp, blkMergeDown, blkReparse, blkFixGaps, blkMove, blkInsertAfter, blkDuplicate, blkLeaveList, liInfo, liShift, liToggle, liNext, liLevel,
    noteHomeOf, noteInScope, noteScopeValid, noteScope, noteSetHome, notesDetach, noteHomeValue, noteHomePatch, noteScopeCount, noteListHtml, projectOf, bannerCss, bannerClean, bannerSet, bannerHtml, bannerDraft, bannerOk, BANNER_GRADS,
    dataCounts, dataCountsText, wipeAll, backupMerge, widgetTasks, widgetSnapshot, cssHex, listOf, bedMenuItems, BED_CMDS,
    bgNorm, bgAmax, BG_DEF, BG_STYLES, BG_SHAPES, clampScale, zPct, ymd, pYmd, addDays, hmClamp, hmAddMonths, habitStartKey, habitDayStatus, hmLevel, hmDay, hmGrid, hmMonthLabels, hmSummary, hmDetailHtml, validKey, HM_WEEKS, HABIT_ACT, renderHabits, renderHabitMap, hmEnd, hAnchor,
    fmtMin, fmtTime, fmtRange, fmtHour, validHM, ttFitHH, dueLabel, TT_AUTO,
    nameFromPath, sniffFile, mimeFromName, classifyReadError, readPicked, pickFiles, filesAdd, fileDuplicate, fileReadError, FILE_MAX,
    IC, ICON_CATS, LIST_ICONS, iconAny, taskIcon, mdEmbed, mdNoteEmbed, rowHtml, treeSections, secKey, folded, homeStats, homeValid, homeApply, HOME_SCREENS, renderHome, homeProjectCard,
    scOf, scGet, scCfg, scCfgSet, scSeedPeriods, scPeriods, scLesson, scDayLessons, scWeekType, scRemove, scNowNext, scDue, schoolOn, scDays, isoWeekNo, renderSchool, scTabHtml, SC_ACT, ctxItems, ctxTask, ctxOpen, ctxClose, SK, skMatch, skCaps, skText, skParse, skKey, skRowsHtml, skLabel, skOn, openShortcuts, tplById, newTemplate, tplTokens, tplSyncVars, tplRender, tplDefaults, tplAsked, tplFor, tplStripHtml, tplAllTags, renderTemplates, tplEdit, tplToNote, tplToTask, TPL_ACT, TPL_BUILTIN, holOn, holColor, holName, holRange, holAll, holBand, holIn, holDlg, HOL_ACT, remsOf, remsSet, repeatMoreHtml, repeatDlg, excDlg, RECUR_ACT, bgPlan, bgTimeline, bgPlat, svcCfg, bgNative, svcSettingsHtml, prefGet, prefSet, a11yApply, A11Y_GROUPS, prefNewTask, openPrivacy, PRIVACY_MD, remEntries, remListHtml, quietShift, remItemLabel, lessonRemMin, tmEff, durEff, nextOcc, repeatFull, excOf, excList, excText,
    migrateClasses, classByToken, scAgenda, scNextLesson, scOff, scSetSkip, scSkipped, scSkipId, scLessonChoices, scHas, scName, scShort, scRoom, scSubj, scLessonName, scSpan, classRows, scWork, scWorkList, scDensity, scDayHtml, scTodayHtml, scGridHtml, scHeroHtml, scAgendaHtml, scWeekDates, fmtHM, SC_TABS, SC_NAMES, scLessonSheet, scWorkDlg,
    Vault, VAULT_CFG, VAULT_ENC, SYNC_KEY, SYNC_SEC, PREMERGE, KEY, vaultAvail, vaultOn, vaultScope, vaultHeader, vaultEnable, vaultDisable, vaultJoin, vaultSetScopes, vaultChangePass, vaultNewRecovery, vaultVerify, vaultLoadLocal, vaultOpenData, vaultAdoptKey, vaultAdoptHeader, vaultReseal, vaultStart, vaultLockNow, vaultUnlockWith, vaultSettingsHtml, vaultEnsureKey, vDrain, vSeal, vOpen, vSealBin, vOpenBin, vFile, vFileOpen, vIsEnv, vUnlockHeader, vRawDek, vNewHeader, vStrength, vRecoveryParse, vRecoveryText, vHeaderCheck, vRememberGet, vRememberPut, openRemote, sealPayload, syncSealTag, backupParse, snapList, snapSave, snapRestore, snapKeys, snapDownload, widgetLocked, filePut, fileGet, fileReseal, idb, saveSyncCfg, loadSyncCfg, syncSecretsLoad, syncSecretsDrain, premergeSave, premergeLoad, undoMerge, encMark, encTip, paintDock,
    wgLists, wgProjects, wgNotes, wgCal, wgTt, wgMx, wgHabits, wgCountdowns, wgFocus, wgRunCommand, wgBody, WG_KINDS, mqCandidates, motionApply, projectListIds,
    tzValid, tzParts, tzOffset, tzToUtc, tzDate, tzHM, tzAbbr, tzOffLabel, tzFull, tzFmt, tzLocal, tzOf, tzCity, tzNewZone, tzNormalise, tzRows, tzState, tzPlan, tzClass, tzSummary, tzOptions, scopeOptions, scopeHas, TZ_ACT,
    cdNormalise, cdMoment, cdDateFor, cdLeft, cdShort, cdBig, cdWhen, cdList, cdStripHtml, cdFromTask, cdById, CD_ACT, renderCountdowns, renderZones, renderKanbanPage,
    exDirty, exArm, exSendNow, exAsked, EX,
    kwNorm, kwWordNorm, kwSafeRegex, kwDue, kwReading, kwSpansOf, kwSpansLines, kwMirrorHtml, kwPresets, kwApply, kwTake,
    navKeys, navMove, navReorder, navHtml, navShown, navMoreOn, navButtonHtml, navSave, secsAll, scPut, HIST_KIND, NOTE_FMT, uiSidebarSettings,
    ctNormalise, ctIds, ctById, ctByName, ctByToken, ctKey, ctAvail, ctAvailText, ctNowIn, ctHasHours, ctTasks, ctNotes, ctClasses, ctIsClass, ctPeople, ctOf, ctSetLink, ctRenameRefs, ctCleanRefs, ctTeacherPush, ctTeacherPull, ctTeacherRecs, ctMigrateTeachers, ctMatch, ctVisible, ctProfileHtml, ctCard, ctListHtml, renderContacts, CT_ACT, ctPeopleHtml, ctNoteRowHtml, ctMentioned, ctMentionsIn, ctDelete, ctProfile, ctFilters, ctWeek, ctInitials, ctPickPeople,
    paletteItems, homeValid, homeApply, homeSelectHtml, xsNormalise, xeNormalise, xsFromTemplate, XS_TEMPLATES, XS_TYPES, xsVisible, xsBodyHtml, xsEntries, xsById, xsEntryById, xsDelete, csecEntries, csecOn, renderCustomSection, XS_ACT, xsShow, xsCmp, xsHref, xsEditEntry, xsEditSection,
    packParse, packClean, packInstall, packFromSections, packCounts, packPreview, packsSettingsHtml, packsSettingsAct, packsImportHtml, PACK_LIMIT, PACK_FORMAT, pkThemeVal, pkValue,
    PKL, pkCode, pkTyping, pkIndexClean, pkIndex, pkFind, pkFetchPack, pkSha, pkInstalled, pkMatches, pkRowHtml, pkProblem, packLibHtml, packLibAct, packCodeOpen, packLibraryOpen, packOpenEntry, packOpenText, PACK_MAX_BYTES, updNewer,
    kbNormalise, kbNewBoard, kbTasks, kbColOf, kbColumns, kbMove, kbMoveStep, kbAddTask, kbCurrent, kbById, kbCol, KB_PRESETS, KB_ACT, kbHome,
    bridgeCall, bridgeParseUrl, bridgeHandleUrl, brOpenUrl, brSendable, brCallbackOk, brHash, brCfg, BR_PERMS, BR_CMDS, bridgeSettingsHtml, BR_ACT, remEntries, tzAnchored, tzReflow, tzTaskSync, tzWatch, tzTaskOptions, srchGroups, srchWords, CAL_MODES, calMode, calGo, calIsGrid, calMoreItems, calView, vtabsHtml, P, WT, WATCH_PAGES, WATCH_ACT, watchCfg, watchAuto, watchOn, watchRound, watchBody, watchRender, watchApply, watchGo, watchAdd, watchLeave, watchSettingsHtml, wgTasksToday, updHave, updCfg, updParse, updNewer, updLink, updCheck, updAuto, updDue, updToggle, updAction, updSettingsHtml, updStatusHtml, UPD, UPD_API, UPD_PAGE, SFX, csoundSet, csoundLoad, csoundPlay, csoundStop, csoundRemove, csoundWipe, csoundHave, csoundSettingsHtml, csoundAction, csMeta, CS, CS_KEY, CS_MAX, sfxCtx, sfxDuration, fileOpen, pinList, pinInfo, pinsShown, pinActive, pinHere, pinKeyOf, pinToggle, pinMove, pinReorder, pinGo, pinsHtml, pinSettingsHtml, pinCtxItems, PIN_MAX, SET_TABS, SECTIONS, PAGES, VIEW_TAB, topHtml, histOn, actNew, actNormalise, actScope, actCount, actTally, actFocus, actBackfill, actPrune, histToggled, ST_KINDS, ST_ACTS, ST_RANGES, ST_PANELS, ST_ACT, stFilter, stEach, stCompute, stTrend, stHeat, stCards, stSvg, stScopeSet, stScopeName, stFilterSummary, stChange, stOffHtml, renderStats, renderHistory, historySettingsHtml, historySettingsInner, statsSettingsAct, skHeldGuard, skNav, skPageGo, skNavLabel, tactile, tactileOn, tactileCan, TACTILE, ctNormalise, md, tpProp, fmtDate, tlTags, tlParse, tlWith, tlRelated, tlAllTags, tlBlock, tlSection, tlRef, tlEmbed, tlProp, tlSig, tlFormHint, tlName, TL_KIND, TL_WORD, tagRefPick, tlDlg, cdNormalise, tpEmbed, tpOcc, tpParse, tpSyntax, tpChoices, tpFind, tpDone, tpSig, TP_PROPS, taskRefPick, taskRefInsert, toggleDone, navShown, navKeys, a11ySettingsHtml, sfx, B2, B2_ACT, B2_FIELDS, b2Start, b2Exit, b2Toggle, b2EditOpen, b2Apply, b2Delete, b2Undo, b2Recs, b2Kind, b2Paint, b2Snapshot, b2Tool, tbParse, tbCommit, tbUndo, tbPrompt, tbRange, tbTime, tbDays, tbDates, tbHeaderDate, tbRemind, tbLines, tbFindList, tbColour, tbIcon, tbPreviewHtml, tbTool, tbKindHere, TB_DOC, TB_EX, TB_KINDS, TB_ACT, tbOpen, prTool, prDocHtml, prTasksHtml, prNotesHtml, prBefore, prAfter, prOpts, prDialog, prPageKind, prCan, PR_ACT, PR_LIVE, batchApplyChanges, batchUndo, bIds, batchStart, batchToggle, openBatchEdit, __mock: (n, fn) => { eval(n + ' = fn'); }, actDays, actClear, actAdopt, __get: n => eval(n), __run: code => eval(code) })`, ctx);
  api.ev = src => vm.runInContext(src, ctx); // evaluate an expression in the app's scope: reaches every top-level function and const without listing it above
  api.store = store; api.els = els; api.LST = LST; api.win = win;
  // dispatch to the page-level listeners the app registered, with a fake event whose closest() answers from `hits` (selector -> element)
  api.fire = (type, hits = {}, extra = {}) => { const e = { target: { closest: s => hits[s] || null, classList: { contains: () => false }, ...extra.target }, preventDefault() {}, stopPropagation() {}, ...extra }; for (const f of LST[type] || []) f(e); return e; };
  // anything not listed above is looked up in the app's scope by name, so a test can call any top-level function or read any constant (A.pkuPlan(...), A.PACK_FORMAT)
  return new Proxy(api, { get: (t, k) => { if (k in t || typeof k !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(k) || k === 'then') return t[k]; try { return vm.runInContext(k, ctx); } catch (e) { return undefined; } } });
}
