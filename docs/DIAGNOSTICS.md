# Diagnostic log and diagnostics report (0.12.0)

An optional log for finding out what went wrong. **Settings → About → Diagnostic log.**

## What you get

| Level | Writes |
|---|---|
| Off | nothing |
| **Errors** (default) | a line only when something goes wrong: an uncaught error, a failed sync, backup, unlock, sign-in or import. A normal session writes **nothing**. |
| Warnings | also problems that were skipped or retried (a provider limiting requests, a token that could not be renewed, a pack file refused) |
| Information | also what the app does: start, sync, backup, pack and import results, sign-ins, encryption on/off |
| Debug | also the steps inside those |
| Trace | everything the app can say. Still no content and no secrets (see below). |

Below the chosen level a log call costs one comparison, so leaving the default on costs nothing measurable. The detail level and size are the only things stored in the browser's `localStorage` (`opentick.log.v1`), which is why the log works before any data has loaded and survives a reset.

Controls: **Export log** (a `.log` file, in every build), **Show log file** (desktop app: opens the folder; where a build cannot, it says so and **Export log** is the way), **Clear log**, the detail level and the size limit (1, 2, 5 or 10 MB).

## The diagnostics report (0.12.0)

For a bug report, **Settings → About** and **Settings → Diagnostic log → Device information for a bug report** give the same report. Copy it as text (**Copy**), **Copy redacted report**, or
save it as **.txt** or **.json**; the text and the JSON are made from the same rows and carry a schema number (`DIAG_SCHEMA`), so an issue can say which shape it is. It is built when you
ask, never stored and never sent.

**What is in it by default** (technical facts shared by every device of that kind): OpenTick version and build, platform, OS and WebView or browser version, device model and CPU
architecture, screen size and density, language tag, UTC offset, display and input features (touch, pen, reduced motion, tactile feedback), storage room and whether it is protected,
which capabilities this device has and, when it lacks one, why, counts of things (never what they say), the kind of sync and backup in use and how the last run ended, where logins are kept
(the operating-system store or this device), which integrations are switched on (never their addresses), and the last few problem lines of the log.

**What is never in it:** tasks, notes or any text you wrote; names, e-mail addresses, accounts or user names; passphrases, tokens, keys or codes; server addresses, folder or file paths; device
serial numbers or other hardware IDs; the advertising or install ID; the exact time zone name or location. **Show identifiers** (off, with a warning) adds the full user-agent text, the time
zone name, the language list, the host name (never the path or the login) of the sync and backup servers, and the text of the last backup error; even then every free-text value goes through the
log's scrubber for tokens, e-mail addresses and home folders.

`node test/applog.mjs`, `node test/logprivacy.mjs` and `python3 test/browser/test_diag.py` cover it, including a report made while every integration is set up with secrets that must not appear.

## Android: logcat (0.12.0)

* **Settings → Diagnostic log → Also write the log to Android's system log (logcat)** (Android app only, **off by default**) prints each line that is written to the log, one line each, so a
  developer can follow the app live: `adb logcat -s RustStdoutStderr:V`. The lines are the already-redacted ones, so nothing more is revealed than the log file holds, but anyone holding the phone
  with USB debugging on could read them, which is why it is off. An older shell without the command falls back to the browser console (`adb logcat -s chromium:V`).
* **Save logcat…** saves this app's own recent system log lines (redacted the same way).
* Not verified on a real phone: the command exists in the Android shell code and the web side is tested with a stand-in; please check one real `adb logcat` session.

## Where it lives

* Desktop and Android apps: `<app data>/logs/opentick.log` (inside the app's own data folder, which the app may already read and write, so the log needs no new permission), and the previous part in `opentick.1.log`. When the file reaches half the limit it is *copied* to `opentick.1.log` and started again (copy-based rotation, because the app deliberately has no permission to rename or delete files there). The two parts together never exceed the limit you chose.
* Web: the same lines inside the browser's own storage (IndexedDB), capped the same way. A browser cannot write into a folder, so use **Export log**.
* The log is **device-local**. It is not synced, not part of a backup, not exported with your data and not uploaded. **Delete all data** and **Reset encryption** do not clear it (a failed reset is when it is wanted); **Clear log** does.

## What a line holds

```
2026-12-05T21:22:21.451Z INFO  [sync] sync finished {"provider":"webdav","ms":412,"changed":3}
2026-12-05T21:22:21.571Z ERROR [app] uncaught error {"err":{"name":"Error","message":"crash while saving \"…\" for [email]"},"at":""}
    at fn (app.js:10:5)
```

Time (UTC), level, area, a message written by the programmers, and a few numbers, ids and error names. Areas: `app, storage, sync, crypto, backup, cloud, packs, library, import, render, files, bridge, bg`. (`library` is the optional library account and problem reports: that a device was linked or unlinked, that the installed list was sent and how many packs it held, a report's kind and category, the HTTP status of a failure. Never the code, the device's id or name, a signature, a key, a session, what the person wrote in a report, or an address with anything in it. `test/libaccount.mjs` checks this at Trace.)

## What it never holds (and how that is enforced)

* **No content.** Anything under a key that can hold a person's words (`title`, `body`, `notes`, `name`, `text`, …) is replaced by its length. Error messages lose their quoted text. A stack trace is only its frames: the `Name: message` line that Chrome and Node put on top of it is cut off, and so is any line that does not look like a frame. Pack ids are written only for library packs (their ids are public); a pack from a file or pasted text is written as `(local pack)` with counts.
* **No secrets.** Passphrases, recovery keys, passwords, tokens, sign-in codes and states, client ids, authorization headers, JWTs, long opaque strings, the query part of a URL, user names and passwords inside a web address, e-mail addresses and home-folder names are replaced by `[redacted]`. Cloud sign-ins log the provider's name and the outcome only, plus a short standard OAuth error code such as `invalid_grant`.
* **At every level, Trace included.** The redaction runs when a line is built, not when a level is chosen.

This is covered by tests that fail if it stops being true:

* `test/applog.mjs`: the engine (levels, the quiet default, redaction at every level, folding, the flood cap, bounded rotation, the browser fallback, failure handling, device-only).
* `test/logprivacy.mjs`: the app is *used* at Trace (encryption with a passphrase, a wrong passphrase, a WebDAV sync with a password including one to an address that carries the password, a cloud sign-in, backup, disconnect and a forged return, a local and a library pack, an import) and the log is then searched for the passphrase, the wrong passphrase, the WebDAV password, the access and refresh tokens, the sign-in code and state, every piece of text typed in, the e-mail address and the client id. It also checks that the events an engineer needs *are* in it, that no long opaque string is anywhere, and that every line has the same shape.
* `test/browser/test_applog_ui.py`: the Settings panel in a real browser, an uncaught error and an unhandled promise rejection with private words in them, **Export log** saving a real file, **Clear log**, and that the choice survives a restart.

Two real leaks were found by these tests while writing them and are fixed: a stack's first line (in Chrome it repeats the whole error message) and lines that said the same words but reported different things being folded into one.

## What it cannot do

* It cannot see inside the Tauri shell: Rust-side failures (the tray, link registration, the window manager) are not in it. They appear only in the operating system's own output.
* "No content" means the program never *puts* content into a line. A message that a library writes in free text is shortened, has quoted text and secrets removed, and is bounded, but read the file before you share it.
* It is not a security audit trail: it can be cleared, and nothing signs it.

## For contributors

```js
logE(area, message, ctx)   // 'error'   logW … 'warn'   logI … 'info'   logD … 'debug'   logT … 'trace'
logI('packs', 'pack added', { pack: pkLogId(pack, src), version, sections: n });
logW('cloud', 'sign-in failed', { provider: id, kind: e.bk, reason: clCode(e.oauth) });
```

Rules: write numbers, ids, names of kinds and outcomes; never the thing the person typed, never anything you would not paste in a public issue. `ctx` may be a function (only called when the line will be written). `ctx.err` may be an Error (`err: null` is allowed and writes nothing). When you add a call site that could be given user text by accident, add the case to `test/logprivacy.mjs`.
