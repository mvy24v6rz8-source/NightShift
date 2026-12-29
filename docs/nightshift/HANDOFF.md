## NightShift 3.0.0

NightShift-win64.zip is the user download. Keep the older asset too for migration. See the [release guide](RELEASING.md) before packaging.

## NightShift 2.1.2

Use the [root changelog](../../CHANGELOG.md) and the [release guide](RELEASING.md). The runtime overlay image is now packaged separately from the pinned source archive. Older notes below reflect earlier versions.

# NightShift 2.1.0 handoff

See the 2.1.0 changelog and CHANGES.md for the new My PC panels. The runtime and launcher build ID still match NightShift 1.1.0. The optional capture tool is pinned to Intel PresentMon 2.6.1. A standard trace on this PC returned access denied. The separate Windows prompt option is user initiated. Live gameplay capture, the physical controller and controller audio still need real gameplay verification. The default speaker remains off.

## 2.0.0 handoff

Maintain NightShift independently. Tequila v0.8.2 is credited as the historical base. The old upstream merge requirement is retired. Follow RELEASING.md for runtime reuse, launcher versions and release checks. The updater is pinned in source to mvy24v6rz8-source/NightShift. No game settings or caches should be changed during development.

The desktop 1.1.0 installation contained both launcher names. The Windows display reader returned AW2726DM at 2560×1440 240 Hz primary and 27G50F at 1920×1080 144 Hz. Both checks passed. All 58 JavaScript tests and 476 regular Rust tests passed. The separate archive upgrade test passed, including the cache, backup and rollback checks. The release was built locally with the frozen NightShift runtime. Actual game startup after updating still needs observation.

## Archived handoff through 1.1.0

The following record is historical. Current release instructions above supersede it.


Written 2026-12-29 for an assistant picking this project up with no earlier context. Everything here is also backed
by files in the repository; where this page and the repository disagree, the repository is right.

## What this is

NightShift is the owner's personal fork of [recompdev/tequila](https://github.com/recompdev/tequila) v0.8.2
(GPL-3.0-or-later): the same runtime, with a launcher tuned to his one PC. He reports problems or wishes in chat;
the assistant changes the code, publishes a new version, and the launcher's update button picks it up.

- Repository: https://github.com/mvy24v6rz8-source/NightShift (default branch `main`)
- Latest release: **v1.1.0** (https://github.com/mvy24v6rz8-source/NightShift/releases/tag/v1.1.0)
- Owner's verdict on 1.0.0: "It runs fantastic." He has not yet reported on 1.0.1 or 1.1.0.
- No game files and no proprietary NVIDIA/AMD/Intel files are in the repository or its releases. The owner supplies
  his own copy of the game. Keep it that way.

## The owner's PC (what the tuning targets)

| Part | Value |
|---|---|
| Graphics card | NVIDIA GeForce RTX 5070, 12 GB, Resizable BAR on, driver 621.47 |
| Processor | AMD Ryzen 7 7800X3D (8 cores / 16 threads) |
| RAM / storage | 32 GB / 954 GB SSD |
| Windows | Windows 11 Home, build 26300 |
| Main screen | Dell AW2726DM, 2560×1440, 240 Hz, variable refresh |
| Second screen | AOC 27G50F, 1920×1080, 144 Hz |

## The owner's standing rules

1. **Updates must not make his PC prepare shaders or pipelines again.**
2. **Updates must include Tequila's own updates** when the original project publishes them.
3. **The NightShift name everywhere**, except that the game program stays `tequila.exe` (his choice, because of
   rule 1) and "Tequila" stays where it really means Tequila (credits, "Import from Tequila").
4. Nothing changes a setting without showing it first; tuning has an undo; Play is never blocked.

How rules 1–3 are kept is written in `docs/nightshift/RELEASING.md`. Read it before any release.

## Where things are

| File | What it holds |
|---|---|
| `docs/nightshift/RELEASING.md` | The rules above, the release steps, the Tequila merge steps, naming decisions |
| `docs/nightshift/CHANGES.md` | Every file NightShift added or edited relative to Tequila (keeps merges manageable) |
| `docs/nightshift/CHANGELOG.md` | NightShift's own changelog; release notes are taken from here |
| `docs/nightshift/ISSUES.md` | Log of the owner's reports and which version answered each |
| `docs/nightshift/engine-lock.json` | Content ids of the engine and shader folders; a test fails if they change |
| `docs/nightshift/art/` | Logo and icon sources (`logo.html`, `icon.html`) and `render.py` |
| `docs/superpowers/specs/…-design.md` | The approved design, with a "Revisions" list of every later decision |
| `docs/superpowers/plans/…-launcher.md` | The original build plan for 1.0.0 |
| `launcher/src/nightshift/` | NightShift's own launcher code |
| `launcher/tests/nightshift-*.test.mjs` | Its tests (57 pass as of 1.1.0) |

## How the code is laid out

The launcher is a Tauri 2 app: TypeScript + Vite front end (`launcher/src`), Rust back end (`launcher/src-tauri`).
NightShift keeps decisions in small pure JavaScript modules so they can be tested with `node --test`, and keeps its
hooks into Tequila's files thin:

- `tune.js` — the tuning profile for the PC above, the list of changes, undo data, button state, value wording.
- `displays.js` — the two screen checks (game opens on the best screen; main screen at its top refresh rate).
- `latest.js` — a value re-read on every refresh; a guard so a dialog is never open twice.
- `mypc.ts` — the My PC tab. `prelaunch.ts` — the dialog shown before Play when a check needs attention.
- `launcher/src-tauri/src/nightshift_displays.rs` — reads each screen's size, refresh rates and name from Windows.
- Hooks in Tequila's own files are listed one by one in `CHANGES.md`.

The engine (`apps/`, `crates/`, `native/`, `shaders/`, `third-party/`) is **not edited**. That is what rule 1 rests on.

## What each release did

- **1.0.0** — own name and update source; My PC tab with Tune and Undo; two screen checks; dialog before Play.
- **1.0.1** — nine small fixes from the code review; real monitor names; engine lock test; `RELEASING.md`.
- **1.1.0** — "NightShift" in the launcher's text; new logo and icon (block letters with a crescent moon); the
  launcher ships as `NightShift.exe` (and also as `tequila-launcher.exe` for old launchers and shortcuts); the
  intro shows the logo still.

## How to release

1. Work on a branch. From `launcher/`: `npm ci`, then `npm test && npx tsc --noEmit && npx vite build`.
2. Add a `## <version>` section to `docs/nightshift/CHANGELOG.md`, starting with whether shaders and pipelines are
   unchanged. Update `CHANGES.md` and `ISSUES.md`.
3. Merge into `main` and push.
4. On GitHub: Actions → **Release Windows x64** → Run workflow → branch `main`, version like `1.1.1` (never with a
   dash: a dash marks a pre-release, and the launcher's updater ignores pre-releases), lto `fat`.
5. The run takes about 30 minutes and publishes `tequila-win64.zip`. The version number is written into the files
   by the workflow; the manifests in the repository keep Tequila's number (`0.8.2`) on purpose.

The asset name `tequila-win64.zip`, the app identifier `app.nightshift.launcher` and the program name `tequila.exe`
must not change.

## What has never been verified

Be straightforward with the owner about these; none has been seen on a real PC by an assistant.

- **Updating from one NightShift version to the next.** Whether any shader or pipeline preparation appears after an
  update is known only from reading the code (caches are keyed by file content, graphics card and driver, not by
  version). The owner has been asked to report; no answer yet.
- **The 1.0.x → 1.1.0 update path** and whether `NightShift.exe` appears after the restart. The code compiled on
  GitHub; nobody has watched it run. The zip's contents were not listed directly.
- **The logo's size in the real header and banner.** It was only seen in a mock-up. It may need resizing
  (`launcher/src/nightshift/nightshift.css`, last block).
- **Monitor names** from the new Windows call, and the two screen checks against his real screens.
- **Whether the starting values are good for the game** (DLSS Quality, frame generation 2×, automatic frame cap,
  medium texture streaming, Max Ray Tracing off). They come from Tequila's own guidance, not from measurement.
- The launcher's Rust unit tests are not run by the workflow, and no Rust toolchain was available while writing.

## Open questions waiting on the owner

1. Did any shader or pipeline preparation appear after updating to 1.0.1 or 1.1.0?
2. Did `NightShift.exe` appear, and how do the logo and icon look?
3. What names does My PC show for the two screens?

## Known limits and things not done

- The in-game overlay still says "TEQUILA v…": that text is in the engine. Changing it is possible without touching
  shaders, but it is an engine edit to redo at every Tequila merge. The owner has not asked for it.
- The 3D chrome intro is not shown: it is built from hand-traced outlines of the Tequila lettering
  (`launcher/src/logo3d.ts`). Rebuilding it for the new logo would be a project of its own.
- Reworded texts are English only; the 15 translations still say the old wording or fall back to English.
- On My PC, a setting still at the game's own value shows as "Default"; the launcher does not know the game's
  default values, so a row can list a change from Default that ends up the same.
- The tuning does not set the console profile, the CPU profile, VSync or tearing (reasons in the design's
  "Revisions").
- No Tequila release newer than v0.8.2 has been merged yet. The steps are in `RELEASING.md`; if a Tequila release
  says it rebuilds shaders, tell the owner before publishing and let him choose when to take it.

## What the next assistant needs

- Write access to the repository (or the owner pasting patches), and a way to start the GitHub workflow or have the
  owner click it.
- To read `RELEASING.md` and `CHANGES.md` before changing anything.
- To keep the owner's reports in `ISSUES.md`, so the record survives the next handoff too.
