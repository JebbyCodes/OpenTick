# OpenTick Privacy Policy

**Last updated:** 5 December 2026

## 1. Introduction

OpenTick is a free, open-source task management and productivity application developed by JebbyCodes. This privacy policy explains how OpenTick handles information when you use the application.

OpenTick is designed to work locally on your device without requiring an account, subscription, or developer-operated cloud service.

## 2. Information collected by OpenTick

OpenTick is designed not to collect or transmit your personal information to the developer. It has no analytics, advertising or crash reporting, and it sends no usage data unless you turn something on. The one thing that resembles telemetry is an optional, anonymous count of which pack-library packs get used. It is **off until you turn it on** and is described under "Pack usage counts" in section 8. (The optional pack update check, also off by default, sends nothing about you either; see "Pack updates".)

Information you enter into the application, such as tasks, notes, templates, countdowns, saved time zones, boards, projects, timetables, holidays, habits, attachments, contacts (the names, email addresses, phone numbers, available hours and other details of people you choose to add), the sections you create yourself and their entries, and other productivity data, is stored locally on your device.

OpenTick does not require you to provide a name, email address, or other account details to use its core functionality.

## 3. Local storage and control of your data

Your locally stored application data remains under your control. You can export it, back it up, or delete it from Settings → Data & sync, and, where applicable, through the storage facilities provided by your operating system.

**Diagnostic log (optional; quiet by default).** Settings → About → Diagnostic log can keep a plain-text log of what the app did, so that a problem can be found. In its default setting ("Errors") a normal session writes nothing: a line appears only when something goes wrong. You can turn it off, or turn on more detail for as long as you need it. A line holds the part of the app it came from, a message written by the programmers, and numbers, ids and error names. It never holds the text of your tasks, notes, contacts, packs or file names, and never a passphrase, recovery key, password, token, sign-in code, web address with a login in it or e-mail address, at any level of detail; this is checked by automated tests, but read the file before you share it. The log stays on the device (a file in the app's data folder, or inside the browser on the web), is limited to the size you choose and is never synced, backed up, exported with your data or sent anywhere by OpenTick. "Clear log" deletes it; deleting all your data or resetting encryption does not, so a failed reset can still be investigated. "Export log" saves a copy that you can choose to send.

Uninstalling OpenTick may not remove every file containing application data. Back up any important information before uninstalling or resetting the application.

Your preferences (theme, quiet hours, accessibility options, clock format, keyboard hints and similar choices) are part of your data: if you turn on sync they travel with everything else, sealed with your passphrase when encryption is on. Settings that describe one device (window layout and sizes, pinned views, background services, the update-check choice, the system bridge, sounds) are stored on that device only and are never synced. If you choose your own reminder sound, the audio file is kept on the device only, like an attachment: it is never synced, never sent anywhere, and is removed when you choose the built-in sound again or reset the settings.

## 4. Optional sync and backups

Sync is off by default. If you turn it on, OpenTick copies your data to a location **you** choose and control (for example a WebDAV server, a Git repository, an S3-compatible bucket, or a file in a folder). The developer does not operate this service and cannot see your data. The provider you pick has its own privacy policy, and whoever runs that server can read what is stored there unless you turn on encryption.

Sync credentials (such as a password or token) are kept on your device only and are not included in the synced data.

## 5. Encryption

You can protect your data with a passphrase in Settings → Encryption. When enabled, the data stored on this device, in automatic backups, and in sync files is encrypted with AES-256-GCM using a key derived from your passphrase. Without the passphrase (or the recovery key you were shown) the data cannot be read, and the developer cannot recover it for you.

Attachments and a custom reminder sound are stored in the device's own database and are encrypted with the same key when encryption is on. Countdowns, saved time zones and board headings are part of the same data: they are stored, backed up and synced like your tasks, and are encrypted with them when encryption is on.

**Contacts, your own sections and packs.** Contacts hold information about other people that you type in yourself (and the teachers you add to Classes appear there too). They, the sections you create and their entries are part of your data in every way described above: stored on your device, included in backups and exports, synced only to the place you choose, and encrypted when encryption is on. Opening a person's email address or phone number hands it to your device's mail or phone app; OpenTick sends nothing itself. A *pack* is a small file of sections and colours that you can export, add from a file or pasted text, or get from the pack library (see section 8). A pack contains no code. By default it cannot read or change anything you already have. A pack that asks for a permission (for example to make a task from an entry, to show your lessons, or, from version 0.10.2, to read, add, change or delete records in any of your sections, built in or added) says so before it is added, and you choose what to allow, one permission at a time, and can change or take it back later. Permissions that reach any of your records, and a contact's personal details (email, phone, address, birthday, organisation, role, website, tags and notes), are labelled as wide and are never ticked for you. A pack only acts when you press one of its buttons, changes and deletions ask you first and offer Undo, and nothing it does works while the app is locked. Whatever a pack is allowed to read stays on your device: a pack cannot contact the internet, and OpenTick sends nothing about it to the pack library or to the developer. Your decisions, a list of what each pack did or was refused (it names the permission involved but never holds the contents of a task, note or reminder) and the reminders a pack declares are kept on your device and in your backups and sync like everything else, encrypted when encryption is on, and are never sent to the pack library or to the developer. Exporting one never includes the people linked to your entries, and adding one from a file or pasted text makes no network request. Please add other people's details only where you have a reason to keep them, and remove them if they ask.

When encryption is on, home-screen widgets, the tray menu and background notifications show only generic text, unless you choose to allow a readable summary for them. On desktop you can allow the timetable (lesson times, subjects and rooms, with no teacher names, tasks or reminder text) to be shown in the tray menu while OpenTick is unlocked. It is held in memory only, never written to a file, and removed from the tray when OpenTick locks or you turn the option off.

## 6. Notifications and the background service

OpenTick can show reminders for tasks, lessons and timetable slots, and an optional daily summary. These are created on your device from your own data.

To make sure reminders are not missed, OpenTick can run in the background: on desktop it can stay in the system tray, start when you sign in, and notify while the window is closed; on Android it can schedule alarms, restart them after the device reboots, and show an optional persistent notification with your current and next lesson. All of this happens on your device. Nothing is sent to the developer or to any server. You can turn each part off in Settings → Notifications.

## 7. Permissions

Depending on the platform, OpenTick may ask for:

- **Notifications** – to show reminders and the optional persistent timetable notification.
- **Run at start-up / receive boot completed (Android), launch at login (desktop)** – to restore reminders and the background service after a restart.
- **Exact alarms (Android)** – so reminders arrive on time.
- **Foreground service (Android)** – only for the optional persistent timetable notification.
- **File access** – only for files you choose to attach, import or export.

OpenTick does not request access to your contacts, location, camera, microphone or accounts. Time zones are read from your device's own settings; your location is never used.

**Connecting other apps (optional, off by default).** Settings → Integrations lets you allow other apps on your device to read or add tasks. Nothing is shared until you approve each app and choose what it may do; you can disconnect it at any time. Pairing records and their tokens stay on this device and are never part of sync files or backups. OpenTick sends nothing to any server for this: apps talk to OpenTick through links and messages on your own device, and replies go only to the address the other app supplied.

## 8. Network connections and third-party services

OpenTick makes network requests only when you ask it to: for example to sync with the provider you configured, to load an embedded video, audio or web player that you put in a note, or to check for a newer version (see below). Those services are governed by their own privacy policies.

**Update check.** It is off by default. If you turn on Settings → About & privacy → "Check for updates automatically", OpenTick asks GitHub's public release information for this project (api.github.com) whether a newer release exists, at most once a day while the app is open. "Check now" sends one such request, only when you press it. The request contains nothing about you, your data or your settings; as with any web request, GitHub can see the IP address it comes from and a generic client name, and handles that under its own privacy policy. OpenTick uses the answer only to show the version number and a link to the release page, and never downloads or installs anything by itself.

**Pack library.** Settings → Sections & packs → Pack library, "Add a pack by code" and the command palette entries ask the pack library (the project's OpenTick-Packs website on GitHub Pages, jebbycodes.github.io) for its list of packs, and for the one pack you pick, only when you press the button or type a code. Nothing is requested in the background or when you open Settings (apart from the two optional things described next, the pack update check and the usage count, which are off unless you turn them on). The requests contain nothing about you, your data or your settings, and no account or identifier is used; as with any web request, GitHub can see the IP address it comes from and a generic client name, and handles that under its own privacy policy. What comes back is data (a list, and a pack of sections and colours): it is checked before it is shown, you see what is in a pack before anything is added, and what you add is stored like the rest of your data. A link such as `?pack=CODE` on the web app opens the "Add a pack by code" dialog for that code and asks the library only after the app has opened.

**Pack updates (optional, off by default).** Settings → Sections & packs → Pack updates has a switch, "Check for pack updates automatically", and a "Check now" button. While the switch is off, OpenTick makes no request to look for pack updates; "Check now" asks the pack library for its list of packs (the same single public file as above) only when you press it. With the switch on, OpenTick asks for that same list a few seconds after it starts, at most about once a day, and compares version numbers on your device. The request contains nothing about you, your data, your settings or which packs you have, and no account or identifier is used; as with any web request, GitHub can see the IP address it comes from and a generic client name. A second switch, also off by default, lets OpenTick download and install a newer version of a pack you already have without asking, but only when the update is by the same author and leaves nothing for you to decide (no new or wider permission, nothing to warn about); otherwise it only tells you that an update is available, and you decide. A pack and a bundle are data that is checked before it is used, as described under "Pack library".

**Pack usage counts (optional, off by default).** Settings → Sections & packs → Pack usage counts lets you help the pack library's website show how many times each pack is installed and used. It is off unless you turn it on, and while it is off OpenTick makes no request and makes no random code. (If you have turned it on before, your device keeps a short list of which packs it already counted, only on your device, so that turning it back on does not count them twice.) If you turn it on, OpenTick asks the library once for its public list, to learn the address of the usage service. After that, OpenTick sends that service two kinds of count about a pack that you added *from the library* on this device: when you add it (an *install*), and the first time you really use it (saving or ticking off one of its entries, running one of its actions, or choosing one of its colour themes). Each is sent once per pack per device, and contains the pack's id, for an install also the pack's version number, and a random code made for that pack on this device, and nothing else: no entries, notes, tasks, names or field values, no account, user or device identifier, and no OpenTick version. The code exists only so that a retry is not counted twice; it is deleted from your device as soon as the count is confirmed, is never used for anything else and is not synced. The service, which the project's maintainer runs on Cloudflare, keeps a total per pack and a hash of each code for about two months (so a repeat is not counted twice); it does not store your IP address, which, like any web request, the request carries, and Cloudflare handles it under its own privacy policy. Browsing the library and downloading a pack file are never counted as use or as an install, and a pack from a file or pasted text is never counted at all. If the service cannot be reached, the count waits on your device and is tried again later, which can happen in the background but only while the setting is on. Turning it off discards any count that is still waiting. Counts are per device: your other devices count separately, and only if you turn the setting on there. What the service keeps and how it works is documented in the library's `docs/service.md`.

**Library account (optional, off by default).** The pack library's website can let you rate and review packs and show which packs you already have. It never asks for a password or an e-mail address and does not use your sync account. Nothing happens unless you press *Sign in* on the website and then, in Settings → Sections & packs → Library account (or through the link the website offers), link this device. OpenTick then shows you who asked and what is sent, and only when you press *Link this device* does it make a key pair on this device: the private key is created so that it cannot be exported, stays in this device's own browser storage, and is never synced, exported or put in a backup. OpenTick sends the library service the code the website showed, the public half of the key, a device name that you can change (the default is a generic one with the OpenTick version) and a signature that proves the device holds the key. The service keeps a random account id, the name you chose on the website (it may be empty), this device's name and public key, the dates, and your reviews. After that, the few requests OpenTick makes (the optional list below, and unlinking) are signed with the key and refused by the service if they are old, repeated or changed. A second, separate switch, *Share installed packs with my library account*, is **off** after linking; if you turn it on, OpenTick sends the library id and version of each pack that you added from the library (for example `reading-tracker` 1.2.0) so that the website can mark them, and nothing a pack holds and nothing you wrote; a pack that came from a file is never sent, and nothing is read or sent while OpenTick is locked by encryption. It works the same with encrypted sync, because it does not use your synced data. *Unlink* deletes the key and tells the service to forget this device; *Delete all data* does the same; and you can delete your account and every linked device on the website at any time. The service stores a salted hash, not your IP address, for its rate limits; Cloudflare, which runs it, sees requests as any web host does. See the library's `docs/service.md` for exactly what it keeps and for how long.

**Reporting a problem with a pack.** The *Report a problem* button on a library pack or bundle sends the pack's id and version, the kind of problem you pick and the text you write, and, only if you leave *Include technical details* ticked, the OpenTick version, the platform (for example Windows or Android), the pack format and up to ten of the pack's own warnings. It never sends anything from your data, and it needs no account. Unless you choose *security*, the library service files it as a **public issue** on the project's GitHub, so do not write anything private in it; a *security* report is kept privately for the maintainers instead. *Open on the website* simply opens the library's page for that pack in your browser.

Third-party services that you access independently, including GitHub when viewing the project's website or reporting an issue, are governed by their own privacy policies.

If future versions introduce optional online features, integrations, or telemetry, this policy will be updated to describe the relevant data handling.

## 9. Data sharing and sale

The developer does not sell personal information collected through OpenTick. OpenTick is not intended to transmit the contents of your tasks, notes, templates, or projects to the developer.

## 10. Children's privacy

OpenTick is a general-purpose productivity application. The developer does not intentionally collect personal information from children through the application.

## 11. Security

Keeping your device secure and maintaining backups helps protect your locally stored information. You are responsible for the security of your device, your passphrase and any backups you create.

## 12. Changes to this policy

This privacy policy may be updated when OpenTick's features or data practices change. The latest version is published with the project and is shown inside the app (Settings → About & privacy).

## 13. Contact

For questions about this privacy policy or OpenTick's privacy practices, contact the developer through the project's GitHub repository:

https://github.com/JebbyCodes/OpenTick
