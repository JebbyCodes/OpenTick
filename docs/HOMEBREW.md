# Homebrew (macOS)

```sh
brew tap JebbyCodes/tap
brew install --cask opentick
```

or in one line: `brew install --cask JebbyCodes/tap/opentick`. Update with `brew upgrade --cask opentick`; remove with `brew uninstall --cask opentick` (add `--zap` to also delete OpenTick's data on this Mac: export a backup first).

The cask installs the same `OpenTick_<version>_universal.dmg` that is attached to the GitHub release (Apple Silicon and Intel), after checking it against the SHA-256 written in the cask.

## The first time you open it

OpenTick's macOS build is **signed and notarised by Apple only when the release was built with the maintainer's Apple developer secrets**; otherwise it is not (see [RELEASING.md](RELEASING.md)), and Homebrew does not change that. If macOS says it cannot verify OpenTick:

- **macOS 15 (Sequoia) or later:** try to open OpenTick once, then go to *System Settings → Privacy & Security*, scroll to *Security* and press **Open Anyway** next to the message about OpenTick, then confirm.
- **macOS 14 or earlier:** Control-click (right-click) OpenTick in *Applications* and choose **Open**, then **Open** again.

Do this only for a download you trust. The cask checks the file against the checksum of the release it was made from, and nothing here asks you to turn off macOS's checks: please do not run `xattr`, `spctl --master-disable` or install with Homebrew's quarantine switches to get around the prompt. If you would rather not open an app that is not notarised, use the web version.

## How the cask is kept up to date

The **Publish / Homebrew** workflow (`.github/workflows/publish-homebrew.yml`) runs for every stable release, after the GitHub release exists:

1. it downloads the real macOS `.dmg` from the release and works out its SHA-256 itself, and refuses to go on unless that equals the line in the release's `SHA256SUMS.txt`;
2. `scripts/release/homebrew-cask.mjs` writes `Casks/opentick.rb` from [`packaging/homebrew/opentick.rb.tmpl`](../packaging/homebrew/opentick.rb.tmpl); it refuses a version that is not `x.y.z` (no pre-releases in the tap) and a checksum that is not 64 hex characters or is a placeholder;
3. it opens a **pull request** on [`JebbyCodes/homebrew-tap`](https://github.com/JebbyCodes/homebrew-tap). It never pushes to the tap, and a person merges it after a look (ideally `brew install --cask ./Casks/opentick.rb` once).

It needs one repository secret, `OPENTICK_HOMEBREW_TOKEN` (a token that can open pull requests on the tap); without it the workflow skips itself with a warning. To run it again by hand: *Actions → Publish / Homebrew → Run workflow → tag*.

**There is no cask file for a version until its release exists.** A checksum cannot be known before the file is built, so none is ever written ahead of time or copied from another release.

### The tap repository

`JebbyCodes/homebrew-tap` needs only `Casks/opentick.rb` (created by the first pull request) and a README; a suggested README is in [`packaging/homebrew/TAP-README.md`](../packaging/homebrew/TAP-README.md). `brew audit --cask --online` and `brew style` on the generated file are worth running once on a Mac, because they could not be run where this was written.
