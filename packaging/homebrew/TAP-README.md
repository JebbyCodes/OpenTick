# JebbyCodes/homebrew-tap

Homebrew casks for [OpenTick](https://github.com/JebbyCodes/OpenTick).

```sh
brew tap JebbyCodes/tap
brew install --cask opentick
```

`Casks/opentick.rb` is written by OpenTick's release workflow from the real macOS `.dmg` of each stable release (the checksum is calculated from that file and compared with the release's `SHA256SUMS.txt`) and proposed as a pull request here.

OpenTick's macOS build is not always signed and notarised by Apple. The cask's caveats say what to do if macOS refuses the first open (*System Settings → Privacy & Security → Open Anyway* on macOS 15 and later; Control-click → Open before that). Nothing in this tap asks you to disable macOS's checks.
