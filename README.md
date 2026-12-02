<div align="center">
  <img src="docs/images/banner.png" alt="OpenTick" width="250">

  **A TickTick-style task manager that runs everywhere from one codebase.**

  Plan your day, manage projects and track habits from one codebase. OpenTick is local-first, works offline, and does not require an account, subscription or hosted sync server.
  
---
***Currently AI generated***;
- I intend on one-day "reverting" this project and human-tweaking it until eventually the AI work is subdued (like the ship of Theseus in a way).
---

  <a href="https://unlicense.org"><img src="https://img.shields.io/badge/license-Unlicense-blue.svg" alt="Unlicense"></a>
  <a href="https://tauri.app"><img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2"></a>
  <a href="https://web.dev/progressive-web-apps/"><img src="https://img.shields.io/badge/PWA-installable-5A0FC8" alt="Installable PWA"></a>
  <a href="https://github.com/JebbyCodes/OpenTick/releases/latest"><img src="https://img.shields.io/github/v/release/JebbyCodes/OpenTick" alt="Latest release"></a>
  <a href="https://github.com/JebbyCodes/OpenTick/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/JebbyCodes/OpenTick/ci.yml?label=tests" alt="Tests"></a>
  <a href="https://github.com/JebbyCodes/OpenTick/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/JebbyCodes/OpenTick/release.yml?label=release" alt="Release build"></a>
</div>

<!-- screenshots:start -->
<p align="center">
  <img src="docs/images/tasks.png" width="32%" alt="Today's tasks, with one open for editing">
  <img src="docs/images/calendar.png" width="32%" alt="The Calendar's week view with lessons and timed tasks">
  <img src="docs/images/timeline.png" width="32%" alt="A project's timeline with plan and actual bars">
</p>
<p align="center">
  <img src="docs/images/pins.png" width="49%" alt="Right-click a tab or page title to pin it next to the sections">
  <img src="docs/images/sound.png" width="49%" alt="Settings: choose your own reminder sound">
</p>
<!-- screenshots:end -->
<p align="center">
  <img src="docs/images/watch.png" width="60%" alt="The smartwatch layout on round watch screens: Now, Tasks and Next">
</p>

## Download
Get the latest version from [GitHub Releases](https://github.com/JebbyCodes/OpenTick/releases/latest), or choose a platform-specific option below.

<div align="center">
  
### Windows

| Microsoft Store | GitHub Releases |
|:---:|:---:|
| <a href="https://apps.microsoft.com/detail/9pdnntk8tz39?hl=en-GB&amp;gl=GB"><img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get it from Microsoft" width="180"></a> | <a href="https://github.com/JebbyCodes/OpenTick/releases/latest"><img src="docs/images/get-it-on-github.png" alt="Get it on GitHub" height="70"></a> |

| Chocolatey | Scoop |
|:---:|:---:|
| <a href="https://community.chocolatey.org/packages/opentick"><img src="docs/images/get-it-on-chocolatey.png" alt="Get it on Chocolatey" height="50"></a> | <a href="https://github.com/JebbyCodes/OpenTick-Scoop"><img src="docs/images/get-it-on-scoop.png" alt="Get it on Scoop" height="50"></a> |

### Android

| Orion Store | Obtainium |
|:---:|:---:|
| <a href="https://rookieenough.github.io/Orion-Data/redirect.html?id=opentick&amp;icon=https%3A%2F%2Fraw.githubusercontent.com%2FJebbyCodes%2FOpenTick%2Frefs%2Fheads%2Fmain%2Fsrc%2Flogo.png"><img src="https://raw.githubusercontent.com/RookieEnough/Orion-Store/refs/heads/main/assets/orion-badge.png" alt="Get it on Orion Store" height="50"></a> | <a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium%3A%2F%2Fapp%2F%7B%22id%22%3A%22com.opentick.app%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FJebbyCodes%2FOpenTick%22%2C%22author%22%3A%22JebbyCodes%22%2C%22name%22%3A%22OpenTick%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Atrue%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22enableVirusTotalScan%5C%22%3Atrue%2C%5C%22observedVersionName%5C%22%3A%5C%220.4.0%5C%22%2C%5C%22observedVersionCode%5C%22%3A4000%2C%5C%22observedPackageId%5C%22%3A%5C%22com.opentick.app%5C%22%7D%22%7D"><img src="docs/images/get-it-on-obtainium.png" alt="Get it on Obtainium" height="70"></a> |

| GitHub Releases |
|:---:|
| <a href="https://github.com/JebbyCodes/OpenTick/releases/latest"><img src="docs/images/get-it-on-github.png" alt="Get it on GitHub" height="70"></a> |

### Linux

| Snap Store | GitHub Releases |
|:---:|:---:|
| <a href="https://snapcraft.io/opentick"><img alt="Get it from the Snap Store" src="https://snapcraft.io/en/dark/install.svg" width="150"></a> | <a href="https://github.com/JebbyCodes/OpenTick/releases/latest"><img src="docs/images/get-it-on-github.png" alt="Get it on GitHub" height="70"></a> |

### macOS & Web

| GitHub Releases |
|:---:|
| <a href="https://github.com/JebbyCodes/OpenTick/releases/latest"><img src="docs/images/get-it-on-github.png" alt="Get it on GitHub" height="70"></a> |
</div>

### Which file do I want?

Every release lists these with sizes, and a `SHA256SUMS.txt` to check them against.

| You have | Download |
|---|---|
| Windows 10 / 11, 64-bit | `OpenTick_x.y.z_x64-setup.exe` (or the `.msi`; `_x64-portable.zip` needs no install) |
| Windows, 32-bit or ARM | `_x86-setup.exe` or `_arm64-setup.exe` |
| Mac (Apple Silicon or Intel) | `OpenTick_x.y.z_universal.dmg` (not notarised: right-click → Open the first time) |
| Linux, 64-bit | `_amd64.AppImage` (any distro), `.deb` (Debian, Ubuntu), `.rpm` (Fedora, openSUSE) or the Snap |
| Linux ARM (Raspberry Pi 4/5, ARM laptops) | `_aarch64.AppImage`, `_arm64.deb`, `.aarch64.rpm` or the ARM64 Snap |
| Android phone or tablet | `_android-universal.apk` works everywhere. Smaller: `_android-arm64-v8a.apk` (modern), `_android-armeabi-v7a.apk` (older, 32-bit), `_android-x86_64.apk` / `_android-x86.apk` (Intel, emulators) |
| Android e-ink device | `_android-eink-universal.apk` (see [E-ink](#e-ink)) |
| Wear OS watch (Pixel Watch, Galaxy Watch 4 and later, TicWatch…) | `_android-watch-universal.apk` (see [Smartwatches](#smartwatches)) |
| Samsung Tizen watch (Galaxy Watch 3 and earlier) | `_tizen-unsigned.wgt`: you sign it yourself first (see [Smartwatches](#smartwatches)) |
| iPhone / iPad | `.ipa` (only when the maintainers' Apple signing is set up; see [docs/RELEASING.md](docs/RELEASING.md)) |
| A server, NAS or any old machine with a browser | Docker, or `_web.zip` (`_web-eink.zip` and `_web-watch.zip` are the e-ink and smartwatch editions) |

Android 7 or newer, Windows 10 or newer and macOS 10.15 or newer are needed. Windows 7/8 and 32-bit Linux are not supported by Tauri 2's web view; use the Docker image or the web app there. Obtainium users can add `apkFilterRegEx` = `universal` (or `arm64-v8a`) to pick one APK from each release.

### Docker

```sh
docker run -d -p 8080:8080 --name opentick ghcr.io/jebbycodes/opentick:latest
```

Open http://localhost:8080 (the e-ink edition is at `/eink/`, the smartwatch edition at `/watch/`). Images exist for 64-bit and 32-bit x86, ARM64 and ARMv7. Your data stays in your browser; the container only serves the app. [`docker/compose.example.yml`](docker/compose.example.yml) is a ready-made compose file.

Every [release](https://github.com/JebbyCodes/OpenTick/releases) also has the image as plain downloads, so you can install without the registry: `OpenTick_<version>_docker-amd64.tar.gz` (also `arm64`, `armv7`, `i386`) loaded with `gunzip -c <file> | docker load`, and a compose file pinned to that version (`OpenTick_<version>_docker-compose.yml`).

## What's new in 0.10.0

**Added**
- **Packs update in place.** Adding a pack you already have now *updates* it instead of adding a second copy. OpenTick matches the new version to what you have by the stable `key` each pack gives its sections, fields, starter entries, buttons and icon sets, replaces the pack's own definitions, and keeps everything you made: your entries and what you typed in them, your own fields, the view, sort and grouping you chose, and your permission decisions. A section or field the new version no longer has stays as yours. Installing an older version over a newer one asks first. Settings → Sections & packs shows what each update changes (**Check now**, **Update all…**).
- **Update checks, off by default.** A switch turns on a daily check; a second switch (also off) installs an update without asking only when it is by the same author and leaves nothing to decide (no new or wider permission, no warnings). A check downloads the library's public `index.json` and compares version numbers on your device: nothing about you, your packs or your data is sent, and there is no telemetry.
- **Pack format 3.** A pack can now also carry **icon sets**, **extra fields for every task and note**, **quick buttons**, **a look of its own for a section** (accent, corners, density, header, summary tiles, card layout, a board) and **CSS and options for a theme**. A pack still holds data only: OpenTick does all of the drawing, in the colours of the theme you chose, and cleans every part before keeping it. `requires: { "app": "0.10.0" }` says which OpenTick a pack was made for; a pack made for a newer version (or a newer `format`) now opens with a **warning** and you can still go on, instead of an error. Buttons ask for `buttons.add_buttons` and extra fields for `tasks.extend_fields` / `notes.extend_fields`, automatically; nothing is allowed until you tick it, and the Activity list records what a pack did with a permission.
- **Bundles.** A bundle is a short list of packs that belong together (a theme and the section it was made for, an icon set and a pack of buttons) with one code of its own. Type the code, untick the parts you don't want, and each pack installs as itself; packs that ask for no permission and have nothing to warn about go in with one press, every other one gets its own look first.
- **Fonts and themes, like Obsidian.** Settings → Appearance → **Fonts & text**: a typeface each for the interface, for notes and long text, and for code (a few that every device has, or any installed font by name), and a line-spacing slider. **CSS snippets** (a `.css` file, pasted text, or a font file embedded as data) can be added and switched on and off one by one; snippets and `.css` themes can name themselves and declare their own options with a `/* @name: … */` header. A theme's options (slider, switch, choice, colour) show up in Settings → Appearance and are kept per theme. All of this passes the same cleaner as a theme: no `@import`, no remote pictures or fonts.
- **Icon packs and an icon set to choose.** Settings → Appearance → **Icons**: a pack's icon set redraws OpenTick's own icons (the Bold button in the notes toolbar is one) with its line weight and style, and its extra icons appear in the picker for tasks, lists, projects, notes and sections. Only scalable vector drawings (SVG or bare path data) are accepted, and each drawing is rebuilt from a short list of shapes; a script, style sheet, link, picture or font cannot get through.
- **Quick buttons.** Round buttons that float over every page and do one thing with one tap: add a task (a small box that understands "call mum tomorrow 5pm #home !high", with a list, date, priority and tags preset), start a note, add an entry to one of your sections, start or pause the focus timer, open a section, or run any command from the command palette by name, so a button can do anything OpenTick can do. Each is **sticky** (stays at a corner at the distance you set in Settings → Quick buttons) or **free** (drag it anywhere, any time; Alt + the arrow keys moves it from the keyboard; where you left it is remembered on this device only). Each is also an action in Settings → Keyboard, so each can have its own key. One switch turns them all off, and each can be hidden or removed; "Add task" is the one a new install starts with. Packs can bring their own (never one that runs a command).
- **Undo and redo in every text box.** Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z (and Ctrl + Y), and buttons beside the note editors. The browser's own undo is lost whenever code sets the text (the toolbar's Bold button, a list continued on Enter, a picked @mention), so every text box now keeps its own history here: task notes, the Markdown source of a note, the long text of an entry, anything typed in a window. The depth is a setting.
- **More settings for what was already there.** *How dates are written* (Jan 5 / 5 Jan / 2026-01-05); the **focus timer's rhythm** (sessions before a long break, and whether a break or the next session starts by itself); two writing habits in notes (continue a list on Enter; spell-check) and the undo buttons and depth.
- **Pack and theme sets that show what packs can do** are in the pack library (OpenTick-Packs 1.2.0), with the full documentation of every kind of pack.

**Sync and encryption**
- The sync file stays **schema 8**: 0.10 adds no new kind of data. What it adds travels as before and is sealed with everything else: a pack's buttons, extra fields and icon sets live on its own synced record, the values typed into extra fields live on the task or note, and fonts, CSS snippets, theme options, the icon set, date style, timer rhythm and quick buttons are synced settings. What belongs to one screen or one device stays there: where a free button was dragged, the writing habits and undo depth of the notes editor, and the timer's face-down option. Update all your devices to 0.10 together: a device on 0.9.1 does not know the new settings and is not guaranteed to pass them on.
- A device that joins later shows nothing a pack added (fields, buttons) until its person has confirmed the permissions there, as for every pack permission since 0.9.1.
- A new test (`test/sync010.mjs`) syncs all of the above between two devices through an encrypted file and checks that no readable trace is in the file.

Earlier releases are listed in [CHANGELOG.md](CHANGELOG.md).

## E-ink

For e-paper tablets and readers (Boox, reMarkable-style browsers, Kindle browsers, Kobo…): Settings → Appearance → **E-ink display** switches to black on white with outlines instead of colour, no animation or shadows, bigger touch targets, marks instead of colour, and **page up / down buttons** on the edge for scrolling without a flick. *Automatic* turns it on for known e-reader browsers and for the e-ink builds below.

- **Android:** `_android-eink-universal.apk` from a release starts in e-ink mode (it can be turned off in Settings).
- **Web:** open `/eink/` on the hosted site, in the Docker image, or in `_web-eink.zip`. Any other browser can add `?eink` to the address.

## Smartwatches

The **smartwatch layout** is the same app, data, sync and encryption drawn for a small round or square screen: six full-screen pages you swipe between (Now, Tasks, Next, Habits, Focus, More) with a big tick for each task, Add by typing or dictating, the day's timetable, habit check-ins and the focus timer.

- **Wear OS 3 or newer** (Pixel Watch, Galaxy Watch 4 and later, TicWatch and others): `_android-watch-universal.apk` from a release, installed with `adb`.
- **Samsung's older Tizen watches:** `_tizen-unsigned.wgt`. Samsung only runs apps signed with the installer's own certificate, so it is published unsigned. This one is experimental.
- **Web:** open `/watch/` on the hosted site, in the Docker image, or in `_web-watch.zip`. Any other browser can add `?watch` to the address, or choose Settings → Appearance → **Smartwatch layout**.
- **Not possible:** Apple Watch, Garmin, Fitbit and Zepp watches need an app written for each of them. Reminders can still reach them as the phone's notifications.

[docs/WATCHES.md](docs/WATCHES.md) has the install steps and an honest list of what has and has not been tried.

## Features

- **Tasks and lists:** priorities, tags, sections, subtasks, recurring tasks, reminders, attachments and batch editing.
- **Quick add:** natural-language dates, times, repeats, priorities, tags, lists and class markers.
- **Add many at once:** type or paste a list into *Add from text* (Shift + A) to make tasks, events, timeline items, timetable slots, notes, habits or countdowns, with a button that copies the format for an AI to write for you.
- **Statistics (optional):** a heatmap and charts of what you do, filtered by type, action, list or project, and shareable as an image. It needs History, which is off by default and stays on your device.
- **Link by tags and in notes:** anything with the same tag links to the others, and notes can show live task cards, task properties and tag lists.
- **Print:** notes, task lists, calendar, timetable, boards, habits and statistics.
- **Planning views:** calendar, kanban board, projects dashboard, Eisenhower matrix and Gantt chart.
- **Your own layout:** right-click (or press and hold) any page title or tab to pin it next to the sections, and put the sections and pins in the order you like.
- **Contacts:** the people you work and study with, with available hours, emails, phone numbers and notes, linked to tasks, notes and classes, `@mentions`, and your teachers from Classes.
- **Your own sections and packs:** make a section for anything (reading list, recipes, spending) with the fields you choose. A pack is a small file that can also carry a theme, a set of icons, extra fields for tasks and notes, or quick buttons; a bundle installs several packs with one code. Packs have short codes: type one in Settings to add it, or browse the [pack library](https://github.com/JebbyCodes/OpenTick-Packs) (and add your own by pull request). A pack you already have is updated in place and keeps what you typed; update checks are off by default. The summary of the format is in [docs/PACKS.md](docs/PACKS.md), and the library's [documentation](https://github.com/JebbyCodes/OpenTick-Packs/blob/main/docs/README.md) shows how to make every kind.
- **Quick buttons:** round buttons that float over every page and do one thing (add a task, start a note or the timer, run any command), sticky at a corner or draggable anywhere, each with its own key.
- **Timetable and Classes:** recurring weekly slots, lessons, A/B weeks, days off, exams and homework.
- **Habits and focus:** streaks, history charts, and a Pomodoro timer with session tracking.
- **Reminders:** several per task, in the background on every platform, with a sound of your choosing.
- **Markdown notes:** preview, checklists, note links, attachments, undo and redo, and import/export.
- **Customisation:** themes and theme options, custom CSS themes and snippets, fonts and line spacing, icon sets, colours, banners, adjustable panels and keyboard shortcuts.
- **Widgets:** desktop mini-window, Android home-screen widgets (tasks, lists, projects, notes, calendar, timetable, matrix, habits, countdowns, focus) and a compact web widget.
- **Offline-first storage:** data stays on your device unless you enable sync.
- **Optional encryption:** AES-256-GCM encryption for selected local data, backups and cloud sync, protected by a passphrase and recovery key.
- **Flexible sync:** WebDAV or a JSON file in a folder synced by another app; additional Git and S3-compatible providers are available.
- **Import and export:** JSON backups and imports from several task and note formats.
- **Updates on your terms:** an optional update check, off by default; nothing is ever downloaded or installed for you.

## Platforms

| Platform | How to run it |
|---|---|
| Web / PWA | Use the hosted site, the Docker image or `_web.zip` (serve over HTTPS for PWA install), or build `dist/` yourself. |
| Windows | Installer, MSI, portable zip or Store package; 64-bit, 32-bit and ARM64. |
| macOS | Universal `.dmg` (Apple Silicon and Intel). |
| Linux | AppImage, `.deb`, `.rpm` or Snap; 64-bit and ARM64. |
| Android | Universal APK, per-CPU APKs (including 32-bit ARM), an App Bundle, an e-ink APK and a Wear OS APK. |
| iOS | `.ipa` built with Apple signing configured, or build from source in Xcode. |
| E-ink | Android e-ink APK, the `/eink/` web edition, or E-ink display in Settings. |
| Smartwatch | Wear OS APK, an unsigned Tizen package, the `/watch/` web edition, or Smartwatch layout in Settings. |

## Build from source

### Requirements

- [Node.js](https://nodejs.org/)
- For desktop builds: [Rust](https://www.rust-lang.org/) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/)
- For Android: Android SDK/NDK and Java
- For iOS: macOS, Xcode and Apple signing configuration

### Web / PWA

```sh
git clone https://github.com/JebbyCodes/OpenTick.git
cd OpenTick
npm install
npm run build:app
```

The built app is in `dist/`. Serve that directory over HTTPS to enable PWA installation and service-worker features.

### Development

```sh
npm install
npm run dev
```

### Desktop

```sh
npm run icons
npm run tauri dev
npm run tauri build
```

### Android

```sh
npx tauri android init
npx tauri android dev
npx tauri android build --apk
```

### iOS

```sh
npx tauri ios init
npx tauri ios dev
npx tauri ios build
```

iOS device builds need signing configured in Xcode. For platform-specific setup, follow the [Tauri documentation](https://tauri.app/).

## Data and privacy

OpenTick stores tasks and settings locally by default. Sync is optional.

- **Local data:** app data is stored in browser storage; attachments use IndexedDB.
- **Backups:** export your data to JSON and use the app's automatic local snapshots.
- **Sync:** use WebDAV or a supported file/provider option. Keep device clocks reasonably accurate because record conflicts are resolved using timestamps.
- **Encryption:** optional. Keep your recovery key somewhere safe; encrypted data cannot be recovered without the passphrase or recovery key.
- **WebDAV:** use HTTPS, especially on Android. Web/PWA sync can also require the server to allow browser CORS requests.

## Tests

Run the main test suite:

```sh
npm test
```

Browser tests (Python + Playwright with Chromium) run with `npm run test:browser`. `npm run lint:workflows` checks the GitHub workflow files, and `npm run version:check` confirms every file carries the same version.

## Project structure

- `src/` — application HTML, CSS and JavaScript
- `src-tauri/` — Tauri desktop/mobile shell and platform assets (`android-widgets/` holds the Android Kotlin and XML)
- `test/` — Node test suites; `test/browser/` has the Playwright tests
- `scripts/android/` — widget and service installer, signing, version check, APK naming
- `scripts/release/` — `bump-version.mjs` (`npm run bump` / `version:sync`), release notes, asset collection
- `scripts/legal/` — licence and privacy-policy generators
- `scripts/assets/`, `scripts/ci/`, `scripts/screenshots/` — icon generation and the smartwatch picture (`readme-screenshots.py`); the workflow linter; the automated screenshots of the released app ([docs/SCREENSHOTS.md](docs/SCREENSHOTS.md))
- `scripts/watch/` — the Tizen smartwatch package (`make-tizen-wgt.mjs`)
- `packaging/msix/` — Microsoft Store package: manifest, assets, `build-msix.ps1`, `bundle-msix.ps1`
- `snap/` — `snapcraft.yaml` (builds from source) and `ci/` + `local/` (wraps the CI-built `.deb`)
- `Dockerfile`, `docker/` — the self-hosting image
- `.github/workflows/` — `ci`, `release`, `build-*`, `publish-*`, `deploy-pages` (see [docs/RELEASING.md](docs/RELEASING.md))
- `docs/` — privacy policy, F-Droid recipe, release guide, smartwatch guide
- `build-app.mjs` — creates the self-contained web build (`--eink` for the e-ink edition, `--watch` for the smartwatch edition, `--out <dir>`)
- `package.json` — project version and commands

## Contributing

Bug reports and feature requests are welcome in [GitHub Issues](https://github.com/JebbyCodes/OpenTick/issues). For code changes:

1. Fork the repository and create a branch.
2. Run `npm install` and `npm test`.
3. Explain user-visible changes in the pull request and update `CHANGELOG.md` when appropriate.

## License

OpenTick is released under the [Unlicense](https://unlicense.org/). You can copy, modify, distribute and use it commercially.

## Acknowledgements

- [Tauri](https://tauri.app/) for the native application shell.
- The open-source *Timetable* app for the lesson-timetable model behind Classes.
- The authors of the themes and open-source projects whose formats OpenTick supports.
