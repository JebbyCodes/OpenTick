# Notifications to other apps and calendars (OpenTick 0.12.0)

Both live in **Settings → Widgets & integrations**. Both are **off until you set them up**: OpenTick makes no request to any of these services before then, sends no telemetry, and opens
no connection in the background that you did not choose.

## Notifications to other apps

OpenTick can tell another app when something happens, for example a backup failed.

| Service | What you enter | Notes |
|---|---|---|
| **ntfy** (ntfy.sh or your own server) | server address, topic, optional access token, priority, tags, optional click address | the topic name is the only thing protecting a topic on a public server: choose one nobody can guess, or use your own server with a token |
| **Gotify** | server address, application token | |
| **Apprise** (API server) | server address, a key or a list of Apprise URLs | one door to many services |
| **A webhook** | address, optional header | any service that accepts an HTTP POST, including a self-hosted notifier of the ntfy kind (a notifier named "Sundown" could not be confirmed to exist, so it is covered by this generic webhook rather than by a built-in one) |

**Events:** backup started / finished / failed, a restore test passed or failed, a sync conflict, a sync that failed, a pack was updated, a pack was refused a permission. Each is a switch.
The default is **failures only**. There are **quiet hours** (held messages are sent as one digest afterwards), repeats of the same event are held back, and a send that fails is retried with
growing pauses (and given up on after a few tries) without ever blocking a backup or a sync. There is no licence or trial in OpenTick, so there is no event for one.
**Send a test notification** sends one message now so you can see it arrive.

**Where the secrets are:** an access token or key goes to the operating-system store where the device has one (otherwise this device's storage, sealed with your device passphrase or with a key kept on the device; readable only on a page opened over plain http from another machine, where the browser offers no encryption). It is never
in your data, an export, a sync file, a backup, the log or a diagnostics report; the log and the report say which services are *on*, not their addresses. Notifier settings are this device's own:
a new device sends nothing until you set it up there.

## Calendars

| Kind | Read | Write | Notes |
|---|---|---|---|
| **.ics file** (download) | | yes | your tasks as events, or as to-dos; finished ones only if you ask. A file you can import anywhere |
| **.ics address** (a subscription feed) | yes | | events come in as tasks. The address is a secret (many feeds work with a private link), so it is kept like a login |
| **CalDAV** (Nextcloud, Fastmail, iCloud, Radicale, …) | yes | yes | needs a server address, a user and a password (an app password where the service has them). Changes use ETags (`If-Match` / `If-None-Match`), so another device's edit is never overwritten |
| **Google Calendar** | yes | yes | signs in with OAuth 2.0 and PKCE in your own browser; writes go to a calendar called "OpenTick" that OpenTick makes (scope `calendar.app.created`); your other calendars are read with a read-only scope |
| **Microsoft calendar** (Outlook.com, Microsoft 365) | yes | yes | OAuth 2.0 and PKCE; Microsoft has no scope narrower than "calendars", so OpenTick holds `Calendars.ReadWrite` when you let it write |

How it behaves:

* Events become tasks in a list called "Calendar: <name>"; they are **copies**, so change them in the calendar. Ticking one done in OpenTick is kept. A repeating event is expanded for the next
  90 days (and the last 7); the supported rules are daily, weekly, monthly and yearly with an interval, count, until date, weekdays and excluded dates. Anything else is counted and said so.
* Your tasks with a date go out as events with a fixed id made from the task, so **two devices never create duplicates**. Finished, won't-do and expired tasks are taken off the calendar. Events you
  add to the OpenTick calendar yourself are never touched.
* **Safety check:** a run that would remove more than ten tasks, and more than half of what is there, stops and asks instead.
* Each calendar is switched on separately and syncs while OpenTick is open (every few minutes, with growing pauses after an error). Nothing syncs while the app is closed.
* **Disconnect** deletes the sign-in here. For Google it also asks Google to revoke it. **Microsoft has no such call for apps**, so remove OpenTick under *Apps and services* in your Microsoft account
  (account.microsoft.com → Privacy), or myapps.microsoft.com for a work account.
* Google and Microsoft sign-ins reuse the app registrations of Google Drive and OneDrive (see `docs/CLOUD-BACKUPS.md`): whoever builds or hosts OpenTick must also enable the *Google Calendar API*
  and the *Calendars* permission on those registrations. No client secret is built into OpenTick (Google's own sign-in asks for one, which you paste; it stays on the device).
* Not done: the calendars built into Android, iOS, macOS and Windows (they need native code this version does not have); "reads busy/free"; invitations and attendees.

## Tests, and what was not verified

`node test/notify.mjs`, `node test/calint.mjs`, `python3 test/browser/test_notify_panel.py` and `python3 test/browser/test_calint_panel.py` cover the request each service gets, opt-in, quiet hours, retries,
the secrets staying out of every store, calendar writing and reading, ids that match across two devices, ETag conflicts, the safety check, token renewal and revocation, and the panels on a phone in
portrait and landscape. **All of it ran against stand-in servers** (`test/cal-mock.mjs` and fakes for ntfy, Gotify and Apprise that follow their published request shapes). No real ntfy, Gotify,
Apprise, Google, Microsoft or CalDAV account was available, and the Google and Microsoft sign-ins need registered client IDs, so a live check of each is still to be done.

Sources the design follows: ntfy publishing docs, Google Calendar API v3, Microsoft Graph calendar API, CalDAV (RFC 4791), iCalendar (RFC 5545), OAuth for native apps (RFC 8252) and PKCE
(RFC 7636) with the current OAuth security guidance (RFC 9700), HTTP ETags and preconditions (RFC 9110).
