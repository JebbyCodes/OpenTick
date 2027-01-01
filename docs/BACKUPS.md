# Automatic backups (OpenTick 0.12.0)

OpenTick can save a copy of **all your data** as a file, on a schedule, to a place you choose. It is the same file "Export backup" makes (same format, same
encryption), made automatically. It is **off until you choose where**; a new device, an update, or restoring a backup never switches it on.

Settings → **Backups**.

## Where

| Destination | Works in | Notes |
|---|---|---|
| A folder on this device | the desktop app (Windows, macOS, Linux); Chrome, Edge and other Chromium browsers | any folder, including one a sync app keeps (Dropbox, OneDrive, a network drive) |
| **Inside OpenTick** (0.12.0) | every device and browser, including phones, tablets, Firefox and Safari | kept in the app's own storage, needs no permission. It goes with the app if it is uninstalled or its data is cleared, so pair it with a place below |
| Google Drive, OneDrive, Dropbox | see `docs/CLOUD-BACKUPS.md` | uploaded **encrypted on your device first** |
| **WebDAV** (0.12.0) | everywhere | Nextcloud, ownCloud, Synology/QNAP and other NAS, Box, pCloud, Koofr, Yandex Disk, any WebDAV server. Also reaches products that offer a WebDAV door (see below) |
| **S3-compatible storage** (0.12.0) | everywhere | Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, DigitalOcean Spaces, Linode, Scaleway, Hetzner, Storj gateway, MinIO, Ceph and other S3 API services |

Many more services than we list can be reached because they speak WebDAV or the S3 API (and some NAS and backup products offer one of them). **Not in this build:**
SFTP, FTP and FTPS, rclone, SMB/NFS shares as such (mount the share and choose it as a folder on the desktop), Android's and iOS's "pick a folder" access, tape, optical
discs and the vendor-specific APIs of other cloud services. The Backups page says so where it matters; nothing pretends to work.

Honest limits:

* It runs **only while OpenTick is running** (or open in a browser tab). If OpenTick was closed at the scheduled time, **one** backup is made shortly after you
  next open it (not one per missed slot).
* **Browsers:** Firefox and Safari cannot save to a folder by themselves, so the folder option is not offered there. In Chrome/Edge the browser may ask you to
  allow the folder again after a restart: the page shows an **Allow access** button (a browser only accepts that from a click, so it cannot be done silently).
* **Phones and tablets:** a folder of your choice would need native code for Android's folder access (a persisted tree URI) and iOS's security-scoped bookmarks, which this version does not
  have, so a folder is not offered there. Use **Inside OpenTick** together with a cloud, WebDAV or S3 destination, or "Save a copy…". (This is a limit of this version, not of the phones.)
* **Packaged Linux apps** (Snap, Flatpak) may only reach folders their sandbox allows.
* A scheduled backup is skipped when **nothing has changed** since the last one (the next check moves on). **Back up now** always makes one.

## How often, how many

Every hour, 6 hours, day or week; keep the last 10, 30 or 50. These two settings follow you between devices; *where* does not.
After a backup is **saved and checked** (its size is read back), the oldest files beyond the limit are deleted. Only files named like ours are ever deleted;
anything else in the folder is never touched. A failed backup deletes nothing.

## The 3-2-1 plan (0.12.0)

The 3-2-1 rule (US-CERT/CISA backup guidance, NIST SP 800-209, BSI 200-4): **3** copies of your data, on **2** kinds of storage, with **1** somewhere else. Settings → Backups & restore
→ the plan lets you add **extra places** to the main one. After the main backup has been written and checked, the very same file (same bytes, same SHA-256) is copied to every extra
place, read back from there and checked again. Each place has a **role**:

* **Backup** keeps its own versions (as many as the main place, or the last 10, 30, 50 or 100). Only OpenTick's own backup files are ever deleted.
* **Mirror** holds the same newest files as the main place. It is **not** counted as a backup: a bad edit or deletion that reaches the main place reaches it too.
* **Archive** adds at most one copy a month and never deletes any.

"A backup of a backup" and "a backup synced to another provider" are just this: every file goes to every place, and **Copy newest now** fills a new place from the main one.

The check is arithmetic over what this device knows, and says so: copies (the live data plus every place that really holds a recent, error-free backup or archive), kinds of storage (this
device / a drive or NAS / a cloud or remote server, declared per place with a sensible default) and off-site. It warns about a mirror standing in for a backup, a place that shares an account
with your sync (one stolen login reaches both), unencrypted copies that leave the device, a place that failed or has had no copy for a long time, a place that was never restore-tested
(or not for 30 days) and no copy marked **immutable**. "Immutable" is something *you* declare (an object-lock bucket, a drive that is unplugged); OpenTick cannot see it and never claims it.

A failed extra place never fails the main backup and never deletes anything; it is retried later (15 minutes, 30, 60, then hourly). Honest limits: one connection per kind of place
(one WebDAV server, one S3 bucket, one folder, one Google/Microsoft/Dropbox account); copies are made only while OpenTick is running; there is no bandwidth limit and no resumable
upload (backup files are small and are sent in one request); sync itself still talks to one provider at a time (extra places receive backups, not live sync). The plan is this device's own
and is never in your data, an export, a sync file or a backup.

## WebDAV and S3 places

* **Verified on write.** After an upload the file is downloaded again and its SHA-256 compared; a copy that does not match is removed and the backup counts as failed, so an earlier
  backup is never pruned on the strength of a bad upload.
* **Capabilities are tested, not assumed.** *Save and test connection* writes, reads, lists and deletes one tiny file and records which of those the server allows. A server that cannot delete
  still works (retention says it cannot clean up); one that cannot list or read back is refused, with the reason.
* **The login** (password, or the S3 secret key) is kept in the operating system's secure store where the device has one (Windows Credential Manager, macOS Keychain, Linux Secret
  Service), otherwise in this device's storage, sealed with your device passphrase or with a key kept on the device (readable only on a page opened over plain http from another machine, where the browser offers no encryption). It is never in your data, an export, a sync file, a backup, the log or a diagnostics report.
* **https is required**, except for a server on your own network (localhost, 192.168.x, 10.x, 172.16–31.x, `*.local`, a bare name such as `nas`).
* Only files with OpenTick's backup name are ever listed or deleted there. Backups to a server are encrypted first (as for a cloud account) unless you confirm otherwise.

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

**Test restore** (and, about once a week, OpenTick itself) reads the newest backup back, checks its checksum and opens it the way a restore would, without changing your data. An encrypted
backup on a locked device is checked by its checksum only, and the page says so.

## What stays on this device

Where backups go, whether they are on, the last/next time and any error live in this device's own storage (`opentick.backup.v1`, plus the browser's folder
handle). They are **not** in your data, not in an export, not in the sync file. See `docs/SYNC-AUDIT.md`.

## Tests

`node test/backup.mjs` (names, schedule, overdue on launch, atomic writes, retention, encryption, empty guard, unreachable folder, browser permissions, mobile, Inside OpenTick, restore test),
`node test/bkserver.mjs` (WebDAV and S3 against in-process stand-in servers), `node test/plan321.mjs` (the 3-2-1 check, fan-out, failure isolation),
`python3 test/browser/test_backups.py` (real Chromium, a real directory handle), `python3 test/browser/test_plan_panel.py` (the plan panel, phone portrait and landscape).

Not verified here: the Tauri desktop shell itself (it cannot be built in the sandbox this was written in). The code uses the same `dialog`/`fs` plugin calls
as Export/Import and the capability list (`src-tauri/capabilities/desktop.json`) now includes `fs:allow-read-dir`, `fs:allow-remove`, `fs:allow-rename`,
`fs:allow-exists`; the folder you pick is added to the file scope by the dialog plugin and kept by the persisted-scope plugin. Please check one real backup on each OS before releasing.

Also not verified here (0.12.0): WebDAV and S3 were tested against stand-in servers that follow the protocols, not against Nextcloud, AWS, R2 and the others themselves; the operating-system
secure store (`src-tauri/src/secret.rs`) compiles and its logic is unit-tested, but was not run against a real Keychain, Credential Manager or Secret Service. Please try one real
backup, one restore and one login round trip on each OS before relying on them.
