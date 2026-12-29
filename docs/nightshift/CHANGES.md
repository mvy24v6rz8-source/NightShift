# What NightShift changes

Every file NightShift adds or edits relative to Tequila, so that official releases can be merged in without surprises.
The version number is not in this list: the manifests keep Tequila's number, and the release workflow writes NightShift's number at build time.

## Edited Tequila files

| File | What changed | Why |
|---|---|---|
| `launcher/src-tauri/tauri.conf.json` | Product name, window title and identifier | Own name; own app data folder |
| `.github/workflows/release.yml` | `TEQUILA_UPDATE_REPO` set on the launcher build step; release notes taken from `docs/nightshift/CHANGELOG.md` | The update button asks the fork alone; each release says what NightShift changed |
| `launcher/src/main.ts` | Three "TEQUILA" strings on the Play page; imports; a `MyPC` entry in `TABS`, the page title, the subtitle and `renderPane`; `myPcContext()`; the start tab in `refreshReady`; `mayPlayAfterChecks()` and one line in `launchProcess`; My PC re-drawn from `selectTab`, `refreshSettings` and the `process-status` listener; the About line and the four update-banner strings | Name shown to the owner; hooks for the My PC tab |
| `launcher/src/types.ts` | `'MyPC'` added to `Tab` | The new tab |
| `launcher/src-tauri/src/main.rs` | One `mod` line and one command in the handler list | Registers `display_info` |
| `README.md` | Four lines added at the top | Says what the fork is and credits Tequila |

## Added files

| File | Purpose |
|---|---|
| `launcher/src/nightshift/tune.js`, `tune.d.ts` | Tuning logic for the target PC |
| `launcher/src/nightshift/displays.js`, `displays.d.ts` | The two monitor checks |
| `launcher/src/nightshift/mypc.ts`, `nightshift.css` | The My PC tab |
| `launcher/src/nightshift/latest.js`, `latest.d.ts`, `launcher/tests/nightshift-latest.test.mjs` | A value read again on every refresh (the screens) |
| `launcher/src/nightshift/prelaunch.ts` | The word before Play when a check needs it |
| `launcher/src-tauri/src/nightshift_displays.rs` | Reads each screen's size and refresh rate from Windows |
| `launcher/tests/nightshift-tune.test.mjs`, `nightshift-displays.test.mjs` | Tests for the above |
| `launcher/tests/nightshift-identity.test.mjs` | Name, update source, license kept |
| `docs/nightshift/RELEASING.md`, `engine-lock.json`, `launcher/tests/engine-lock.mjs`, `nightshift-engine-lock.test.mjs` | The owner's rules for every release, and the check that engine and shader files did not change |
| `docs/nightshift/CHANGES.md`, `ISSUES.md`, `CHANGELOG.md` | This record; the report log; NightShift's changelog |
| `docs/superpowers/` | Design and build plan |
