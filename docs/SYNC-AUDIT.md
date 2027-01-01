# Encryption, sync and statistics audit (0.9.1)

This is the audit behind release 0.9.1. It records what was found in the code, what was changed, and what is **still open**. Every statement about behaviour
names the test that checks it; a row marked *pending* describes something that is not finished in this release.

## 1. What the encryption is

OpenTick's optional vault (`src/js/vault.js`) is **end-to-end encryption, not only encryption at rest**:

* One random 256-bit data key (DEK) encrypts the data with AES-256-GCM (Web Crypto; no home-made primitives, no dependencies). A fresh 96-bit nonce is used for
  every blob, and the associated data binds a blob to this vault and to its purpose (`local`, `sync`, `backup`, `snapshot`, `file`, `cred`, `premerge`), so a
  blob cannot be passed off as another kind.
* The DEK is stored only *wrapped*: by a key derived from the passphrase (PBKDF2-HMAC-SHA256, 600 000 rounds, random salt) and, if the person made one, by a
  recovery key. In memory it is a non-extractable `CryptoKey`.
* The sync server (WebDAV, GitHub, file) only ever receives the sealed envelope. A new device joins by typing the passphrase; nothing else is shared.
* Three scopes are chosen independently: **device** (stored data, attachments, automatic restore points, sync logins), **backups** (exported files) and **sync**
  (the cloud copy).
* Everything added in 0.9.1 is an ordinary record of a collection in `COLL`, so it travels inside the same sealed payload and is covered by the same scopes:
  pack installs, permission decisions, pack activity, pack reminders, shortcuts, the statistics tally and the synced preferences.
  `test/syncall.mjs` enforces this: it iterates `COLL` and fails for a collection that has no factory, that does not arrive on a second device, or that leaves a
  readable trace in the cloud file.

**Key handling.** Changing the passphrase or the recovery key re-wraps the *same* DEK (header version `hv` goes up), so existing backups and devices keep working.
There is no in-place rotation of the DEK itself: to get a new DEK, turn encryption off and on again, which re-seals everything (`vaultDisable`, `vaultEnable`,
`vaultReseal`; attachments through `fileReseal`). The cryptographic parameters were not changed in 0.9.1.

**Analytics.** The app sends none. The pack-library usage statistics of OpenTick-Packs (a separate project, opt-in, anonymous) never include user content, keys
or pack data.

### Metadata that cannot be encrypted

| Where | What is readable | Why |
|---|---|---|
| Cloud file envelope | `app`, `kind`, `schema`, `enc` (sealed), the time it was written (`at`), the vault id, the key-derivation parameters and salt, the wrapped keys (useless without the passphrase), the header version, the compression flag and the nonce `iv`; the data itself is `ct` | a new device needs them to derive the key before it can open anything |
| Cloud file / folder | the file name `opentick.json`, its size and modification time, and so when you sync | the storage provider sees them |
| This device, `opentick.vault.v1` | the same header, the scopes, the auto-lock setting, the device-only choices (“remember me”, “widgets may show today”, “tray may show the timetable”), and the **name of the last theme** (so the lock screen can be drawn in it) | needed before unlock; the device-only choices are never in the synced header or in a backup |
| This device, `opentick.sync.v1` | provider, server address, folder, this device's random id, last-sync time | the logins are not in it: they are sealed in `opentick.sync.v1.sec` or kept in the OS secure store (see the table below) |
| This device, `opentick.notescroll.v1` | per note and per view (blocks / write / preview): the scroll offset and the scrollable height it was taken at; the note that was open last; the notes list's offset. Note ids and numbers only, never text; at most 150 notes (the least recently used go); a deleted note is forgotten | a position on one screen means nothing on another (different width, font, window), so it is never synced, backed up or exported; erased with “delete everything” |
| This device, `opentick.log.v1` | the diagnostic log's two choices: how much detail (Off / Errors / Warnings / Information / Debug / Trace) and the size limit (1–10 MB). The log itself is a file in the app's data folder (`logs/opentick.log` and `opentick.1.log`) or, in a browser, a store inside the browser | a log describes one device's problems and is useful only there; it never holds task, note or contact text or a secret (see `docs/DIAGNOSTICS.md`), is never synced, backed up or exported, and is not cleared by “delete all data” or an encryption reset |
| This device, `opentick.liblink.v1` | one flag: “open library links in this app” (registers the `opentick://` link on Windows and Linux) | device-only choice, never synced or exported |
| This device, `opentick.libacct.v1` (0.10.1) | if a device is linked to the library website's optional account: the library service's address (taken from the library's own index), the device id the service gave it, the device's name, the time it was linked, one choice (“share installed packs”, off by default) and when and whether the last list was sent. The device's **private key** is in the browser's IndexedDB (`libacct-key`) as a *non-extractable* key: no code in the app can read it back, only use it to sign | device-only, **never synced, exported or put in a backup**; a key shared between devices would let one device speak for another. Unlinking, “Delete all data” and a service that says the device was removed all delete both |
| This device, `opentick.wcmd` | the last widget → main-window command (a task id or a page name), until the next one overwrites it | cross-window message |

Without encryption turned on nothing is sealed: the sync file is plain JSON, as it always was.

## 2. Audit matrix

"Sealed" = covered by the vault scopes above when they are on. "Merge" is what happens when two devices have the record. `COLL` is the list the whole app derives
`snapshot`, `mergeData`, `applyMerged`, `EMPTY_DATA`, `parsePayload`, `fingerprint` and `replaceAll` from, so a record in it cannot be forgotten by one of them.

| Data | Lives in | Synced | Sealed | Merge | Deletion | Verified by |
|---|---|---|---|---|---|---|
| Tasks (incl. due dates, reminders, subtasks, file *metadata*) | `S.tasks` | yes | yes | newest edit per record | tombstone | `test/sync.mjs`, `test/syncall.mjs` |
| Notes | `S.notes` | yes | yes | newest edit | tombstone | same |
| Habits and check-ins | `S.habits` | yes | yes | per day, so ticks on two devices both survive | tombstone | `test/sync.mjs` |
| Calendar entries | the calendar has no records of its own: it shows tasks with dates, timetable slots (`S.slots`), classes (`S.school`) and countdowns (`S.countdowns`) | yes | yes | newest edit | tombstone | `test/syncall.mjs` |
| Projects | `S.projects` | yes | yes | newest edit | tombstone | `test/syncall.mjs` |
| Lists (and sublists), tags | `S.lists`, `S.tags` | yes | yes | newest edit | tombstone | `test/syncall.mjs` |
| Templates, time zones, boards, contacts | `S.templates`, `S.zones`, `S.boards`, `S.contacts` | yes | yes | newest edit | tombstone | `test/syncall.mjs` |
| Timetable slots, school classes, countdowns | `S.slots`, `S.school`, `S.countdowns` | yes | yes | newest edit | tombstone | `test/syncall.mjs` |
| Deleted-record markers | `S.tomb` (id → time of deletion) | yes, inside every sync file | yes | the later time per id; kept 180 days | – | `test/sync.mjs`, `test/syncall.mjs` |
| Schema marker of the saved data | `S.v` | no: it is the *local* migration level, rebuilt by `migrate()` on every load; the sync file carries its own `schema` (§3.7) | – | – | – | `test/syncaudit.mjs` §3 |
| Statistics, old per-device tally | `S.activity` | no, adopted once into `S.acts` (§3.1) | yes, on the device | – | – | `test/stats-sync.mjs` |
| Custom sections and their entries (what packs fill) | `S.csections`, `S.centries` | yes | yes | newest edit | tombstone | `test/syncall.mjs`, `test/v080.mjs` |
| Drawings (vector strokes of a sketch in a note, an entry or a pack; 0.11) | `S.drawings` | yes | yes | newest edit | tombstone | `test/syncall.mjs`; a file holding a drawing is written as **schema 9**, so an older device refuses it and writes nothing instead of dropping the drawing (`test/syncaudit.mjs`) |
| Pack installation state, versions, configuration | `S.packs` | collection travels | yes | newest edit | tombstone | `test/syncall.mjs`, `test/packstate.mjs` (install record, switching off and on, removing keeps the data, a removal stands, adding again, deleting the data) |
| Pack permission decisions and scopes | `S.pkperms` | collection travels | yes | never widen (`COLL_MERGE.pkperms`): the later revocation wins, a grant made without knowing about it counts for nothing, two grants keep only the scope they share | tombstone | `test/syncall.mjs`, `test/packperm.mjs` (merge laws, revocation, enforcement at the API) |
| Pack activity history | `S.pkact` | collection travels | yes | newest edit; events are history, never re-run (an event has one id, so it is never doubled) | tombstone | `test/syncall.mjs`, `test/packperm.mjs` |
| Pack reminder definitions and states | `S.pkrem` | collection travels | yes | configuration: newest edit; acknowledgements: dismissed > snoozed > shown, then newest; one-off reminders: newest per item | tombstone | `test/syncall.mjs`, `test/packrem.mjs` |
| Keyboard shortcuts | `S.shortcuts` | collection travels | yes | newest edit | tombstone | `test/syncall.mjs`, `test/shortcuts.mjs` |
| Calculated fields, conditions, groups, templates | part of the section's field definitions in `S.csections`. A calculated **value** is never stored: every device works it out from the other fields | yes | yes | newest edit of the section | with the section | `test/xfields.mjs` |
| Links from a pack's entry to tasks and notes | `links` on the entry (`S.centries`) | yes | yes | with the entry | with the entry | OpenTick-Packs `test/reading-tracker.test.mjs` (the links arrive on a second device through the real encrypted sync file) |
| Records a pack created, changed or deleted (any section: tasks, notes, habits, projects, contacts, countdowns, classes, lessons, lesson times, time zones, templates, lists, weekly slots; 0.10.2) | the section's own data (`S.tasks`, `S.notes`, `S.habits`, `S.projects`, `S.contacts`, `S.countdowns`, `S.school`, `S.zones`, `S.templates`, `S.lists`, `S.slots`); *who made them* is in the activity history (`S.pkact`), which holds ids and results, never contents | yes | yes | newest edit; an edit newer than a deletion brings the record back | tombstone, found by the usual diff in `flush()` (a class takes its lessons with it, as when a person deletes one) | `test/allsections.mjs` (every section, deletion, Undo that never overwrites newer work, the merge laws); | `test/packperm.mjs`; OpenTick-Packs `test/reading-tracker.test.mjs` (a task made on one device counts as the pack's own on the other, and is not made twice) |
| **User preferences** | `S.settings` ↔ `S.prefs` | **yes (new)** | yes | newest change per key (see §3) | resetting settings propagates | `test/prefs-sync.mjs` |
| **User-facing statistics** | `S.acts` | **yes (new)** | yes | per key, the larger count | Reset statistics propagates | `test/stats-sync.mjs` |
| Attachment metadata (name, type, size) | on the record that owns the file | yes | yes | with the record | with the record | `test/syncall.mjs` |
| Attachment **bytes** | IndexedDB `file:<id>` | **no** (see §4) | yes, on the device when device encryption is on | – | removed with the record | `test/vault.mjs` (the attachment is stored sealed) |
| Focus-timer log | `S.pomo` | yes | yes | union | – | `test/sync.mjs` |
| History list ("what changed on this device") | `S.history` | no, on purpose | yes, on the device | – | – | `test/stats-sync.mjs` §3 |
| Which reminders have fired here | `S.fired` | no, on purpose | yes, on the device | – | – | – |
| Device settings (layout and sizes, pinned views, background services, bridge, update checks, e-ink and watch layouts, sounds, the recording switch of History, vibration, view state) | `S.settings` | no, on purpose | yes, on the device | – | – | `test/prefs-sync.mjs` checks each stays put |
| Sync logins, and the logins for backup servers, the notifier and calendars | `opentick.sync.v1.sec`, `opentick.cred.*` | no | never stored as readable text (passphrase, else OS secure store, else this device's key; the exception is plain http from another machine, where the browser has no encryption) | – | – | `test/secret.mjs`, `test/vault.mjs` |
| Automatic backups: where, whether on, last/next time, errors | localStorage `opentick.backup.v1` (and, in a browser, the folder handle in IndexedDB `backup-dir`; a lock `opentick.backup.lock` while one runs) | **no, on purpose**: not in `S`, not in an export, not in the sync file, and a restore cannot switch it on | not sealed (a folder path and times; no credentials) | – | – | `test/backup.mjs` §2, §12 |
| Cloud backup accounts (Google Drive, OneDrive, Dropbox) | localStorage `opentick.cloud.v1` (names, client ID you pasted) and `opentick.cloud.v1.sec` (access/refresh tokens, Google client secret if you supplied one) | **no, on purpose**: never in `S`, an export, the sync file or anything a pack can call | never stored as readable text: sealed with the device passphrase when device encryption is on (re-sealed with the sync logins by `saveSyncCfg`), otherwise in the OS secure store, otherwise sealed with a non-extractable key of this device; erased by “start again on this device” | – | Disconnect revokes where the service allows and deletes them | `test/cloudbk.mjs` §6–§7, §9 |
| Automatic backups: how often and how many | `S.settings.backup` (`freq`, `keep`) | yes (`PREF_SYNC.backup`) | yes | newest change | resetting settings propagates | `test/backup.mjs` §12 |
| The backup files themselves | the chosen folder (or cloud account) | – | sealed exactly like an export when the `backup` scope is on; **never written plain while it is on** (`test/backup.mjs` §6) | – | only files with our own name pattern, only after a newer one was saved | `test/backup.mjs` §4–§6 |
| Restore points and the pre-merge copy | IndexedDB `snap:*`, `…premerge` | no | sealed with the `snapshot` / `premerge` scopes | – | – | `test/vault.mjs` |
| Exports (backup file) | a file | – | sealed when the `backup` scope is on | – | – | `test/vault.mjs` |

### 2a. Every key of `S.settings`

`test/syncaudit.mjs` §4 fails if a key of `S.settings` is not named in this file, so a new setting cannot be added without deciding, here, whether it travels.
"Synced" means it is in the allow-list `PREF_SYNC` (`core.js`) and so becomes a record of `S.prefs`; a key that is not in the list is never uploaded and nothing
a remote record says can reach it.

| Setting | Synced | What it is |
|---|---|---|
| `theme`, `customThemes`, `themeOpts`, `look`, `iconSet`, `dateFmt` | yes | appearance and date format |
| `themeV` | no | migration marker of the theme default; recomputed per device |
| `sort`, `group`, `weekStart`, `tasks`, `quiet`, `digest`, `tips`, `keys`, `clock`, `tz`, `qb` | yes | what the person chose for sorting, grouping, first weekday, new-task defaults, quiet hours, digest, tips, keyboard hints, clock, home time zone, quick buttons |
| `secLook` | yes | a section's own name, icon and colour (Settings → Appearance → Sidebar & sections); `{ <section id>: { name, icon, color } }` |
| `kw` | yes | whether keywords are coloured while you type, the colour of each kind, and your own keywords (Settings → Tasks & input → Keywords & colours); `{ on, legend, colors: { <kind>: '#rrggbb' }, words: [ { id, name, on, trig, set } ] }` |
| `cf` | yes | your own custom fields (Settings → Tasks & input → Custom fields): `{ defs: [ { id, kind: 'tasks' \| 'notes' \| 'contacts', name, type, opts, row } ] }`. The values you type go on the record itself (`pf['own:fields']` of a task, note or contact), so they sync, merge and encrypt with it |
| `glass` | yes | the numbers behind the Glass themes (Settings → Appearance → Glass): `{ blur, tint, sat, edge, shine, solid }` |
| `draw` | yes | how the pen, eraser and paper behave in drawings (Settings → Notes & drawing): `{ tool, color, width, opacity, stylus, palm, pressure, smooth, eraser, barrel, fill, fillColor, snap, straighten, recent, bg, paper }` |
| `a11y` | yes, except `tactile` (vibration) | accessibility |
| `pomo` | yes, except `faceDown` | focus-timer lengths |
| `gantt` | yes, except `zoom`, `nameW`, `trayW` | Gantt options (pixel sizes stay) |
| `tt` | only `from`, `to`, `auto`, `weekends`, `fit`, `classes` | timetable hours; its view stays |
| `notes` | only `group` | notes grouping. The notes view, scope, undo options and **the remembered scroll position of each note** stay on the device |
| `backup` | only `freq`, `keep`, `encrypt` (0.10.1) | how often and how many backups to keep, and the encryption choice. **Where** (folder or cloud account), whether it is switched on here (`on`, `dest`), the last/next time and the last error are per device. A new device never starts writing files by itself: `on` is `false` until somebody switches it on there |
| `ui` | no | window layout, sizes, pinned views, page order, density, scale |
| `bg` | no | background picture/animation (performance on that device) |
| `cal` | no | calendar view state |
| `pnRun` | no | which pack panels with code were turned on, on this device, as a fingerprint of the exact code: never synced, so allowing code on one device allows nothing on another |
| `pkShots` | no | whether a library pack's screen shows its pictures (Settings → Sections & packs → Pictures in the library): a choice for this device, because it decides whether this device asks the library for images |
| `sound` | no | reminder sound, volume, vibration (the sound file itself stays in this device's IndexedDB) |
| `svc` | no | background services of this device |
| `bridge` | no | the system bridge (this device's integrations) |
| `eink`, `watch` | no | e-ink and watch layouts of this device |
| `upd`, `pkUpd` | no | update checks (switched off until the person turns them on) and pack-update checks of this device |
| `qbPos` | no | where the free quick buttons were left on this device's screen (the buttons themselves, `qb`, sync) |
| `history`, `stats`, `ct`, `cd` | no | the History recording switch, and the filters last used on the Statistics, Contacts and Countdowns pages, of this device |
| `banners` | no | which in-app notices were dismissed on this device |

Exports are `{ ...S }`, so a backup now also carries the new collections; restoring one restores the preferences and keeps the statistics already counted
(`test/prefs-sync.mjs` §7, `test/stats-sync.mjs` §6).

## 3. What changed in this audit

1. **Statistics differed between devices.** Cause: the tally behind the Statistics page (`S.activity`) was kept per device and never synced, so two devices of one
   person each showed only what they had counted themselves. Fix: the tally is now the synced collection `S.acts` — one record per device per day, counts merged
   per key by the larger value (a grow-only counter: commutative, associative, idempotent, tombstone-aware) — and the page is a pure function of those records
   (`actDays()`), so identical synced data gives identical numbers. The old per-device tally is adopted once into the device's own records.
   Proof: `test/stats-sync.mjs` runs independent devices through the real encrypted sync file (identical numbers after syncing, offline divergence then
   convergence in any order, re-syncing never changes a number, migration of 0.9.0 tallies without doubling, reset, merge laws).
2. **Preferences were never synced.** Now an allow-list (`PREF_SYNC` in `core.js`) travels as `S.prefs`, one record per key (`pf-<key>`):
   theme and custom themes, sort, grouping, first day of the week, new-task defaults, quiet hours, digest, tips, keyboard hints, clock, planner hours,
   accessibility (except vibration), focus-timer lengths (except "face down"), Gantt options (except pixel sizes), timetable hours (not its view), notes grouping.
   A key at its factory value has **no record** until somebody changes it, so a new device with defaults can never overwrite what was chosen elsewhere.
   A remote record cannot reach a key or sub-key outside the list, and a value of the wrong shape or type is ignored. Two devices changing the *same key* at the same
   time keep the newer change (all sub-keys of that key go with it). Resetting the settings (Delete everything → reset settings) deletes the records, which resets
   the same preferences on the other devices. After preferences arrive the theme and accessibility attributes are re-applied.
3. **Deterministic record ids no longer lose to old tombstones.** A record created with an id that was deleted earlier (`pf-…`, `ac-…`, `pp-…`) is now stamped
   newer than the tombstone, so it cannot be swallowed by the deletion that preceded it.
4. **`COLL_MERGE`** lets a collection supply its own merge rule (used by `acts` and by `pkperms`, which never widens access). A stale copy that was deleted at
   least as recently as it was edited takes no part in such a merge, so a reset or a revocation cannot be brought back by an old device.
5. **Schema 8** (`SYNC_V`): a 0.9.0 app refuses a schema-8 file with its existing "needs a newer OpenTick" message instead of silently dropping what it does not know.
6. **The release pipeline** failed on a stale generated file (`src/js/licenses.gen.js`) after dependency updates; it is regenerated (`npm run licenses`).
7. **Schema 9 is written only when the data needs it** (0.10.1). `SYNC_V` is now 9, but `syncSchemaFor(snapshot)` (`sync.js`) returns **8** for everything a 0.10.0
   device understands, and **9** only when the data contains something it would damage:
   * a field of type `reference` in a section (a 0.10.0 app would show it as a plain text field and could write the raw `tasks/<id>` strings back);
   * a pack that declares **slots**, a slot binding, or a permission on a `slot:` / `sec:` target;
   * an entry link to a custom section or to something other than a task or a note.
   A 0.10.0 device that meets a schema-9 file refuses it with the existing "needs a newer OpenTick" message and **writes nothing**: the remote file, and the
   device's own data, are exactly as they were. When the last thing that needs 9 is removed, the next write is schema 8 again and the older device rejoins.
   The same number is recorded in exports (`_app.schema`) and in the backup/vault header, so restoring a schema-9 backup in an older app also refuses instead of flattening.
   Proof: `test/syncaudit.mjs` §1 runs a simulated 0.10.0 device (same code with `SYNC_V = 8` and no `reference` type) against a real two-device sync, plain and encrypted.
8. **Reference fields store only a reference** (`<section target>/<record id>`, `secaccess.js`): no copy of a title, so a rename can never leave a stale copy on
   another device, and a record deleted on one device shows as "Deleted item" on every device (`test/secaccess.mjs` §8: plain and encrypted, deletion, revoked
   permission, conflicting edits).
9. **Pack slot bindings are part of the pack's record** (`S.packs[].slots`), so the choice follows the person to every device, is sealed with the rest, and a
   binding to a section that is deleted on another device shows as "unbound" there. Changing a binding **revokes** the grants that were given for the old section
   (grants are by stable id, never by name).

10. **The library account is device-local on purpose** (0.10.1, `src/js/libaccount.js`). It does not use synced data, encrypted sync or the vault at all, so it works the same
   with encryption on or off and cannot be damaged by either. What it keeps (`opentick.libacct.v1` and the private key, see the table in §1) is **not** in `COLL`, not in
   `PREF_SYNC`, not in an export and not in a backup: a key copied to another device would let one device speak for another, and a restore must never re-link a device
   the person had unlinked. The private key is created `extractable: false` and stored in IndexedDB, so not even OpenTick can read it back, only sign with it.
   * *Installed packs* (off by default): when switched on, the app sends the **library id and version** of each pack that came from the library, read from the pack records the app already
     has (`S.packs`), signed with the device key. It never reads or sends what a pack holds or what the person wrote. While the app is **locked** by the vault nothing is read and
     nothing is sent; once unlocked the list is sent as usual.
   * *Why it is not “sign in with your sync account”:* the sync account (WebDAV, S3, Git, a folder, a cloud) belongs to the person's own server; the website cannot and should not
     check it. Linking is a key made on the device, shown to the person first (`lacctOffer`), proved with a signature over the code, and revoked by unlinking, by *Delete all data*
     or by deleting the device on the website.
   * *Install counts* (also off by default, the same “Pack usage counts” switch as the older use count): `pkstInstalled()` sends `{ pack, version, token }` once per pack per device when a pack from
     the library is added; the token is deleted once the count is received and is never in synced data.
   * Proof: `test/libaccount.mjs` (in this repository, with an independent signature check by Node's crypto), `test/browser/test_libaccount.py` (a real browser: the key survives a reload in the
     real IndexedDB, and Python's `cryptography` verifies the app's signatures) and, in the OpenTick-Packs repository, `test/app-service.test.mjs` (this app against the real service code on a real SQLite
     database). `test/logprivacy.mjs` and the same tests check that no token, signature, key or device name reaches the diagnostic log.

## 4. Known limits (not hidden)

* **Attachment bytes stay on the device they were added on** (their metadata syncs, and another device shows "not on this device"). This is the existing design to
  keep the sync file small. Syncing the bytes would need a separate chunked, sealed blob store on every provider; it is **not** done in 0.9.1.
* **`fired` is per device**, so with several devices each can notify for the same task reminder. Pack reminders have a setting (Settings → Sections & packs, a pack's **Reminders** button, *On your devices*): *Notify on every device* (the default) or *Notify on the first device that gets it; the others stay quiet once they know it was shown* (`test/packrem.mjs`). Dismissing or snoozing a pack reminder always syncs.
* **History list is per device** by design; only the counts behind Statistics are shared. History must be on for a device to *record*; a device with History off
  still shows everyone's counts.
* Statistics: a device that is offline, keeps counting, and syncs after someone pressed *Reset statistics* can bring its own older counts back; the day and the
  hour of an action are fixed by the time zone of the device that did it.
* Tombstones are kept 180 days. A device that has been offline longer than that can bring back something deleted in the meantime (existing behaviour).
* There is no separate offline queue: the local data *is* the queue. Every change is saved locally first and merged by id on the next sync (on the `online` event,
  when the tab becomes visible, on the auto-sync timer, or by hand), so a retry never duplicates a record. A failed sync is shown in the status icon
  (`error` / `offline` with the server's message), and nothing is discarded on failure.
* Mixed versions: a 0.9.0 device cannot sync with a schema-8 file, and (0.10.1) a 0.10.0 device cannot sync with a schema-9 file. Both refuse **without writing anything**
  and say to update the app. Schema 9 is only written once reference fields, pack slots or links to other sections are actually used (§3.7), so people who
  do not use them keep working with one device on the old version.
* The preferences of one key are merged as a unit (§3.2), not per sub-key.
* **The library account (§3.10) cannot be restored.** After restoring a backup or moving to a new device, the device is not linked: the person links it again (a new key, a new code).
  This is deliberate, and the website lists and can remove every linked device. Things this audit **could not verify here**: how a particular webview (WebView2, WKWebView, Android WebView) keeps an
  IndexedDB `CryptoKey` across app restarts and updates (the test uses Chromium); if a webview ever loses the key, the next request is refused by the service and the Settings screen says the
  device is no longer linked, so the person links again.

## 5. Adding data in the future

Add the collection's name to `COLL` in `core.js` and one factory to `test/syncall.mjs` (it fails otherwise). Everything else — saving, stamping, merging,
tombstones, sealing, export, restore, "delete everything" — follows from the list. Keep device-local state (delivery state, caches, "last shown") out of synced
records, because `stamp()` treats any change to a record as an edit.
