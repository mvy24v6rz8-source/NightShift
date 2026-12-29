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

## Renaming (open)

The owner wants "NightShift" everywhere: text, artwork, the launcher and the program. Text and artwork are free of
Rule 1. The launcher program can be renamed, with one manual download because the 1.0.x updater only knows
`tequila-launcher.exe`. Renaming `tequila.exe` conflicts with Rule 1 (driver cache and per-program settings are
filed by its name) and touches the engine; it waits for the owner's decision.
