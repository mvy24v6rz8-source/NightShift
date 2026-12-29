# Releasing NightShift

The owner's standing rules, and how each release keeps them.

## Rule 1: shaders and pipelines stay as they are

An update must not make the owner's PC prepare shaders or pipelines again.

What the code shows (read, not run): the classic shader pack is checked by the content of its files, the pipeline
blobs are filed by graphics card and driver, and neither is keyed by NightShift's version or build number. So a
release that changes no engine or shader file leaves them valid. The native program (`native\tequila.exe`) is
stamped with the build and is made again after any update, as it is after every official Tequila update.

How it is kept:

- NightShift's own changes stay in `launcher/`, `docs/` and the release workflow. Nothing under `apps/`, `crates/`,
  `native/`, `shaders/` or `third-party/` is edited.
- `launcher/tests/nightshift-engine-lock.test.mjs` fails when any of those folders differs from
  `docs/nightshift/engine-lock.json`. `npm test` must pass before a release.
- Do not rename `tequila.exe`, the `native` folder, the app identifier (`app.nightshift.launcher`) or the cache
  folder. The graphics driver files its own shader cache and its per-program settings by program name and path,
  and the launcher's cache lives under the identifier.
- Every changelog entry starts by saying whether shaders and pipelines are unchanged.

## Rule 2: Tequila's updates are included

When recompdev/tequila publishes a release:

1. `git remote add upstream https://github.com/recompdev/tequila.git` (once), `git fetch upstream --tags`.
2. Merge the release tag into a branch. Conflicts are expected only in the files listed in `CHANGES.md`.
3. Read Tequila's changelog for that release. If it says shaders are rebuilt or converted again, Rule 1 cannot be
   kept for that release: tell the owner before publishing and let him choose when to take it.
4. Set `BASED_ON` in `launcher/src/nightshift/tune.js` and its test, run
   `node launcher/tests/engine-lock.mjs --write "Tequila vX.Y.Z"`, and add a changelog entry.
5. `cd launcher && npm test && npx tsc --noEmit && npx vite build`, then run the workflow "Release Windows x64"
   from `main` with the next NightShift version (no dash in it) and `lto: fat`.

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
