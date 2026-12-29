# NightShift changelog

## 4.1.0 — Mod isolation, Couch Mode and signed updates

All 486 bundled shader files, the engine build and pipeline inputs are unchanged. Close the game and use **Check for Updates**. Your current selection stays active until you explicitly start a test or apply a profile.

- **Mods → Diagnostics** pauses one supported optional group at a time. Repeat the route, then restore the original selection or test another group. Trials persist across restarts. Unknown plugins and loaders are excluded from the test.
- **My PC → Graphics** compares DLSS, FSR and XeSS using Quality with frame generation and ray reconstruction disabled. Review changes and undo them after comparing captures. Try displayed frame caps and NVIDIA Reflex where supported.
- **My PC → Benchmarks** can fetch the public [community collection](https://github.com/mvy24v6rz8-source/NightShift/tree/main/community) on demand. Submit cards through reviewed pull requests. No automatic uploads.
- **Couch Mode** works across launcher pages. Hold View and Menu together or press Alt+C. Use the bumpers for tabs, D-pad for controls and A or Cross to select. Keyboard input and native dialogs still need desktop controls.
- **DualSense** adds three resistance and vibration profiles that retain speaker settings. Test a short standard gamepad vibration pulse when supported.
- **Signed updates** use a project signature on the version and SHA-256 checksums. Starting with this launcher, installing future releases requires the signature. Older launchers still verify ZIP hashes. The signature covers the release manifest, not Windows Authenticode.

This launcher release uses the existing renderer and game events. It adds no new shader implementation or in-game controller hooks. Capture rates reflect the local machine and are not performance guarantees.

## 4.0.0 — Session lab, mod diagnostics and recovery

The engine build, all 486 shader files and pipeline inputs are unchanged. Close the game and choose **Check for Updates**. Keep your current folder. This launcher update does not enable presets, move mods or change controller settings.

- **Session lab** shows recent exits, memory pressure and time to the first engine FPS reading. Preview and undo five graphics presets. Adaptive suggestions use recent completed sessions and repeat local measurements.
- **Mod health** reads the latest available VISE log, groups severe hitches by the leading component, counts load errors and Kerosene overlay warnings, and compares the two ViceHook files. The leader is a clue, not a confirmed cause.
- **Benchmarks** compares 1% lows and displayed FPS across matched captures. Share a small card manually with a friend. The launcher keeps imported results separate from personal tuning and uploads nothing from this feature.
- **Graphics** compares two local screenshots with a split slider. **DualSense** adds a standard gamepad input monitor, idle stick test and optional My PC navigation.
- **Stability** can back up the two Classic cache indexes and restore missing ones after build and integrity checks. Existing indexes are never replaced. Keep separate backups of shader blobs, saves and Native packs.

This release measures performance and helps test changes. It does not change the renderer, guarantee higher FPS or replace third-party plugins. See the [4.0 guide](https://github.com/mvy24v6rz8-source/NightShift/blob/main/docs/nightshift/SESSION-LAB.md) for limits and testing instructions.

## 3.0.0 — NightShift filenames and automatic upgrades

Shader files and pipeline inputs are unchanged. NightShift keeps the same build ID and cache folders. Windows and your GPU driver may treat the renamed executable as a new program, so the first launch may compile shaders again.

- **New installations** should download **NightShift-win64.zip**. Open **NightShift.exe**. The game runtime is now NightShift-Runtime.exe. The Native folder ships NightShift-Native.exe and NightShift-Native.dll.
- **Existing installations** can use **Check for Updates** with the game closed. A second ZIP named tequila-win64.zip lets older updaters reach 3.0.0. The new launcher migrates the verified runtime files and follows the new path while retaining settings, mods and caches. Update any shortcut that still targets the retired launcher to NightShift.exe.
- **Compatibility** keeps Tequila credits, profile imports and certain internal Native filenames. If you use third-party tools or per-game driver profiles that target the old process name, point them to NightShift-Runtime.exe. Check your mods before playing.

## 2.1.2 — NightShift in the game overlay

Shaders and pipelines are unchanged. The runtime keeps the NightShift 1.1.0 build ID, executable names and cache locations.

- The shader compilation card, performance panel and in-game menu now use a compact NightShift wordmark. The progress display and rendering code are unchanged.
- The release process checks both runtime files against the expected output, so future launcher updates keep the new logo.
- The README now explains NightShift setup, controller options and troubleshooting. GitHub, the download and release notes use one NightShift changelog. Tequila v0.8.2 remains credited as the original base.

Close the game and select **Check for Updates** in NightShift.

## 2.1.1 — Launcher readability

Shaders and pipelines are unchanged. This launcher update keeps the exact NightShift 1.1.0 runtime and build ID. Your settings and DualSense profile stay in place.

- My PC cards now have space around headings, rows and buttons. Display names and refresh rates fit more comfortably in narrow windows.
- Tuning shows current and proposed values side by side and explains when 3× or 4× frame generation stays enabled.
- Page descriptions, settings, runtime details and buttons have more room across the launcher.

## 2.1.0 — Performance, graphics, stability and DualSense

Shaders and pipelines are unchanged. This update reuses the exact NightShift 1.1.0 runtime and build ID used by 2.0.0. It does not clear your caches or change your profiles.

- **My PC → DualSense** previews a PS5 feel preset with strong adaptive triggers, game-driven haptics, dynamic lights and a choice of police radio, all controller audio or a silent speaker. Apply before Play. Use a USB data cable for the first test and leave headphones unplugged from the pad. Police audio plays when the game sends it.
- **Performance** shows engine samples, VRAM, hitch timings and recent sessions. To compare 2×, 3× and 4×, start Play, return here and capture the same route in each mode. The optional 60-second capture downloads and verifies Intel PresentMon 2.6.1. Use the Windows prompt option if tracing needs permission. Return to the game within ten seconds. NightShift keeps the latest 12 summaries locally. Frame splits are labeled estimated or unavailable where the driver cannot identify generated frames.
- **Graphics** checks Windows HDR and reported peak brightness, shows DLSS and Ray Reconstruction evidence, and offers reversible HDR10 and DLSS multiplier changes. Review each change before applying it.
- **Stability** checks shader hashes, cache presence and NVIDIA runtime files. It reports abnormal exits, long frames and likely setting conflicts. Launcher saves keep a previous copy of changed configuration and settings files when writable.

Update in place through Check for Updates. The engine performance settings and controller speaker remain yours to choose.

## 2.0.0 — Independent NightShift releases

Shaders and pipelines are unchanged from NightShift 1.1.0. The game executable, native runtime, build ID and shader files are identical. Existing cache locations and settings are preserved.

- NightShift now follows its own release schedule. All launcher builds check only stable releases from this NightShift repository.
- Removed the unused development update switch. Previous profiles and shortcuts remain compatible.
- Tequila v0.8.2 remains credited as the original base in About and the project credits.

Use Check for Updates from your current installation. No new game installation is needed.

## 1.1.0 — NightShift launcher and icon

Shaders and pipelines were unchanged from 1.0.1.

- Added the crescent logo, app icon and startup screen. Updated English branding across the launcher, setup checks, Mods and Marketplace.
- Made `NightShift.exe` the main launcher. Kept `tequila-launcher.exe` for existing shortcuts and retained the original game executable name. The in-game logo remained unchanged in this release.

## 1.0.1 — Display detection and safer tuning

Shaders and pipelines were unchanged from 1.0.0.

- Displayed monitor model names where Windows provided them. Explained why tuning was unavailable and marked game defaults more clearly.
- Left the console profile alone during tuning to avoid resetting graphics settings.
- Prevented duplicate prelaunch dialogs, added a way to restore ignored checks and improved startup notices, error messages and hardware detection retries.

## 1.0.0 — First NightShift release

- Launched the fork based on Tequila v0.8.2 with separate app data and a NightShift update source.
- Introduced **My PC** with hardware detection, a tuning preview, reasons for each suggested setting and an undo option.
- Added the initial tuning profile for 12 GB NVIDIA cards and 16 CPU threads, plus screen and refresh rate checks before Play.
