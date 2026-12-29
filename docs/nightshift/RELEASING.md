# Releasing NightShift

The owner's standing rules, and how each release keeps them.

## Rule 1: shaders and pipelines stay as they are

An update must not make the owner's PC prepare shaders or pipelines again.

What the code shows (read, not run): the classic shader pack is checked by the content of its files, the pipeline
blobs are filed by graphics card and driver, and neither is keyed by NightShift's version or build number. So a
release that changes no engine or shader file leaves them valid. The native program (`native\tequila.exe`) is
stamped with the build and can be regenerated when that build ID changes. Launcher-only updates retain the ID.

How it is kept:

- NightShift's own changes stay in `launcher/`, `docs/` and the release workflow. Nothing under `apps/`, `crates/`,
  `native/`, `shaders/` or `third-party/` is edited.
- `launcher/tests/nightshift-engine-lock.test.mjs` fails when any of those folders differs from
  `docs/nightshift/engine-lock.json`. `npm test` must pass before a release.
- Do not rename `tequila.exe`, the `native` folder, the app identifier (`app.nightshift.launcher`) or the cache
  folder. The graphics driver files its own shader cache and its per-program settings by program name and path,
  and the launcher's cache lives under the identifier.
- Every changelog entry starts by saying whether shaders and pipelines are unchanged.

## Independent releases from 2.0.0

There is no required upstream merge. Tequila v0.8.2 is the historical base. Review any external contribution for provenance, licensing, compatibility and performance. Preserve attribution. Stop for owner review before any change that may require shader or pipeline preparation.

1. Update the NightShift version in the launcher package, npm lock, Tauri configuration, launcher Cargo manifest and corresponding launcher lock entry. Add release notes to docs/nightshift/CHANGELOG.md. Keep engine source versions unchanged for launcher releases.
2. Run npm ci, npm test and npm run build in launcher. Run cargo test --release --locked in launcher/src-tauri. Check the protected Git trees and the working tree before publishing.
3. Use Release Windows x64 on main, with the stable version and reuse_runtime enabled. This packages the launcher with the checksum-pinned NightShift v1.1.0 archive. The launcher uses that archive's runtime build ID. The packaging script checks each entry. Never regenerate the lock to bypass a failure.
4. For local packaging set TEQUILA_BUILD_ID to b6c340285d92-20261229045859 before cargo build --release --locked. From the root run scripts/package-launcher.ps1 with -Archive pointing to the official NightShift v1.1.0 ZIP and -Launcher pointing to the new executable. Set TEQUILA_TEST_ZIP to the resulting absolute archive path and run cargo test --release --locked a_built_package_updates_an_older_install -- --ignored from launcher/src-tauri.
5. Publish the verified tequila-win64.zip and SHA256SUMS.txt together. Check the latest release endpoint and compare the published checksum.

Full runtime builds are a separate decision. Record a performance baseline and cache assessment before changing the engine. The overlay reports the runtime version when it is reused.

## Names (decided 2026-12-28)

- The launcher shows "NightShift" and ships as `NightShift.exe`. The zip also carries the same program as
  `tequila-launcher.exe`: the updater of 1.0 knows no other name, and an old shortcut keeps working. The built
  file is still `tequila-launcher.exe` (Cargo package name unchanged); `scripts/build-release.ps1` copies it.
- `tequila.exe`, the `native` folder and the in-game overlay text keep their names (Rule 1; the owner chose this).
- "Tequila" stays in the credits and in "Import from Tequila", which mean Tequila.
- Logo and icon are option B, made by `docs/nightshift/art/render.py` from `logo.html` and `icon.html`.
- The intro shows the logo still (`NIGHTSHIFT_STILL` in `launcher/src/splash.ts`): the chrome film and the
  handwriting are drawn from the outlines of the Tequila lettering.
- Do not rename text in `xemfg.rs` (marks it wrote into files are recognised by their wording), `report.rs`
  (placeholders) or the lines of `main.ts` that read the engine's log ("Tequila runtime …").
