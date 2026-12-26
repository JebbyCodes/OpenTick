# Accessibility

OpenTick includes accessibility settings that allow users to adjust how information is displayed, how they interact with controls, and how the application provides feedback. These features are intended to accommodate different visual, motor and interaction preferences.

This document lists the accessibility features currently implemented in OpenTick, explains where to find their settings, and describes the existing keyboard, screen-reader and e-ink support. It also records known limitations and explains how to report accessibility issues.

## Priorities

OpenTick provides the following accessibility options under **Settings → Accessibility**.

### Seeing

- **High contrast:** Strengthens text, borders and focus indicators. OpenTick also responds to the operating system's increased-contrast preference.
- **Bold text:** Makes text heavier to improve its visual prominence.
- **Easier-to-read font:** Uses available readability-oriented fonts, including OpenDyslexic, Atkinson Hyperlegible and Lexend, followed by system fallbacks such as Verdana, Tahoma and Trebuchet MS. These fonts are not bundled with OpenTick.
- **Text spacing:** Provides three choices:
  - Normal
  - Relaxed
  - Loose
- **Underline links:** Keeps links underlined instead of relying on hover to distinguish them.
- **Do not rely on colour:** Adds additional indicators for task priority (`!`, `!!` and `!!!`), overdue dates and completed tasks.
- **Greyscale:** Removes colour from the application interface.
- **Mouse pointer:** Provides Normal and Large pointer options.
- **Text labels on icon buttons:** Displays text alongside supported icon-only buttons when suitable label information is available.
- **Reduce transparency and background effects:** Uses more solid panels and removes moving background shapes.

### Moving and tapping

- **Larger tap targets:** Increases the minimum height of many buttons, rows and fields to 44 pixels. This does not apply to every interactive element.
- **Tactile feedback:** Provides vibration feedback for supported devices. This includes a light response to presses and stronger feedback for actions such as completing or deleting something, or encountering an error. It works independently of the sound setting. Vibration requires device and browser support.
- **Strong focus outline:** Adds a thicker, brighter outline to the element currently receiving keyboard focus.
- **Button tooltips:** Displays control descriptions through:
  - Mouse or pen hover.
  - Keyboard focus.
  - Pressing and holding a control on a touchscreen.

  On touchscreens, showing a tooltip by holding a button does not activate that button.

### Thinking and focus

- **Reduce motion:** Turns off interface animations. This is the same setting available under Appearance → Animations. OpenTick also checks the operating system's reduced-motion preference before playing relevant application animations.
- **Ask before moving a task to the bin:** Enables a confirmation before a task is moved to the bin.
- **Messages stay for:** Controls how long temporary messages remain visible:
  - 3 seconds
  - 6 seconds
  - 12 seconds
  - Until I dismiss them

### Screen readers and keyboard

The Accessibility settings include information about existing screen-reader and keyboard support, rather than additional selectable options.

Implemented features include:

- A **Skip to the content** link at the beginning of the page, allowing users to move directly to the main content.
- A live status region for application messages, allowing supported screen readers to receive announcements when messages appear.
- Accessible names and semantic roles on selected controls and interface elements.
- Keyboard focus indicators, including the optional stronger focus outline.
- Keyboard shortcuts for navigating and operating supported application features on computers.
- A searchable keyboard-shortcut list, opened by pressing `?`.

Keyboard shortcuts can be customised under **Settings → Keyboard**. Users can change existing shortcuts, add additional keys or sequences, disable shortcuts and restore their defaults.

The **Show the keys on buttons** option in Settings → Keyboard controls whether shortcut hints are displayed on supported interface buttons.

## Contributor expectations

Contributions that modify existing accessibility features should preserve their intended behaviour and the options available to users.

When changing accessibility-related code, contributors should consider the existing implementation:

- Preserve the accessibility settings and their associated interface behaviour.
- Avoid removing accessible names, labels or semantic information from existing controls.
- Preserve the skip-to-content link and the live status region.
- Keep visible keyboard-focus indicators when modifying interactive elements.
- Preserve the existing text, spacing, contrast and colour-independent presentation options.
- Ensure that changes to animations continue to respect the reduced-motion setting.
- Avoid breaking the larger tap-target and tactile-feedback options.
- Keep keyboard shortcuts and their displayed hints consistent when changing application actions.

OpenTick's automated CI runs `npm test`, builds the application and runs browser tests using Playwright with Chromium. These checks help detect regressions in the application, but they are not a dedicated accessibility audit or a comprehensive screen-reader compatibility test.

## Reporting accessibility issues

Accessibility issues can be reported through the [OpenTick issue tracker](https://github.com/JebbyCodes/OpenTick/issues/new?labels=accessibility), which opens a new issue with the existing `accessibility` label selected.

When reporting an issue, include as much of the following information as possible:

- The task or action you were trying to complete.
- The page, view, setting or URL where the problem occurred.
- What you expected to happen and what happened instead.
- Your OpenTick version.
- Your browser or application environment.
- Your operating system and device.
- The input method or assistive technology involved, including its version where known.
- Any workaround you have found.

Screenshots and recordings are optional. Do not include private information unless it is necessary and safe to share.

You do not need to disclose a disability, diagnosis or medical information to report an accessibility issue.

### Severity

OpenTick uses existing priority labels rather than a separate accessibility severity scale. Maintainers can assign or adjust priority during issue triage.

The available labels are:

- `priority:high`
- `priority:medium`
- `priority:low`

There are no published accessibility-specific resolution targets associated with these labels. Reporters do not need to select a priority when submitting an issue.

### How we respond

Accessibility reports are handled through the project's normal GitHub issue-triage process.

Maintainers review reported problems, may request further information where necessary, and can assign appropriate labels and priorities. Updates and workarounds can be provided through the issue discussion where available.

There are currently no published acknowledgement or resolution deadlines for accessibility issues.

## Ownership and maintenance

Accessibility features are maintained as part of OpenTick's regular application development. The project maintainers are responsible for reviewing accessibility-related changes and handling reported accessibility issues.

There is no separately designated accessibility team or published accessibility review schedule.

This document describes the features currently implemented in the project and should be updated when those features or their settings change.

## Supported environments

OpenTick provides builds for several environments, including:

- **Windows, Linux and macOS:** Desktop application builds.
- **Web:** Browser-based application.
- **Android:** Universal Android application, including a dedicated e-ink build.
- **E-ink devices:** A dedicated e-ink Android application and web version.
- **Smartwatches:** Wear OS 3 or newer builds and an experimental unsigned build for older Samsung Tizen watches.
- **iOS:** An iOS build can be produced when Apple signing is configured or by building through Xcode.

The availability of a build does not mean that every accessibility option has been separately tested on that platform. Some features depend on the device or browser, particularly tactile feedback, keyboard shortcuts and e-ink presentation.

The automated browser tests use Chromium through Playwright. OpenTick does not currently publish a comprehensive tested compatibility matrix for screen readers, browsers, operating systems and assistive technologies.

## Added in 0.12.0

- **Landscape on phones:** pages, setting panels, dialogs, the calendar and the floating bar are meant to fit and scroll in landscape without cutting controls off. `test/browser/test_landscape.py` and the layout tests run phone-sized viewports (landscape from 568×320 up to 932×430, and portrait) and check that nothing overflows sideways and every control can be reached. Browser tests are not a substitute for trying it on a real phone.
- **Drawing in a dark look:** drawings can be shown on a light page, a dark page or the app's look. This changes only how a page is *shown*; a stroke keeps the colour it was drawn in, so a drawing never changes meaning. For near-black or near-white ink that would be hard to see, **Keep every stroke visible** (off by default) draws a thin outline under it on screen. The canvas outline, selection handles, grid and rulers are held to a 3:1 contrast ratio (WCAG 2.1 SC 1.4.11) and the colours of every built-in theme are checked for 4.5:1 text (SC 1.4.3) and 3:1 graphics (SC 1.4.11) by `node test/contrast.mjs`. A pair that falls short would be listed in `test/contrast-known.json` (the list is empty today) and the test fails if a new one appears.
- **Expired and Won't do** are told apart by an icon and a word, not by colour alone.

## Known limitations

The following limitations apply to the current implementation:

- **Dialog focus handling:** The shared modal implementation does not provide universal dialog semantics or focus trapping. Some specialised dialogs implement their own focus handling, but this is not consistent across every dialog.
- **Screen-reader coverage:** OpenTick has a skip-to-content link, a live status region and accessible names or semantic roles on selected interface elements. This does not establish complete screen-reader compatibility, and not every control or state change has been comprehensively evaluated.
- **Tap-target coverage:** The larger tap-target setting increases the minimum size of many commonly used controls, but not every interactive element is guaranteed to reach 44 pixels.
- **Icon-button labels:** The text-label setting applies to supported icon buttons when suitable label information is available. It does not guarantee that every icon-only control receives a visible text label.
- **Tactile feedback:** Vibration depends on device and browser support. iPhones, iPads and most computers cannot provide vibration through a web page. In the Android and iPhone/iPad apps (0.12.0) OpenTick uses the device's own haptics and a **Tactile strength** setting; this has been tested only with stand-ins for the device calls, not on real phones, and some phones need a firmer strength.
- **Readability fonts:** OpenDyslexic, Atkinson Hyperlegible and Lexend are not bundled with the application. Their availability depends on which fonts are installed on the device.
- **Keyboard shortcuts:** Shortcuts are intended for computers and are disabled on phones and tablets. Browsers and operating systems reserve some keyboard combinations, which OpenTick cannot intercept.
- **Assistive-technology testing:** There is no published comprehensive test matrix covering screen readers and other assistive technologies across all supported environments.

## Feedback and improvements

Feedback about the existing accessibility features, their behaviour or this document is welcome.

Suggestions can be submitted through the [OpenTick issue tracker](https://github.com/JebbyCodes/OpenTick/issues). Reports of active barriers should use the accessibility issue-reporting process described above.

This document should remain an accurate description of the accessibility functionality currently available in OpenTick.
