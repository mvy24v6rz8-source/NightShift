# What NightShift changes

## 3.0.0

- Added NightShift executable discovery and process detection, compatibility migration, translated filename updates and separate verified downloads for current and previous updaters. Engine and shader source trees remain pinned.

## 2.1.2

- README.md and CHANGELOG.md describe NightShift. The release workflow reads the root changelog.
- scripts/package-launcher.ps1 replaces only the shared overlay image in the verified Classic and Native binaries. scripts/set-version.py stages that same asset for full release builds.

## 2.1.1

- Updated shared launcher typography and spacing in tequila-ui.css, plus the My PC description, responsive layout and tuning explanations. No tuning or runtime behavior changed.

## 2.1.0

- launcher/src/nightshift/insights.ts and profiles.js with declarations, mypc.ts, nightshift.css and main.ts add My PC panels, controller shortcuts, review and undo, live log readings and local capture history.
- launcher/src-tauri/src/insights.rs reads DXGI, Raw Input, the existing session parser, runtime checks and the 486-entry docs/nightshift/shader-files.sha256 manifest. It can run the optional Intel tool after hash verification. main.rs registers commands and report.rs exposes the native log merger.
- config.rs and settings.rs back up changed files. The launcher enables the Windows GDI bindings for DXGI output metadata. Package versions and tests follow the launcher release.
- launcher/tests/nightshift-insights.test.mjs and Rust tests cover the preset values, conflicts, metrics, missing information, cache reference, backups and settings round trips.

## Independent maintenance since 2.0.0

- The launcher manifests and locks carry the NightShift version. The original runtime remains protected by the engine lock.
- The Rust updater and main command use one stable feed. The old preference is retained only for profile compatibility. The frontend removes the switch and credits the base. Identity, package and cache tests cover the change. Five process.rs tests now create the required temporary shader fixture.
- The release workflow defaults to scripts/package-launcher.ps1 for verified runtime reuse. scripts/set-version.py handles engine stamping for full builds. The former external mirror publisher is retired.
- README, attribution, Discord configuration documentation, handoff and release policy reflect independent development.

## Original differences from Tequila

## Edited Tequila files

| File | What changed | Why |
|---|---|---|
| `launcher/src-tauri/tauri.conf.json` | Product name, window title and identifier | Own name; own app data folder |
| `.github/workflows/release.yml` | Protected tree checks and runtime reuse; release notes taken from `docs/nightshift/CHANGELOG.md` | The update button asks the fork alone; each release says what NightShift changed |
| `launcher/src/main.ts` | Three "TEQUILA" strings on the Play page; imports; a `MyPC` entry in `TABS`, the page title, the subtitle and `renderPane`; `myPcContext()`; the start tab in `refreshReady`; `mayPlayAfterChecks()` and one line in `launchProcess`; My PC re-drawn from `selectTab`, `refreshSettings` and the `process-status` listener; the About line and the four update-banner strings | Name shown to the owner; hooks for the My PC tab |
| `launcher/src/types.ts` | `'MyPC'` added to `Tab` | The new tab |
| `launcher/src-tauri/src/main.rs` | One `mod` line and one command in the handler list | Registers `display_info` |
| `launcher/src/main.ts`, `controls.ts`, `palette.ts`, `mods/mods.ts`, `mods/strings.json`, `marketplace/strings.json`, `launcher/index.html` | "TEQUILA"/"Tequila" → "NightShift" in shown text (1.1.0); the logo import | The owner wants the NightShift name everywhere |
| `launcher/src-tauri/src/config.rs`, `main.rs`, `native.rs`, `pcsetup.rs`, `players.rs`, `process.rs`, `shader_cache.rs`, `support.rs`, `updater.rs` | The same in messages (1.1.0); in `updater.rs` and `config.rs` also the name `NightShift.exe`, and `adopt_new_name()` called from `main.rs` | Name; the launcher's new program name |
| `launcher/src/splash.ts` | `NIGHTSHIFT_STILL`: the still logo is always shown | The film is drawn from Tequila's lettering |
| `launcher/src-tauri/icons/icon.ico` | Replaced by NightShift's icon | Own artwork |
| `scripts/build-release.ps1` | `NightShift.exe` added to the payload, the zip and the checks | The launcher's new program name |
| `README.md` | Four lines added at the top | Says what the fork is and credits Tequila |

## Added files

| File | Purpose |
|---|---|
| `launcher/src/nightshift/tune.js`, `tune.d.ts` | Tuning logic for the target PC |
| `launcher/src/nightshift/displays.js`, `displays.d.ts` | The two monitor checks |
| `launcher/src/nightshift/mypc.ts`, `nightshift.css` | The My PC tab |
| `launcher/src/assets/nightshift-logo.png`, `docs/nightshift/art/` | NightShift's wordmark and icon, and what they are rendered from |
| `launcher/src/nightshift/latest.js`, `latest.d.ts`, `launcher/tests/nightshift-latest.test.mjs` | A value read again on every refresh (the screens) |
| `launcher/src/nightshift/prelaunch.ts` | The word before Play when a check needs it |
| `launcher/src-tauri/src/nightshift_displays.rs` | Reads each screen's size and refresh rate from Windows |
| `launcher/tests/nightshift-tune.test.mjs`, `nightshift-displays.test.mjs` | Tests for the above |
| `launcher/tests/nightshift-identity.test.mjs` | Name, update source, license kept |
| `docs/nightshift/HANDOFF.md` | A summary for whoever picks the project up next |
| `docs/nightshift/RELEASING.md`, `engine-lock.json`, `launcher/tests/engine-lock.mjs`, `nightshift-engine-lock.test.mjs` | The owner's rules for every release, and the check that engine and shader files did not change |
| `docs/nightshift/CHANGES.md`, `ISSUES.md`, `CHANGELOG.md` | This record; the report log; NightShift's changelog |
| `docs/superpowers/` | Design and build plan |
