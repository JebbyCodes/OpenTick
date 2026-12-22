# Contributing to OpenTick

Thank you for your interest in contributing to OpenTick!

Contributions are welcome, whether they involve fixing bugs, improving existing functionality, introducing new features, improving documentation, expanding test coverage or suggesting improvements to the project.

This document explains how to contribute, configure a local development environment, run the test suite and submit changes for review.

## Before Contributing

Before starting work, please:

1. Read this document and the [Code of Conduct](CODE_OF_CONDUCT.md).
2. Check [existing issues](https://github.com/JebbyCodes/OpenTick/issues) to see whether the problem or proposed feature has already been reported.
3. For substantial changes, open an issue to discuss the proposed approach before beginning implementation.
4. For security vulnerabilities, follow the instructions in [SECURITY.md](SECURITY.md). Do not disclose vulnerabilities through public issues or pull requests.

Small documentation corrections and straightforward bug fixes generally do not require prior discussion.

## Ways to Contribute

There are several ways to contribute to OpenTick:

| Contribution | Examples |
|---|---|
| Bug fixes | Resolving incorrect behaviour, application crashes, rendering defects or compatibility issues. |
| New features | Introducing functionality, improving existing tools or expanding application capabilities. |
| User interface | Improving layouts, accessibility, responsiveness and overall usability. |
| Performance | Reducing unnecessary processing, improving rendering efficiency and optimising resource usage. |
| Testing | Adding regression tests, browser tests and additional coverage for existing functionality. |
| Documentation | Improving installation instructions, guides, explanations and project documentation. |
| Compatibility | Improving behaviour across supported operating systems, browsers and application editions. |
| Security | Strengthening input validation, permissions, data handling and application security. |

Contributions should aim to maintain OpenTick's existing functionality and compatibility while avoiding unnecessary regressions.

## Development Environment

### Requirements

The recommended development environment uses the following tools:

| Dependency | Version | Purpose |
|---|---|---|
| Node.js | 24.x | Application development, building and testing. |
| npm | Bundled with Node.js | Dependency installation and project scripts. |
| Python | 3.13 | Workflow linting and browser testing. |
| Playwright | Python package | Automated browser testing using Chromium. |
| Pillow | Python package | Image and pixel-based browser tests. |
| cryptography | Python package | Cryptographic verification in browser tests. |
| Rust | Stable | Native Tauri application compilation. |
| Cargo | Bundled with Rust | Rust dependency management and compilation. |

Additional platform-specific system dependencies may be required for browser testing and native application compilation.

The GitHub Actions CI workflow uses Node.js 24, Python 3.13 and stable Rust.

### Cloning the Repository

Fork the repository and clone your fork:

```bash
git clone https://github.com/YOUR_USERNAME/OpenTick.git
cd OpenTick
```

Install the project dependencies:

```bash
npm ci
```

`npm ci` installs dependencies using the committed `package-lock.json`, ensuring that the installed packages match the project's lockfile.

### Running the Application

Start the local development server:

```bash
npm run dev
```

To generate a production web build:

```bash
npm run build:app
```

The generated application is placed in `dist/`.

## Project Structure

The repository is organised into several main areas:

| Directory / File | Purpose |
|---|---|
| `src/` | Main application source code, including JavaScript, styles and assets. |
| `src/js/` | Individual JavaScript modules used by the application. |
| `src/css/` | Additional feature-specific stylesheets. |
| `src-tauri/` | Native Tauri application shell and Rust code. |
| `test/` | Node.js unit, regression and feature tests. |
| `test/browser/` | Python-based Playwright browser tests. |
| `test/fixtures/` | Test fixtures and sample data. |
| `scripts/` | Build, release, licensing, privacy and CI utilities. |
| `.github/workflows/` | GitHub Actions workflows for CI, building, releases and distribution. |
| `.github/actions/` | Reusable composite GitHub Actions, including development environment setup. |
| `build-app.mjs` | Application build system. |
| `package.json` | Project metadata and development scripts. |

### Source Code Organisation

OpenTick's build system assembles its JavaScript modules into the final application.

When introducing a new JavaScript module, make sure it is included in the appropriate execution order in `JS_ORDER` within `build-app.mjs`.

Similarly, additional feature-specific stylesheets must be registered in `CSS_EXTRA` when required.

Changes should follow the existing project organisation rather than unnecessarily introducing alternative build systems or restructuring unrelated components.

## Development Guidelines

Please follow these guidelines when modifying the application.

### General Code Quality

- Keep changes focused and avoid modifying unrelated functionality.
- Follow existing naming conventions and code organisation.
- Prefer clear, maintainable implementations over unnecessarily complicated solutions.
- Avoid duplicating existing functionality.
- Remove unused code and unnecessary dependencies.
- Handle errors and unexpected input appropriately.
- Avoid introducing unnecessary network requests or resource-intensive operations.
- Do not hardcode personal information, credentials, API keys or other sensitive information.

### Application Compatibility

OpenTick supports multiple environments and editions.

Changes should consider their impact on the relevant supported platforms, including:

- Web browsers.
- Windows desktop.
- Linux desktop.
- macOS desktop.
- Android.
- iOS.
- E-ink and smartwatch editions.

Not every feature necessarily applies to every platform. However, changes should not unintentionally break functionality in other editions.

### User Interface Changes

For interface-related contributions:

- Maintain consistency with existing application styling and behaviour.
- Consider different screen sizes and display environments.
- Preserve keyboard accessibility and existing interaction patterns.
- Avoid introducing unnecessary visual clutter.
- Consider performance when introducing animations, effects or complex rendering.
- Include screenshots in pull requests when they help demonstrate visual changes.

### Data, Synchronisation and Backups

Changes affecting application data should be treated carefully.

In particular:

- Preserve existing user data wherever possible.
- Consider compatibility with existing saved data and backups.
- Test import and export functionality when relevant.
- Consider synchronisation behaviour and potential conflicts.
- Avoid silently discarding or overwriting user information.
- Include regression tests for changes to data handling.

### Packs and Permissions

Changes involving the pack system should preserve its permission model.

Contributions affecting pack installation, execution, updates, imports, exports or permission enforcement should include appropriate tests.

In particular, ensure that changes do not unintentionally allow packs to access functionality or data beyond their granted permissions.

## Testing

Testing is an important part of contributing to OpenTick.

All substantive changes should be tested before submission. Bug fixes should include regression tests where practical, ensuring that the same problem is less likely to reappear.

### 1. Node.js Tests

OpenTick maintains an extensive collection of Node.js tests covering application functionality, regression cases, security-related behaviour, compatibility and other subsystems.

Run the complete test suite using:

```bash
npm test
```

This executes the tests registered in the `test` script in `package.json`.

When adding a new Node.js test, make sure it is included in that script. Otherwise, it will not be executed as part of the main test suite.

The suite also includes checks for release tooling, version handling, legal information and privacy-related files.

### 2. Browser Tests

OpenTick includes automated browser tests using Python and Playwright.

These tests run against the actual built application using headless Chromium, rather than relying exclusively on mocked application environments.

Install the Python dependencies:

```bash
python -m pip install -r test/browser/requirements.txt
```

Install Chromium:

```bash
python -m playwright install chromium
```

On Linux, the CI environment additionally installs the required Chromium system dependencies and Poppler utilities:

```bash
python -m playwright install --with-deps chromium
sudo apt-get install -y poppler-utils
```

Poppler provides `pdfinfo` and `pdftotext`, which are used by PDF-related browser tests.

Build the application before running the browser tests:

```bash
npm run build:app
```

Run the browser tests:

```bash
python test/browser/run.py
```

Alternatively, use the project npm script:

```bash
npm run test:browser
```

Browser tests are located in `test/browser/` and use the `test_*.py` naming convention.

New browser tests following this naming convention are discovered automatically by the test runner. Unlike Node.js tests, they do not need to be individually registered in `package.json`.

Individual groups of tests can be selected by supplying matching names:

```bash
python test/browser/run.py packlib matrix
```

To force all tests to run without using previously cached results:

```bash
python test/browser/run.py --no-cache
```

The browser test runner uses parallel execution and a result cache to avoid unnecessarily repeating successful tests when their relevant inputs have not changed. Failed tests are not cached.

New browser tests should follow the existing testing infrastructure and should be reproducible without relying on personal user data.

### 3. Version Consistency

OpenTick maintains version information across multiple project files.

Run the version consistency check using:

```bash
npm run version:check
```

Changes involving versioned project files should preserve consistency with the version declared in `package.json`.

Avoid manually changing unrelated version values. When a version update is genuinely required, follow the existing version-management tooling.

### 4. GitHub Actions Workflow Linting

OpenTick includes a custom workflow linter to identify common configuration errors in GitHub Actions.

The recommended local command is:

```bash
npm run lint:workflows
```

This invokes:

```bash
python3 scripts/ci/lint-workflows.py
```

Alternatively, run the script directly:

```bash
python scripts/ci/lint-workflows.py
```

The workflow linter requires PyYAML:

```bash
python -m pip install PyYAML
```

The linter checks matters such as:

- YAML syntax and duplicate keys.
- Missing jobs and invalid job dependencies.
- Unresolved step and workflow references.
- Incorrect or undeclared workflow inputs.
- Missing local scripts, actions and workflows.
- Actions that are not pinned to a version.
- Inconsistent workflow artifact references.
- Unbalanced GitHub Actions expressions.

Contributions modifying GitHub Actions workflows should be checked using this script.

### 5. Rust / Tauri Checks

Changes affecting the native application shell should also be checked using Cargo.

First, build the web application:

```bash
npm run build:app
```

The native Tauri application embeds the generated web application, so the web build must exist before compiling the Rust application.

Then run:

```bash
cargo check --locked --manifest-path src-tauri/Cargo.toml
```

The `--locked` flag ensures that the existing Cargo lockfile is used without silently changing dependency resolution.

The CI workflow also checks that `src-tauri/Cargo.lock` is present and committed.

Rust stable and the relevant platform development libraries are required. Linux compilation requires the native libraries used by Tauri, including GTK and WebKitGTK.

## Continuous Integration (GitHub Actions)

OpenTick uses GitHub Actions to automatically test and validate contributions.

The main CI workflow is:

[`.github/workflows/ci.yml`](.github/workflows/ci.yml)

It runs automatically on:

- Pull requests targeting the repository.
- Pushes to the `main` branch.

It can also be manually triggered through GitHub Actions and is used as a prerequisite in the release workflow.

### CI Checks

The CI workflow runs several independent jobs.

| Job | Checks performed |
|---|---|
| **Tests and checks** | Version consistency, GitHub Actions workflow linting, Node.js tests and production web build validation. |
| **Browser tests** | Playwright tests against the built application using headless Chromium. |
| **Rust check** | Compiles the native Rust application shell using `cargo check --locked`. |

### Tests and Checks

The main test job:

1. Sets up Node.js 24 and installs packages using `npm ci`.
2. Sets up Python 3.13 and installs PyYAML.
3. Runs `npm run version:check`.
4. Runs `python scripts/ci/lint-workflows.py`.
5. Runs `npm test`.
6. Builds the application using `npm run build:app`.
7. Checks that the generated `dist/index.html` exists and is not empty.

### Browser Test Distribution

The browser test job is divided into three parallel shards.

This allows the browser test suite to run across multiple GitHub-hosted runners rather than executing every test sequentially on one machine.

The results of all three shards are combined into a single `Browser tests` check.

The workflow also uses caching to avoid unnecessarily repeating successful browser tests when their relevant inputs have not changed.

Importantly, the runner verifies that each shard has browser tests to execute, helping prevent configuration mistakes from producing a successful result without actually running tests.

### Rust Compilation

The Rust check job:

1. Sets up Node.js and installs npm packages.
2. Installs stable Rust.
3. Installs the required Linux development libraries.
4. Builds the web application.
5. Checks that `src-tauri/Cargo.lock` is present.
6. Runs `cargo check --locked`.

This ensures that changes affecting the native application shell do not introduce compilation errors.

### CI Requirements for Pull Requests

Contributors should ensure that:

- The relevant CI checks pass.
- No new test failures have been introduced.
- The application builds successfully.
- New functionality has appropriate test coverage.
- Existing functionality remains intact.

The CI results are used by maintainers when reviewing contributions. A passing CI run does not replace manual testing where appropriate.

If a check fails, please investigate the failure rather than simply rerunning it without understanding its cause.

You can inspect individual jobs, logs and available diagnostic artifacts through the repository's [GitHub Actions page](https://github.com/JebbyCodes/OpenTick/actions).

### Other GitHub Actions Workflows

The repository maintains additional workflows for building and distributing OpenTick across supported platforms and environments.

These include workflows for:

- Desktop application builds.
- Android builds.
- iOS builds.
- Web application builds.
- Docker images.
- Snap packages.
- Website deployment.
- Release preparation and distribution.
- Package manager publishing.

Not all of these workflows run automatically on every pull request. Some are invoked by the release process or manually through GitHub Actions.

The main `CI` workflow should therefore be treated as the standard automated test suite for pull requests. Separate build and distribution workflows should not be confused with the standard CI test requirements.

## Submitting a Pull Request

Once your changes are ready:

1. Commit your changes to a separate branch in your fork.
2. Push the branch to GitHub.
3. Open a pull request against the `main` branch of `JebbyCodes/OpenTick`.
4. Provide a clear description of the changes.
5. Reference any related issues.
6. Include relevant testing results and screenshots where appropriate.

### Pull Request Descriptions

Please include the following information where applicable:

| Section | What to include |
|---|---|
| Summary | What the contribution changes or introduces. |
| Motivation | Why the change is necessary or useful. |
| Implementation | How the change has been implemented. |
| Testing | Which tests were performed and their results. |
| Screenshots | Visual evidence for interface changes. |
| Compatibility | Any platform-specific considerations. |
| Related issues | Links to issues addressed by the contribution. |

For example:

```markdown
## Summary
Fixes an issue with pack permission validation.

## Changes
- Corrected permission validation.
- Improved handling of invalid permissions.
- Added regression coverage.

## Testing
- npm test
- Browser tests
- GitHub Actions CI
```

Use GitHub's issue-closing references where appropriate, such as `Fixes #123`.

### Pull Request Expectations

- Keep pull requests focused on a single feature, bug fix or related group of changes.
- Avoid including unrelated formatting or refactoring changes.
- Ensure that the pull request is based on an up-to-date version of `main`.
- Resolve merge conflicts before requesting review.
- Address review feedback constructively.
- Do not submit generated build output, local caches or unnecessary temporary files.
- Do not include secrets, private keys, credentials or personal data.

Pull requests may require revisions before they are accepted.

## Commit Messages

Please use clear, descriptive commit messages that explain the purpose of each change.

The project includes changelog-generation tooling that recognises structured commit subjects.

The following formats are recommended:

```text
feat: introduce a new feature
fix: resolve an application bug
perf: improve application performance
docs: update project documentation
test: add regression coverage
refactor: simplify existing implementation
```

Where useful, include a scope:

```text
feat(packs): introduce new pack functionality
fix(sync): prevent duplicate records
perf(calendar): improve rendering performance
```

For breaking changes, the release tooling also recognises the `!` marker:

```text
feat(packs)!: change the pack permission format
```

These formats help make the commit history and automatically generated release notes easier to understand.

## Reporting Bugs and Suggesting Features

For ordinary bugs and feature requests, use:

[GitHub Issues](https://github.com/JebbyCodes/OpenTick/issues)

Please provide enough information for the issue to be understood and investigated.

Bug reports should ideally include:

- The affected OpenTick version.
- Operating system and environment.
- Steps to reproduce the problem.
- Expected behaviour.
- Actual behaviour.
- Relevant screenshots or logs.

For security vulnerabilities, refer to [SECURITY.md](SECURITY.md) instead.

## Code of Conduct

All contributors are expected to follow the project's [Code of Conduct](CODE_OF_CONDUCT.md).

Respectful communication and constructive collaboration are expected across issues, discussions, pull requests and other community spaces.

## Questions

For general project-related enquiries, you can contact:

**dev.opentick@outlook.com**

Thank you for helping improve OpenTick!
