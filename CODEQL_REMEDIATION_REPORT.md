# CodeQL remediation report

Repository `JebbyCodes/OpenTick`, base commit `cbff73f`, branch `security/codeql-remediation`. Source: the code scanning export of 83 alerts. Written 30 December 2026.

## Summary

| | Count |
|---|---|
| 1. Outstanding (open) alerts in the export | 77 |
| 2. Fixed and verified (confirmed by GitHub) | 0 |
| 3. Fixed, GitHub rescan required | 73 |
| 4. Requires manual investigation (#76, #77) | 2 |
| 5. Not fixed | 0 |
| Not reproducible (#51, #79) | 2 |

The other 6 alerts were already closed before this work (#1, #53, #54, #73, #83 fixed; #80 dismissed).

**Nothing here has been confirmed by GitHub.** The branch has not been pushed, so GitHub has not scanned it. “Rescan required” means the fault was fixed and checked locally. Local CodeQL (2.27.7, the default code scanning suites) reported 75 results on the base commit for JavaScript, Actions and Python, matching the export file for file, and reports 3 now (#51, #76, #77). Kotlin (#74) was checked separately on a build with stub Android classes. No alert was dismissed or suppressed, and no query suite or rule was changed.

## Decisions for you

1. **#76 / #77, cloud sign-in tokens.** On the web and on Android there is no OS secure store, so tokens are kept unencrypted in browser storage unless the user sets a device passphrase. On desktop a new sign-in is also kept there for the moment before the OS store confirms it. Removing this means either requiring a passphrase, not remembering the sign-in, or adding native secure storage on Android. Each changes how the app behaves, so none was chosen for you.
2. **#51, pasted HTML.** CodeQL still reports it. The HTML is parsed into a detached document that runs no scripts and loads nothing (a browser test checks this). If you agree, dismiss it on GitHub as a false positive.

## Changes in behaviour

- A build’s `ref` input now accepts only the run’s own commit, the tip of the default branch, or the commit of a `v*` tag. A branch name, short id or older untagged commit is refused. Only the release workflow passes it, and what it passes is accepted.
- Android signing no longer writes `keystore.properties`. Every `tauri android build` step needs `ANDROID_KEY_PASSWORD` and `ANDROID_KEY_ALIAS` (the workflows and `docs/RELEASING.md` are updated).
- The Android background receiver is no longer exported. System broadcasts still reach it; other apps cannot.
- Imported SVG drawings and CSS themes are cleaned more strictly. Ordinary files come through as before.

## Every alert

| Alert ID | Rule ID | Severity | Affected file | Root cause | Fix implemented | Verification | Status |
|---|---|---|---|---|---|---|---|
| #1 (G18) | `py/incomplete-url-substring-sanitization` | high | `test/browser/test_packpanels.py`:98 | Host matched as a substring | Fixed earlier, outside this work | Marked fixed by GitHub | FIXED AND VERIFIED |
| #2 (G2) | `py/clear-text-storage-sensitive-data` | high | `scripts/android/configure-signing.py`:36 | Signing password written to `keystore.properties` | Gradle reads it from the environment | Local CodeQL: reported before, not after; real keystore with a Gradle stand-in | FIXED – GITHUB RESCAN REQUIRED |
| #3 (G1) | `actions/cache-poisoning/direct-cache` | high | `.github/workflows/ci.yml`:182 | Cache restored in a job that had checked out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #4 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/actions/setup-node/action.yml`:15 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #5 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/build-web.yml`:46 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #6 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:56 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #7 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:65 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #8 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/build-watch.yml`:106 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #9 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:69 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #10 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:72 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #11 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:75 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #12 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:78 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #13 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:121 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #14 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:132 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #15 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:135 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #16 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:147 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #17 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:162 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #18 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:166 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #19 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:189 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #20 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:234 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #21 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:257 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #22 (G1) | `actions/cache-poisoning/poisonable-step` | high | `.github/workflows/ci.yml`:270 | Repository code run after checking out an unverified `inputs.ref` | Commit verified before the job moves to it | Local CodeQL: reported before, not after; commit-check test | FIXED – GITHUB RESCAN REQUIRED |
| #23 (G7) | `js/redos` | high | `src/js/icopack.js`:18 | Exponential backtracking in the `transform` pattern | Ambiguity removed | Local CodeQL: reported before, not after; timed test | FIXED – GITHUB RESCAN REQUIRED |
| #24 (G10) | `js/prototype-polluting-assignment` | medium | `src/js/bridge.js`:118 | Outside name used as an object key | Only the record’s own keys are looked up | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #25 (G13) | `js/bad-code-sanitization` | medium | `test/allsections.mjs`:22 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #26 (G13) | `js/bad-code-sanitization` | medium | `test/allsections.mjs`:107 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #27 (G13) | `js/bad-code-sanitization` | medium | `test/allsections.mjs`:179 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #28 (G13) | `js/bad-code-sanitization` | medium | `test/allsections.mjs`:179 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #29 (G13) | `js/bad-code-sanitization` | medium | `test/draw.mjs`:35 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #30 (G13) | `js/bad-code-sanitization` | medium | `test/drawpack.mjs`:94 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #31 (G13) | `js/bad-code-sanitization` | medium | `test/formula.mjs`:138 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #32 (G13) | `js/bad-code-sanitization` | medium | `test/packjs.mjs`:81 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #33 (G13) | `js/bad-code-sanitization` | medium | `test/packjs.mjs`:152 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #34 (G13) | `js/bad-code-sanitization` | medium | `test/secaccess.mjs`:14 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #35 (G13) | `js/bad-code-sanitization` | medium | `test/secaccess.mjs`:15 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #36 (G13) | `js/bad-code-sanitization` | medium | `test/secaccess.mjs`:15 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #37 (G13) | `js/bad-code-sanitization` | medium | `test/secaccess.mjs`:15 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #38 (G13) | `js/bad-code-sanitization` | medium | `test/secmore.mjs`:117 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #39 (G13) | `js/bad-code-sanitization` | medium | `test/secmore.mjs`:117 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #40 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:7 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #41 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:7 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #42 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:184 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #43 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:184 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #44 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:184 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #45 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:273 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #46 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:279 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #47 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:286 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #48 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:286 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #49 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:286 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #50 (G13) | `js/bad-code-sanitization` | medium | `test/xfields.mjs`:295 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #51 (G16) | `js/xss` | high | `src/js/clip.js`:142 | Pasted HTML parsed with `DOMParser` | None needed: the parsed document is inert | Browser test: hostile paste runs and loads nothing | NOT REPRODUCIBLE |
| #52 (G14) | `js/stack-trace-exposure` | medium | `test/cloud-mock.mjs`:8 | Test mock returned the exception text | Generic reply; detail logged | Local CodeQL: reported before, not after; cloud tests | FIXED – GITHUB RESCAN REQUIRED |
| #53 (G18) | `js/double-escaping` | high | `src/js/md.js`:65 | Entities decoded in successive replacements | Fixed earlier, outside this work | Marked fixed by GitHub | FIXED AND VERIFIED |
| #54 (G18) | `js/double-escaping` | high | `src/js/md.js`:74 | Entities decoded in successive replacements | Fixed earlier, outside this work | Marked fixed by GitHub | FIXED AND VERIFIED |
| #55 (G4) | `js/double-escaping` | high | `src/js/md.js`:115 | Entities decoded in successive replacements | Single-pass decode | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #56 (G14) | `js/double-escaping` | high | `test/kwords.mjs`:32 | Entities decoded twice in a test helper | Single-pass decode | Local CodeQL: reported before, not after; `test/kwords.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #57 (G11) | `js/incomplete-sanitization` | high | `scripts/release/collect-assets.mjs`:14 | Only dots escaped when building a pattern from a version | All pattern characters escaped | Local CodeQL: reported before, not after; release tests | FIXED – GITHUB RESCAN REQUIRED |
| #58 (G12) | `js/incomplete-sanitization` | high | `scripts/android/gen-widget-layouts.mjs`:146 | Quotes escaped but not backslashes | Backslash first, then quotes and apostrophes | Local CodeQL: reported before, not after; `test/android.mjs` regenerates and compares | FIXED – GITHUB RESCAN REQUIRED |
| #59 (G12) | `js/incomplete-sanitization` | high | `scripts/android/gen-widget-layouts.mjs`:146 | Quotes escaped but not backslashes | Backslash first, then quotes and apostrophes | Local CodeQL: reported before, not after; `test/android.mjs` regenerates and compares | FIXED – GITHUB RESCAN REQUIRED |
| #60 (G11) | `js/incomplete-sanitization` | high | `scripts/release/sync-version.mjs`:38 | Only dots escaped when building a pattern from a version | All pattern characters escaped | Local CodeQL: reported before, not after; release tests | FIXED – GITHUB RESCAN REQUIRED |
| #61 (G9) | `js/incomplete-sanitization` | high | `src/js/clip.js`:64 | A backslash before `\\|` undid the escaping | Preceding backslashes doubled | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #62 (G8) | `js/incomplete-sanitization` | high | `src/js/themes.js`:137 | Only `-` escaped when building a pattern | All pattern characters escaped | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #63 (G14) | `js/incomplete-sanitization` | high | `test/release.mjs`:43 | Only dots escaped when building a pattern | All pattern characters escaped | Local CodeQL: reported before, not after; `test/release.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #64 (G14) | `js/bad-tag-filter` | high | `test/packperm.mjs`:203 | Tag check in a test missed upper case | Case-insensitive | Local CodeQL: reported before, not after; `test/packperm.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #65 (G6) | `js/incomplete-multi-character-sanitization` | high | `src/js/draw.js`:395 | SVG cleaned by cutting out regex matches | SVG read token by token and written out again | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #66 (G6) | `js/incomplete-multi-character-sanitization` | high | `src/js/draw.js`:395 | SVG cleaned by cutting out regex matches | SVG read token by token and written out again | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #67 (G5) | `js/incomplete-multi-character-sanitization` | high | `src/js/core.js`:918 | Tags removed in one pass | Repeat until none is left | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #68 (G7) | `js/incomplete-multi-character-sanitization` | high | `src/js/icopack.js`:34 | Comments removed in one pass | Repeat until none is left | Local CodeQL: reported before, not after; `test/codeql.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #69 (G8) | `js/incomplete-multi-character-sanitization` | high | `src/js/themes.js`:20 | Removing one forbidden part could join another together | CSS tokenised, rules applied until stable | Local CodeQL: reported before, not after; `test/codeql.mjs`; browser CSS-parser fuzzing | FIXED – GITHUB RESCAN REQUIRED |
| #70 (G14) | `js/incomplete-multi-character-sanitization` | high | `test/android.mjs`:8 | Comments removed in one pass in a test | Repeat until none is left | Local CodeQL: reported before, not after; `test/android.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #71 (G14) | `js/incomplete-multi-character-sanitization` | high | `test/kwords.mjs`:32 | Tags removed in one pass in a test helper | Repeat until none is left | Local CodeQL: reported before, not after; `test/kwords.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #72 (G14) | `js/incomplete-url-substring-sanitization` | high | `test/libaccount.mjs`:57 | Address compared by prefix | Origin compared | Local CodeQL: reported before, not after; `test/libaccount.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #73 (G18) | `js/incomplete-url-scheme-check` | high | `src/js/draw.js`:395 | URL scheme check missed schemes | Fixed earlier; its side effect repaired here (G6) | Marked fixed by GitHub | FIXED AND VERIFIED |
| #74 (G3) | `java/improper-intent-verification` | high | `…/gen/android/…/OpenTickBg.kt`:336 | Exported receiver acted on any intent | Not exported; unknown actions ignored | Local CodeQL on a Kotlin stub build: reported before, not after; `test/android.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #75 (G14) | `py/incomplete-url-substring-sanitization` | high | `test/browser/test_calint_panel.py`:78 | Host matched as a substring | Parsed host name compared | Local CodeQL: reported before, not after; browser test | FIXED – GITHUB RESCAN REQUIRED |
| #76 (G15) | `js/clear-text-storage-of-sensitive-data` | high | `src/js/cloudbk.js`:53 | Cloud tokens written to `localStorage` unencrypted | Partly reduced; unencrypted storage remains where described | Token tests pass; local CodeQL still reports 2 writes | REQUIRES MANUAL INVESTIGATION |
| #77 (G15) | `js/clear-text-storage-of-sensitive-data` | high | `src/js/cloudbk.js`:54 | Cloud tokens written to `localStorage` unencrypted | Partly reduced; unencrypted storage remains where described | Token tests pass; local CodeQL still reports 2 writes | REQUIRES MANUAL INVESTIGATION |
| #78 (G14) | `js/incomplete-url-substring-sanitization` | high | `test/calint.mjs`:99 | Host written as a substring check | Host taken from the parsed address | Local CodeQL: reported before, not after; `test/calint.mjs` | FIXED – GITHUB RESCAN REQUIRED |
| #79 (G17) | `js/incomplete-url-substring-sanitization` | high | `test/calint.mjs`:100 | Host checked as a substring in a test | Already fixed on the default branch (`0d69ed2`) | Not reported by local CodeQL on the base commit | NOT REPRODUCIBLE |
| #80 (G18) | `js/incomplete-url-substring-sanitization` | high | `test/calint.mjs`:124 | Host matched as a substring in a test | Dismissed earlier as “mitigated”; left as it was | Dismissal not changed | NOT REPRODUCIBLE |
| #81 (G13) | `js/bad-code-sanitization` | medium | `test/contrast.mjs`:22 | Test code built from `JSON.stringify` alone | Shared `q()` helper also escapes `< > /` U+2028 U+2029 | Local CodeQL: reported before, not after; unit tests | FIXED – GITHUB RESCAN REQUIRED |
| #82 (G14) | `js/polynomial-redos` | high | `test/s3-mock.mjs`:13 | Pattern in a test mock could rescan a long header | Anchored, narrower pattern | Local CodeQL: reported before, not after; cloud tests | FIXED – GITHUB RESCAN REQUIRED |
| #83 (G18) | `js/incomplete-url-substring-sanitization` | high | `test/calint.mjs`:132 | Host matched as a substring | Fixed earlier, outside this work | Marked fixed by GitHub | FIXED AND VERIFIED |

## Details by group

GitHub has independently confirmed only the alerts in G18, which were closed before this work.

### G1. Release builds could be told to run an unchecked commit (#3–#22)
- **Fault:** build and CI workflows passed `inputs.ref` to `actions/checkout`, then ran repository code and used caches with the default branch’s rights. CodeQL flagged the cache step (#3) and each later step that runs code.
- **Exploitability:** very low as the workflows stand. Only `release.yml` passes `ref`, and it passes a commit it made itself. Nothing enforced that.
- **Change:** checkout no longer takes `ref`. A new action, `.github/actions/use-build-commit`, moves to the requested commit only if it is the tip of the default branch or the commit of a `v*` tag, and fails the job otherwise.
- **Why CodeQL stops reporting:** `ref` no longer reaches `actions/checkout`. CodeQL does not understand the check itself; the protection comes from the check.
- **Tests:** `test/codeql.mjs` runs the action’s script against a real git repository, with accepted and refused commits. `test/release.mjs` requires every checkout in a build or CI workflow to be followed by the check.

### G2. Android signing password written to disk (#2)
- **Fault and impact:** `configure-signing.py` wrote the password to `keystore.properties` on the build runner, where later steps could read it.
- **Change:** the generated Gradle block reads it from the step’s environment, and `keytool` takes it with `-storepass:env`, so it is not on a command line either.
- **Tests:** run with a real keystore and a stand-in for Gradle. No signed Android release has been built.

### G3. Android broadcast receiver open to other apps (#74)
- **Fault and impact:** the receiver was exported and ran its background work for any intent, so another app could trigger it.
- **Change:** `android:exported="false"`, and only the six expected actions are handled.
- **Tests:** `test/android.mjs` checks the manifest and the action list. Not run on a device.

### G4. Markdown entities decoded twice (#55)
- **Fault:** typed `&lt;` turned into `<`. The values are escaped again when shown, so no injection path was found; the text was wrong.
- **Change:** one pass decodes each entity once.

### G5. One-pass tag removal in note titles (#67)
- **Fault:** removing tags once can leave a new tag behind. The renderer escapes typed text first, so this is defence in depth.
- **Change:** removal repeats until nothing changes.

### G6. SVG cleaner could be bypassed (#65, #66)
- **Fault and impact:** cutting matches out of the text could create new tags, so a crafted drawing could keep script or remote addresses in an exported file.
- **Change:** the SVG is read token by token and written out again; every `<` in the result starts a tag the cleaner wrote. It takes linear time on hostile input.
- **Also repaired:** the current code strips `data:` everywhere, which broke images embedded in drawings.

### G7. Icon packs (#23, #68)
- **#23:** a short crafted `transform` value in an imported pack could freeze the app (over 10 seconds in the test). The pattern is no longer ambiguous.
- **#68:** comments are removed until none is left. The function already rejected leftover `<!`, so this was not exploitable.

### G8. Imported theme CSS could load remote content (#69, #62)
- **Fault and impact:** a shared theme could make the app contact another server, revealing the user’s IP address and when the app was opened.
- **Change:** the CSS is split into tokens the way a browser reads it, forbidden parts are removed, and both steps repeat until stable.
- **Found while fixing:** the original code could also be passed with quotes, line breaks or comments around a `url()`. These are fixed and tested.
- **#62:** the variable names are fixed in the code, so this was hardening only.
- **Tests:** `test/codeql.mjs`, and fuzzing against Chromium’s own CSS parser with no remote address surviving.

### G9. Table cells copied to Markdown (#61)
- **Fault:** a cell containing a backslash before `|` broke the table. **Change:** those backslashes are doubled.

### G10. App bridge lookup (#24)
- **Fault:** an outside app name such as `constructor` found an inherited member. It was still rejected at the token check, so it was not exploitable.
- **Change:** only the record’s own keys are looked up.

### G11 and G12. Release and widget scripts (#57–#60)
- Incomplete escaping of a version number or a string. The inputs come from the repository itself, so this is robustness.

### G13. Code built as text in tests (#25–#50, #81)
- Test-only, with fixed inputs, so not exploitable. All 27 now use one helper, `q()` in `test/harness.mjs`, which reads back as the same value.

### G14. Other test code (#52, #56, #63, #64, #70–#72, #75, #78, #82)
- Test-only weaknesses in mocks and assertions, fixed as listed in the table. The Android test now generates widget files into a temporary folder instead of rewriting committed ones.

### G15. Cloud sign-in tokens (#76, #77): needs your decision
- **Impact:** someone with access to the device’s browser storage, or script running inside the app, can read the tokens.
- **Changed:** on desktop, tokens that are in the OS secure store are no longer copied back into readable storage when the store fails, and a write still waiting cannot bring tokens back after sign-out.
- **Remaining:** two writes in `src/js/cloudbk.js` (lines 58 and 66): the first desktop save before the store confirms, and web and Android.
- **Trade-off:** if the store fails after tokens are in it, a renewed token lives only in memory. Closing the app before a later save succeeds means signing in again.

### G16. Pasted HTML (#51): not reproducible
- `DOMParser` creates a detached document that runs no script and loads nothing. `test/browser/test_paste_safety.py` pastes hostile HTML and checks both.

### G17. #79
- Already fixed on the default branch by `0d69ed2`.

### G18. Closed before this work (#1, #53, #54, #73, #80, #83)
- #1, #53, #54, #73 and #83 are marked fixed by GitHub. #80 was dismissed as “mitigated”; the dismissal was not touched.

## CI, browser tests and CodeQL reliability

No setup can promise that every run passes: GitHub, package registries and runners have outages of their own. A real test failure still fails the run. The run history on GitHub could not be read, so the causes below come from the code and from local runs.

| Cause found | Change |
|---|---|
| Downloads (pip, apt, npm, cargo, Gradle, Android SDK, Playwright) failed with no second try | Longer timeouts and retries around the download steps |
| Unit tests guessed how long background work takes, and failed on a busy machine | They wait for the work itself |
| Browser tests reached real websites, also through a proxy set in the environment | The browser and the test app can only reach this machine |
| Landscape tests failed when the once-a-minute redraw landed during a swipe | Retried only when a redraw was actually seen |
| Flaky test failed the whole run | On CI, up to 5 failed files are run once more, alone, and reported as FLAKY with a warning |
| A hung test could leave processes behind | Its whole process group is stopped |
| CodeQL builds failed on downloads or lacked logs | Retries, caches, Gradle settings for tracing, and logs uploaded on failure |

- **Verbose:** progress and a heartbeat every minute, a summary table on the run page, and warnings and errors marked on the run.
- **Speed:** `npm test` runs files in parallel (2 min 16 s before, under 1 minute now, on 2 cores). The landscape audit, the slowest part, is now three files. With recorded timings the three CI shards get equal work and one of those files each. A full local browser run takes about as long as before on 2 cores.
- **CodeQL scope:** languages, query suites and rules are unchanged.
- **Pinned:** the Python test packages, with Dependabot set to propose updates.

## Checks run

| Check | Result |
|---|---|
| `npm test` on the untouched original | passed |
| `npm test` on the final code | 84 passed, 0 failed |
| Browser suite on the final code | 66 passed, 0 failed, 0 retried (about 10 minutes on 2 cores) |
| `npm run build:app` | passed |
| `npm run lint:workflows` | passed (20 workflows, 3 actions) |
| CodeQL, JavaScript, Actions and Python | 75 results before, 3 after |
| CodeQL, Kotlin, on a build with stub Android classes | #74 reported before, not after |
| Independent review by a second agent | 6 problems found in the first version of these changes; all 6 fixed |

**Not run:** any workflow on GitHub, a signed Android release, `cargo check`, and tests on real devices.

## Remaining risks

1. Cloud tokens can be stored unencrypted (#76, #77).
2. #51 stays open on GitHub until someone dismisses it.
3. The theme and SVG cleaners are written by hand. They are tested and fuzzed, not proven.
4. `src-tauri/tauri.conf.json` sets `csp: null`. No alert covers it and it was not changed; a content security policy would be a useful second barrier.
5. A new workflow that checks out a requested commit needs the same `use-build-commit` step.

## What to do on GitHub

1. Push the branch and open a pull request into `main`. CodeQL and CI run on it.
2. After merging, the scan of `main` should close #2–#50, #52, #55–#72, #74, #75, #78, #79, #81 and #82. #51, #76 and #77 will stay open.
3. Run the Release workflow with “publish” off to exercise the builds, including Android signing.

## Files changed (77, plus this report)

- `.github/actions/setup-android/action.yml`
- `.github/actions/setup-node/action.yml`
- `.github/actions/use-build-commit/action.yml` (new)
- `.github/dependabot.yml`
- `.github/workflows/build-android.yml`
- `.github/workflows/build-desktop.yml`
- `.github/workflows/build-docker.yml`
- `.github/workflows/build-ios.yml`
- `.github/workflows/build-snap.yml`
- `.github/workflows/build-watch.yml`
- `.github/workflows/build-web.yml`
- `.github/workflows/ci.yml`
- `.github/workflows/codeql.yml`
- `.github/workflows/update-screenshots.yml`
- `docs/RELEASING.md`
- `package.json`
- `scripts/android/configure-signing.py`
- `scripts/android/gen-widget-layouts.mjs`
- `scripts/ci/gradle-settings.sh` (new)
- `scripts/ci/retry.sh` (new)
- `scripts/ci/run-tests.mjs` (new)
- `scripts/release/collect-assets.mjs`
- `scripts/release/sync-version.mjs`
- `src-tauri/android-widgets/kotlin/OpenTickBg.kt`
- `src-tauri/android-widgets/manifest-bg.xml`
- `src/js/bridge.js`
- `src/js/clip.js`
- `src/js/cloudbk.js`
- `src/js/core.js`
- `src/js/draw.js`
- `src/js/icopack.js`
- `src/js/looks.js`
- `src/js/md.js`
- `src/js/packjs.js`
- `src/js/packs.js`
- `src/js/themes.js`
- `test/allsections.mjs`
- `test/android.mjs`
- `test/backup.mjs`
- `test/bkserver.mjs`
- `test/browser/lib.py`
- `test/browser/requirements.txt`
- `test/browser/run.py`
- `test/browser/test_backups.py`
- `test/browser/test_calint_panel.py`
- `test/browser/test_ctxmenu_mouse.py`
- `test/browser/test_landscape.py`
- `test/browser/test_landscape_mid.py` (new)
- `test/browser/test_landscape_wide.py`
- `test/browser/test_notify_panel.py`
- `test/browser/test_packlib.py`
- `test/browser/test_paste_safety.py` (new)
- `test/browser/test_plan_panel.py`
- `test/browser/test_timefmt.py`
- `test/browser/timings.json` (new)
- `test/calint.mjs`
- `test/cloud-mock.mjs`
- `test/cloudbk.mjs`
- `test/codeql.mjs` (new)
- `test/contrast.mjs`
- `test/draw.mjs`
- `test/drawpack.mjs`
- `test/formula.mjs`
- `test/harness.mjs`
- `test/kwords.mjs`
- `test/libaccount.mjs`
- `test/logprivacy.mjs`
- `test/packjs.mjs`
- `test/packperm.mjs`
- `test/plan321.mjs`
- `test/release.mjs`
- `test/s3-mock.mjs`
- `test/secaccess.mjs`
- `test/secmore.mjs`
- `test/smoke.mjs`
- `test/vault.mjs`
- `test/xfields.mjs`

## Commits

- `e44bd4a` security: harden Markdown, icon, theme, drawing and clipboard handling
- `0fe7622` security: paired-app lookup and cloud token storage
- `1e8b678` security: verify a commit before a build switches to it
- `4a53c59` security: Android broadcast receiver and release signing
- `ca169ef` security: fix code scanning findings in tests and release scripts
- `3ed176f` test: regression tests for the code scanning fixes
- `efaec2d` security: close theme cleaner bypasses, linear SVG parsing, safer token saving
- `0e1b4e1` test: steadier, faster and more verbose unit and browser tests
- `f8986e7` ci: retry downloads in workflows and CodeQL, pin Python test packages

## Appendix: alert records

From the export. It gives a severity level but no numeric security score. “Flagged code” is taken from the commit GitHub scanned. The vulnerability and its impact are described under the group named in the table above.

### Rules and CodeQL’s recommendation

| Rule ID | Rule name | CodeQL recommendation, in brief |
|---|---|---|
| `actions/cache-poisoning/direct-cache` | Cache Poisoning via caching of untrusted files | Do not let a privileged workflow cache files that untrusted code could have shaped; isolate or validate. |
| `actions/cache-poisoning/poisonable-step` | Cache Poisoning via execution of untrusted code | Do not run untrusted code in a privileged workflow that shares the default branch cache. |
| `java/improper-intent-verification` | Improper verification of intent by broadcast receiver | Check the action of the received intent before acting on it. |
| `js/bad-code-sanitization` | Improper code sanitization | Do not rely on `JSON.stringify` alone when building code; escape the remaining dangerous characters. |
| `js/bad-tag-filter` | Bad HTML filtering regexp | Use a parser or library; tag patterns must allow every spelling. |
| `js/clear-text-storage-of-sensitive-data` | Clear text storage of sensitive information | Encrypt sensitive data before storing it, or do not store it. |
| `js/double-escaping` | Double escaping or unescaping | Decode in one pass, or handle the escape character in the right order. |
| `js/incomplete-multi-character-sanitization` | Incomplete multi-character sanitization | Use a library, or repeat the replacement until nothing changes. |
| `js/incomplete-sanitization` | Incomplete string escaping or encoding | Escape every occurrence, including the backslash itself. |
| `js/incomplete-url-scheme-check` | Incomplete URL scheme check | Check for `data:` and `vbscript:` as well. |
| `js/incomplete-url-substring-sanitization` | Incomplete URL substring sanitization | Parse the address and compare the host. |
| `js/polynomial-redos` | Polynomial regular expression used on uncontrolled data | Remove the ambiguity in the pattern, or bound the input. |
| `js/prototype-polluting-assignment` | Prototype-polluting assignment | Use a `Map` or a prototype-less object, or check the key. |
| `js/redos` | Inefficient regular expression | Remove the ambiguity in the pattern, or bound the input. |
| `js/stack-trace-exposure` | Information exposure through a stack trace | Send a generic error; keep the detail on the server. |
| `js/xss` | Client-side cross-site scripting | Do not hand untrusted text to an HTML interpreter. |
| `py/clear-text-storage-sensitive-data` | Clear-text storage of sensitive information | Encrypt secrets before writing them, or do not write them. |
| `py/incomplete-url-substring-sanitization` | Incomplete URL substring sanitization | Parse the address and compare the host. |

### Records

| Alert | State | Severity | Lines | Flagged code |
|---|---|---|---|---|
| #1 | fixed | high | 98–98 | `in pg.frames]; assert not any('example.com' in u for u in urls), urls` |
| #2 | open | high | 36–36 | `props.write_text(f"storePassword={password}\nkeyPassword={password}\nkeyAlias={alias}\nstoreFile=` |
| #3 | open | high | 182–189 | `- name: Restore the results of tests that already passed for these exact inputs` |
| #4 | open | high | 15–17 | `- name: Install npm packages (npm ci)` |
| #5 | open | high | 46–49 | `- name: Set up Node.js and install npm packages` |
| #6 | open | high | 56–60 | `- name: Set up Node.js and install npm packages` |
| #7 | open | high | 65–69 | `- name: Install PyYAML (used by the workflow linter)` |
| #8 | open | high | 106–109 | `- name: Set up Node.js and install npm packages` |
| #9 | open | high | 69–72 | `- name: Check that every file carries the same version number` |
| #10 | open | high | 72–75 | `- name: Check the GitHub workflow files for mistakes` |
| #11 | open | high | 75–78 | `- name: Run the unit and regression tests` |
| #12 | open | high | 78–89 | `- name: Build the web app` |
| #13 | open | high | 121–124 | `- name: Set up Node.js and install npm packages` |
| #14 | open | high | 132–135 | `- name: Install the Python packages the browser tests use` |
| #15 | open | high | 135–139 | `- name: Find the Playwright version (the key of the browser download cache)` |
| #16 | open | high | 147–154 | `- name: Install Chromium, its system libraries and the PDF tools` |
| #17 | open | high | 162–166 | `- name: Build the web app` |
| #18 | open | high | 166–182 | `- name: Make sure this shard has browser tests to run` |
| #19 | open | high | 189–194 | `- name: Run this shard's browser tests` |
| #20 | open | high | 234–237 | `- name: Set up Node.js and install npm packages` |
| #21 | open | high | 257–260 | `- name: Build the web app (the Rust code embeds it)` |
| #22 | open | high | 270–273 | `- name: Check that the Rust code compiles` |
| #23 | open | high | 18–18 | `e\|rotate\|skewX\|skewY\|matrix)\(\s*[-0-9.eE+,\s]*\))+\s*$/.test(v) ? v : '';` |
| #24 | open | medium | 118–118 | `rec.used = Date.now();` |
| #25 | open | medium | 22–22 | `() => { const a = saAdapter(${q(t)}); return a ? { name: a.name, fields: a.fields().length } : null; })()'); a` |
| #26 | open | medium | 107–107 | `('probe').remove('classes', ${q(m1.id)}); globalThis.__u = globalThis.__p.done(); return r.ok; })()'); assert.` |
| #27 | open | medium | 179–179 | `e => e.title === 'Week 1'), ${q(act('rm'))}, ${q(id)}); return { ok: __r.ok, why: __r.why, undo: typeof __r.un` |
| #28 | open | medium | 179–179 | `'Week 1'), ${q(act('rm'))}, ${q(id)}); return { ok: __r.ok, why: __r.why, undo: typeof __r.undo }; })()');` |
| #29 | open | medium | 35–35 | `() => { const x = drFromSvg(${q(svg)}, 'copy'); return x; })()');` |
| #30 | open | medium | 94–94 | `B.__run('(() => { const s = ${q({ ...snap, packs: snap.packs.map(r => ({ ...r, state: 'on', draw: r.packId ===` |
| #31 | open | medium | 138–138 | `try { return { ok: xfParse(${q(s)}) !== null }; } catch (e) { return e.xf === true ? { xf: e.message, pos: e.` |
| #32 | open | medium | 81–81 | `board', 'remove', ['tasks', ${q(made.id)}], { active: true, now: Date.now() + 5000, confirm: async m => { glob` |
| #33 | open | medium | 152–152 | `('(() => { Object.assign(S, ${q(snap)}); S.settings.pnRun = {}; migrate(S); })()');` |
| #34 | open | medium | 14–14 | `=> { const s = xsNormalise(${q({ id: 'x-' + o.id, name: o.name, fields: o.fields \|\| [], checkable: !!o.checka` |
| #35 | open | medium | 15–15 | `Normalise({ id: uid(), sid: ${q(sid)}, title: ${q(title)}, vals: ${q(vals)} }); S.centries.push(e); return e.i` |
| #36 | open | medium | 15–15 | `d(), sid: ${q(sid)}, title: ${q(title)}, vals: ${q(vals)} }); S.centries.push(e); return e.id; })()');` |
| #37 | open | medium | 15–15 | `, title: ${q(title)}, vals: ${q(vals)} }); S.centries.push(e); return e.id; })()');` |
| #38 | open | medium | 117–117 | `'settings', 'app', { theme: ${q(other)}, 'time-format': ${q(tf1)}, 'week-start': 'sunday', volume: 30, sound:` |
| #39 | open | medium | 117–117 | `${q(other)}, 'time-format': ${q(tf1)}, 'week-start': 'sunday', volume: 30, sound: false }); globalThis.__undo` |
| #40 | open | medium | 7–7 | `() => { const st = xfdState(${q(s)}, ${q(vals)}); return { vis: { ...st.vis }, eff: { ...st.eff }, calc: { ...` |
| #41 | open | medium | 7–7 | `onst st = xfdState(${q(s)}, ${q(vals)}); return { vis: { ...st.vis }, eff: { ...st.eff }, calc: { ...st.calc }` |
| #42 | open | medium | 184–184 | `t) => R('(() => { const e = ${q(e)}; const n = xfdFillEmpty(${q(s)}, e, ${q(t)}); return { e, n }; })()');` |
| #43 | open | medium | 184–184 | `e)}; const n = xfdFillEmpty(${q(s)}, e, ${q(t)}); return { e, n }; })()');` |
| #44 | open | medium | 184–184 | `= xfdFillEmpty(${q(s)}, e, ${q(t)}); return { e, n }; })()');` |
| #45 | open | medium | 273–273 | `() => { const r = packClean(${q(raw)}); return { pack: r.pack, warnings: r.warnings }; })()');` |
| #46 | open | medium | 279–279 | `t r = packInstall(packClean(${q(tracker())}).pack, { kind: 'file' }); const s = r.sections[0]; return { s, e:` |
| #47 | open | medium | 286–286 | `('(() => { const s = xsById(${q(s.id)}); const st = xfdState(s, ${q(inst.e[0].vals)}); return st.calc[${q(byNa` |
| #48 | open | medium | 286–286 | `)}); const st = xfdState(s, ${q(inst.e[0].vals)}); return st.calc[${q(byName('Percentage done').id)}]; })()'),` |
| #49 | open | medium | 286–286 | `[0].vals)}); return st.calc[${q(byName('Percentage done').id)}]; })()'), { v: 100, err: '' }, 'and the formula` |
| #50 | open | medium | 295–295 | `st r = packClean(JSON.parse(${q(JSON.stringify(out))})); r.pack.id = 'roundtrip'; const i = packInstall(r.pack` |
| #51 | open | high | 142–142 | `w DOMParser().parseFromString(html, 'text/html').body; if (!body) return null;` |
| #52 | open | medium | 8–8 | `application/json' }); res.end(JSON.stringify(o)); };` |
| #53 | fixed | high | 65–65 | `!noLinks && MD_WIKI ? MD_WIKI(name.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(` |
| #54 | fixed | high | 74–74 | `const raw = name.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(` |
| #55 | open | high | 115–115 | `const MD_UNESC = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').rep` |
| #56 | open | high | 32–32 | `const strip = h => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&` |
| #57 | open | high | 14–14 | `w RegExp(re.replace(/\{v\}/g, v.replace(/\./g, '\\.')));` |
| #58 | open | high | 146–146 | `dget_${k}_label">OpenTick · ${n.replace(/"/g, '\\"')}</string>\n    <string name="ot_widget_${k}_desc">${d.rep` |
| #59 | open | high | 146–146 | `name="ot_widget_${k}_desc">${d.replace(/"/g, '\\"')}</string>').join('\n')}\n</resources>\n');` |
| #60 | open | high | 38–38 | `re = new RegExp('(?<![\\d.])${oldV.replace(/\./g, '\\.')}(?![\\d])');` |
| #61 | open | high | 64–64 | `$/i.test(c.tagName)).map(c => clipOne(clipRun(Array.from(c.childNodes), st)).replace(/\\|/g, '\\\|')));` |
| #62 | open | high | 137–137 | `(new RegExp('(?:^\|[;{\\s])' + v.replace(/-/g, '\\-') + '\\s*:\\s*([^;}]+)')); return m ? m[1].trim() : ''; };` |
| #63 | open | high | 43–43 | `w RegExp('^## What's new in ${V.replace(/\./g, '\\.')}\\n'), 'the description starts with what is new');` |
| #64 | open | high | 203–203 | `ck(${q(evil)})'); assert.ok(!/<script\|<b>hi\|<img/.test(eh), 'text a pack supplies is never inserted as HTML');` |
| #65 | open | high | 395–397 | `return String(t).replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?(\[[\s\S]*?\]` |
| #66 | open | high | 395–396 | `return String(t).replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?(\[[\s\S]*?\]` |
| #67 | open | high | 918–918 | `const mdPlain = s => String(mdInline(String(s \|\| ''), true)).replace(/<[^>]*>/g, '').replace(/&lt;/g,` |
| #68 | open | high | 34–34 | `s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/^<\?xml\s[^>]*\?>\s*/i, '').replace(/` |
| #69 | open | high | 20–24 | `return themeDropCalls(themeUnescape(String(css)).replace(/\/\*[\s\S]*?\*\//g, m => (/@(` |
| #70 | open | high | 8–8 | `const xml = rd(xmlPath).replace(/<!--[\s\S]*?-->/g, ''); // the comment explains the rules,` |
| #71 | open | high | 32–32 | `const strip = h => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&` |
| #72 | open | high | 57–57 | `s = () => svc.log.filter(r => r.url.startsWith(SERVICE));` |
| #73 | fixed | high | 395–397 | `return String(t).replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?(\[[\s\S]*?\]` |
| #74 | open | high | 336–343 | `override fun onReceive(context: Context, intent: Intent?) {` |
| #75 | open | high | 78–78 | `; n = len([s for s in seen if 'feeds.example.com' in s]); assert n >= 2, seen  # (the test, then the first syn` |
| #76 | open | high | 53–53 | `calStorage.setItem(CLOUD_SEC, JSON.stringify({ plain: CL.tok })); }); // (the store did not answer: keep them` |
| #77 | open | high | 54–54 | `calStorage.setItem(CLOUD_SEC, JSON.stringify({ plain: CL.tok })); if (typeof secretOs === 'function' && secret` |
| #78 | open | high | 99–99 | `.includes('secret-token') && !cfgText.includes('feeds.example.com'), 'the address is not in the settings'); as` |
| #79 | open | high | 100–100 | `.includes('secret-token') && !log.includes('feeds.example.com'), 'not in the log');` |
| #80 | dismissed | high | 124–124 | `.ok(!log.includes(SECRET) && !log.includes('cal.example.com'), 'not in the log');` |
| #81 | open | medium | 22–22 | `((v, i) => v * 0.91 + drRgb(${q(t.text)})[i] * 0.09))'), shown = run('drShownPaper(${q(paper)}, ${q(view)})'),` |
| #82 | open | high | 13–13 | `ders.authorization \|\| '', m = /Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request,\s*SignedHeaders=([^,]+)` |
| #83 | fixed | high | 132–132 | `.ok(!log.includes(SECRET) && !logHosts.includes('cal.example.com'), 'not in the log');` |
