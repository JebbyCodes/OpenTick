# Automatic backups (OpenTick 0.10.1)

OpenTick can save a copy of **all your data** as a file, on a schedule, to a place you choose. It is the same file "Export backup" makes (same format, same
encryption), made automatically. It is **off until you choose where**; a new device, an update, or restoring a backup never switches it on.

Settings → **Backups**.

## Where

| Destination | Works in | Notes |
|---|---|---|
| A folder on this device | the desktop app (Windows, macOS, Linux); Chrome, Edge and other Chromium browsers | any folder, including one a sync app keeps (Dropbox, OneDrive, a network drive) |
| Google Drive, OneDrive, Dropbox | see `docs/CLOUD-BACKUPS.md` | uploaded **encrypted on your device first** |

Honest limits:

* It runs **only while OpenTick is running** (or open in a browser tab). If OpenTick was closed at the scheduled time, **one** backup is made shortly after you
  next open it (not one per missed slot).
* **Browsers:** Firefox and Safari cannot save to a folder by themselves, so the folder option is not offered there. In Chrome/Edge the browser may ask you to
  allow the folder again after a restart: the page shows an **Allow access** button (a browser only accepts that from a click, so it cannot be done silently).
* **Phones and tablets:** the system does not let an app write to a folder of your choice in the background, so folder backups are not offered. Use a cloud
  destination or "Export backup".
* **Packaged Linux apps** (Snap, Flatpak) may only reach folders their sandbox allows.
* A scheduled backup is skipped when **nothing has changed** since the last one (the next check moves on). **Back up now** always makes one.

## How often, how many

Every hour, 6 hours, day or week; keep the last 10, 30 or 50. These two settings follow you between devices; *where* does not.
After a backup is **saved and checked** (its size is read back), the oldest files beyond the limit are deleted. Only files named like ours are ever deleted;
anything else in the folder is never touched. A failed backup deletes nothing.

## File names

`opentick-backup-YYYY-MM-DD_HHMMSS.json`, in **UTC**, so a sort by name is a sort by time. Example: `opentick-backup-2026-12-02_174500.json`.
Encrypted ones are `opentick-backup-2026-12-02_174500-encrypted.json`. Two backups in the same second get consecutive seconds.

## Encryption

* **Encryption on, Backups switch on** (Settings → Data & sync → Encryption): every backup is sealed (AES-256-GCM, your passphrase) like an exported file and
  carries the header that lets the passphrase open it on any device. If it cannot be sealed (encryption is **locked**, the key is not here), **nothing is written** and the page says so.
  It never falls back to a plain copy.
* **Encryption off, or its Backups switch off:** plain JSON, as "Export backup" would make it. The page says "Not encrypted" next to the schedule.

## Safe to interrupt

On the desktop a file is written under `name.json.part`, its size is checked, and then renamed to its final name. A crash, a full disk or a lost drive leaves
the earlier backups exactly as they were; a leftover `.part` of a crashed write is cleaned up an hour later. In a browser the browser's own writer commits the
whole file on close, and the size is checked afterwards.
After **Delete everything**, a scheduled backup is skipped (there is nothing in it) so retention cannot push out the good ones; "Back up now" still works.

## Errors

The Backups page shows the last error and when the next try is: a missing or disconnected folder, a full disk, a locked vault, or a permission the browser wants again.
Automatic retries back off (15 minutes, 30, then hourly) and a toast says so once when it starts failing.

## Restoring

Backups → **Restore from a backup…** lists the newest backups in the destination; or use **Import a backup** and pick any file. Both ask whether to merge into
what you have or replace everything. An encrypted file asks for its passphrase if this device does not have the key.

## What stays on this device

Where backups go, whether they are on, the last/next time and any error live in this device's own storage (`opentick.backup.v1`, plus the browser's folder
handle). They are **not** in your data, not in an export, not in the sync file. See `docs/SYNC-AUDIT.md`.

## Tests

`node test/backup.mjs` (names, schedule, overdue on launch, atomic writes, retention, encryption, empty guard, unreachable folder, browser permissions, mobile),
`python3 test/browser/test_backups.py` (real Chromium, a real directory handle).

Not verified here: the Tauri desktop shell itself (it cannot be built in the sandbox this was written in). The code uses the same `dialog`/`fs` plugin calls
as Export/Import and the capability list (`src-tauri/capabilities/desktop.json`) now includes `fs:allow-read-dir`, `fs:allow-remove`, `fs:allow-rename`,
`fs:allow-exists`; the folder you pick is added to the file scope by the dialog plugin and kept by the persisted-scope plugin. Please check one real backup on each OS before releasing.
