# Cloud backups (OpenTick 0.12.0)

Google Drive, OneDrive and Dropbox can be the destination of the automatic backups (see `BACKUPS.md` for the schedule, names, retention and errors, which are the same).

## What leaves your device

* **Encrypted first.** With encryption on and its **Backups** switch on, every backup is sealed on your device with your passphrase before it is uploaded. The service stores a file it cannot read.
* If encryption for Backups is **off**, a backup would be readable by the service, so **nothing is uploaded** until you tick *Upload unencrypted backups to …* for that account.
* The permission asked for is the narrowest each service has: Google `drive.file` (only files OpenTick made, in a folder “OpenTick backups”), OneDrive `Files.ReadWrite.AppFolder` and Dropbox *App folder* (one folder each). OpenTick cannot list or open the rest of your storage.

## Signing in

OAuth 2.0 with **PKCE (S256)** and a random `state`, in your own browser. OpenTick never sees your password. **No secret is built into OpenTick.** A *client ID* is a public name; it is set when the app is built (environment variables below) or pasted by you under *Use your own app registration*. Google's token call still wants a client secret even with PKCE (Google says it is not confidential); if you use Google you paste yours, and it is kept sealed with your tokens and sent only to Google.

| | Google Drive | OneDrive | Dropbox |
|---|---|---|---|
| Web version (`https://…`) | yes | yes | yes |
| Desktop app (`opentick://oauth/<service>`) | **no** (Google does not let an installed app return this way; it needs a loopback listener this release does not include) | yes | yes |
| Phones and tablets (app) | no | yes (same link scheme) | yes (same link scheme) |

If a service cannot work on this platform, or no client ID is set, the page says so instead of showing a button that fails.

### Registering a client ID (once, by whoever builds or hosts OpenTick, or by you)

Always choose the **public / native / single-page** client type, never create a secret for it (Google is the one exception, above).

* **Dropbox**: App Console → Scoped access → **App folder**. Permissions `files.content.write`, `files.content.read`. Redirect URIs: your web address (the page, e.g. `https://you.example/OpenTick/`) and `opentick://oauth/dropbox`. Enable PKCE (it is the default for public use).
* **OneDrive**: Microsoft Entra → App registrations → *Accounts in any organizational directory and personal Microsoft accounts*. Platform **Mobile and desktop applications** with redirect `opentick://oauth/onedrive`, and **Single-page application** with your web address. API permission `Files.ReadWrite.AppFolder` (delegated). Note: Microsoft only keeps a refresh token for a *single-page* sign-in for 24 hours, so unattended backups from the **web** version have to be signed in again about daily; the app (native redirect) keeps it for months.
* **Google**: Google Cloud → APIs & Services → enable *Google Drive API*; OAuth consent screen (External; the `drive.file` scope is not “sensitive”); credentials → OAuth client ID, type **Web application**, authorised redirect URI = your web address. Paste its ID and secret in OpenTick.

To build with the IDs of your registrations (they are public values, never put them in the source):

```
OPENTICK_OAUTH_GDRIVE=… OPENTICK_OAUTH_ONEDRIVE=… OPENTICK_OAUTH_DROPBOX=… npm run build
```

### Calendars use the same registrations (0.12.0)

Google Calendar and Microsoft calendars (see `NOTIFICATIONS-AND-CALENDARS.md`) sign in the same way and reuse the registration of the same company, so nothing new is built in. Whoever
registers the apps must also: for **Google**, enable the *Google Calendar API* in the same project (scopes `calendar.app.created`, `calendar.calendarlist.readonly`, `calendar.events.owned.readonly`);
for **Microsoft**, add the delegated permissions `Calendars.Read` and `Calendars.ReadWrite` to the same registration. A calendar sign-in is separate from a Drive/OneDrive one: you can use either alone.

### Disconnecting and revoking

*Disconnect* always deletes the sign-in on this device. **Google and Dropbox** are then told to revoke it. **Microsoft has no revoke call for apps**, so OpenTick can only forget the sign-in here:
to cancel it for good, remove OpenTick under the apps that can use your Microsoft account (account.microsoft.com → Privacy; myapps.microsoft.com for a work account). The Disconnect question for OneDrive says so.
Refresh tokens are replaced whenever the service sends a new one (rotation), and a revoked or expired grant is reported as "sign in again", never retried silently.

## Where the sign-in is kept

On this device only (`opentick.cloud.v1` and `opentick.cloud.v1.sec`), and never as readable text. The tokens (and a Google client secret, if you pasted one) are:

1. sealed with the device passphrase when device encryption is on, like every other saved login;
2. otherwise moved into the operating system's secure store, on the desktop apps and iOS;
3. otherwise (the web, Android) sealed with AES-256-GCM using a key made on this device, kept in the browser's database as a key that cannot be exported. This protects the stored entry if it is copied on its own. It does **not** protect against code running inside OpenTick or somebody who has the whole browser profile: only the device passphrase does that.

If none of these is possible (a browser that will not keep a database), the sign-in is remembered only until OpenTick is closed, and OpenTick says so. A readable entry left by 0.12.0 or earlier is sealed the next time OpenTick starts. **Not** in your data, not in an export, not in the sync file, and nothing a pack can call reaches it (`test/cloudbk.mjs` §7). *Disconnect* revokes the access where the service has a revoke call (Google, Dropbox; Microsoft has none for a public client: remove the app at account.microsoft.com), and always deletes the tokens here. Backups already in your account are left alone.

## Safe to interrupt

Every service makes an uploaded file appear only when all of it arrived (single upload; OneDrive uses an upload session above 3.5 MB), and OpenTick checks the stored size afterwards and deletes a wrong one. A dropped connection, a full account or a revoked sign-in leaves the earlier backups untouched and is reported with what to do (*Reconnect*). Token refresh happens one at a time. A half-finished sign-in expires after 10 minutes, and a forged or replayed return address is ignored (it must carry the `state` of the attempt, once).

## Not verified here

A live sign-in with each service needs a registered client ID; none was available. The protocol (PKCE verification, redirect check, single-use codes, expiring and rotating tokens, revocation), all three file APIs and the failure cases are tested against local mock services (`node test/cloudbk.mjs`). Please make one real connection per service before releasing, and check that your redirect URIs match exactly.
