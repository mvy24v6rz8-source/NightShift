# NightShift launcher: design

Date: 2026-12-28. Status: approved by the owner on 2026-12-28. Revised the same day after reading the code (see "Revisions").

## What this is and why

NightShift is a personal spin-off of Tequila v0.8.2 (recompdev/tequila, GPL-3.0-or-later). The owner wants a launcher tuned to one specific PC rather than to every PC, and wants it improved over time from the problems he reports back.

Tequila's launcher already detects hardware and suggests a preset, but it decides by broad tier (for example "11 GB or more: no restriction"). It makes no choices for this exact card, processor, RAM and pair of monitors. NightShift fills that gap.

## The PC it is built for

| Part | Value |
|---|---|
| Graphics card | NVIDIA GeForce RTX 5070, 12 GB, Resizable BAR on |
| Driver | Game Ready 621.47 |
| Processor | AMD Ryzen 7 7800X3D, 8 cores / 16 threads |
| RAM | 32 GB |
| Storage | 954 GB SSD |
| Windows | Windows 11 Home, build 26300 |
| Main monitor | Dell AW2726DM, 2560×1440, 240 Hz, variable refresh |
| Second monitor | AOC 27G50F, 1920×1080, 144 Hz |

## Goals

1. A "My PC" home screen that shows the detected parts and one **Tune for this PC** button.
2. Defaults chosen for this PC, each with a one-line reason shown beside it.
3. A health check that runs before every launch, with a fix button where a fix is possible.
4. Updates with one click, from the owner's own repository.
5. A report-and-fix loop: the owner reports, the fix ships as a new version.

## Not goals (for now)

- Changing the engine (the `crates/`, `apps/larp` and `native/` parts). Launcher only.
- Changing the mod manager, marketplace, trophies or the 15 translations. New text is English first.
- Supporting other PCs well. Other hardware keeps Tequila's stock behaviour.

## What would make it a failure

- It breaks something that works in stock Tequila 0.8.2.
- It changes a setting without saying so, or without a way back.
- It contains game files, or proprietary NVIDIA/AMD/Intel files. It never will; the owner supplies his own game.
- It hides where the code came from. The credits in ATTRIBUTION.md and the GPL license stay.

## Approaches considered

1. **Fork the whole project on GitHub, change only the launcher (chosen).** GitHub's Windows machines build the download using the release workflow that already exists; the launcher's update button points at the fork. Cost: each new official Tequila release must be merged in.
2. **A companion app beside the official launcher.** Survives official updates untouched, but is not the owner's own launcher and cannot change the launcher's screens.
3. **Build on the owner's PC from a folder.** No GitHub, but he would install the Rust, LLVM, Windows SDK, dxc and Node toolchains and compile every update himself.

The owner handed the "how" to the builder; option 1 was the builder's pick and the owner created the fork (mvy24v6rz8-source/NightShift).

## Design

### Identity
- Product name "NightShift" in the window title and the app identifier. The launcher is a portable folder, not an installer: NightShift is extracted into its own folder, keeps its settings file (`launcher-config.json`) there, and so never shares settings with a stock Tequila folder.
- The About screen says "NightShift, based on Tequila v0.8.2" and links to the original project and its credits.

### My PC screen
The first tab. It shows graphics card and VRAM, processor and thread count, RAM, driver version, and both monitors with the one the game will open on. Under it, **Tune for this PC** lists every value it would change, old value beside new, and applies them only when confirmed. **Undo tuning** restores the values from before.

### The tuned profile (starting values)
These are starting points taken from Tequila's own guidance, to be adjusted from the owner's reports. No frame rate is promised.

| Setting | Value | Reason shown to the owner |
|---|---|---|
| Console profile | Series X | 12 GB is above the Series S threshold |
| Resolution | 2560×1440 | The Dell's native resolution |
| Upscaling | DLSS, Quality | Keeps 1440p sharp while saving graphics memory |
| Frame generation | 2× on, 3×/4× offered | An RTX 50 card supports it; higher factors add input lag |
| Frame cap | Auto (the launcher's "somewhat below the screen's refresh" choice) | Keeps variable refresh engaged on a 240 Hz screen |
| VSync / tearing | Left to variable refresh | The Dell reports variable refresh |
| Texture streaming | Medium | Tequila's guidance for cards under 14 GB |
| Texture (mip) cache | Auto | Tequila's guidance for 8–12 GB cards |
| Ray tracing | Hardware; Max Ray Tracing left off | Max RT is aimed at more graphics memory headroom |
| CPU workers | Auto (8 on 16 threads) | The processor has 16 threads |
| CPU profile | Auto, no Intel or dual-chip pinning | A single-chip X3D processor needs neither |
| Pipeline retention in RAM | On | 32 GB leaves room |

### Health check before launch
Reuses Tequila's existing PC Setup checks (driver, pagefile, Resizable BAR, hardware GPU scheduling, graphics preference, overlays and remappers, RAM and disk, game files) and adds two:
- **Right monitor:** the game opens on the Dell, not the AOC.
- **Refresh rate:** the Dell is actually running at 240 Hz in Windows.

A red result shows before Play with its fix button. Play is never blocked; the owner can launch anyway.

### Updates
- The updater's source is the owner's fork. Stock Tequila's update prompts are not shown.
- When official Tequila publishes a release, the builder merges it into NightShift and publishes a NightShift version. NightShift has its own version line starting at `1.0.0`. The About screen names the Tequila version inside.

### Report-and-fix loop
- The existing **Report a problem** button (an anonymized .zip, sent nowhere by itself) stays. The owner attaches the .zip in chat, or just describes the problem.
- `docs/nightshift/ISSUES.md` in the repository logs each report, what was changed, and in which version. It is the durable record between chats.
- `docs/nightshift/CHANGES.md` lists every file NightShift changed relative to Tequila, to keep merges of official releases manageable.

## Constraints

- The builder works on Linux and cannot run the Windows launcher or the game. Verification is: the launcher's tests, a successful Windows build on GitHub, and the owner's reports.
- The release workflow is started by hand from the repository's Actions tab. The owner may need to enable Actions on the fork once.
- GPL-3.0-or-later: source stays public in the fork, license and attribution files stay.

## Left to the builder

- Exact layout and wording of the My PC screen, within the launcher's existing look.
- Which settings keys carry each tuned value, and how the pre-tuning values are stored for Undo.
- Whether the monitor checks can offer a fix or only a tip.
- The order of work, as long as the first version published already has the name change, the update source and the My PC screen.

## Revisions

- **Version names.** The first draft used names like `0.8.2-ns1`. The release workflow marks any version with a dash as a pre-release, and the pinned updater ignores pre-releases, so those versions would never be offered as updates. NightShift uses plain versions from `1.0.0` instead.
- **Frame cap.** The launcher offers a fixed list of caps. Its "auto" choice is the one that sits below the screen's refresh rate, so the profile uses that rather than a custom number.
- **Install.** The launcher ships as a portable .zip, so "installs beside Tequila" means "lives in its own folder".
- **CPU profile (after review).** The profile no longer sets the CPU profile. Its "Auto" picks the launcher's experimental X3D profile, which also turns Async Compute off; that would have been a change the owner was not told about. CPU workers stay on Auto.
- **Pipeline retention (after review).** There is no launcher setting for it; it is on by Tequila's default, so the profile has no row for it.
- **VSync and tearing.** Left as the owner has them: Tequila's defaults already suit a variable-refresh screen.
- **Frame generation.** 2× is what Tune sets from Off; 3× or 4× chosen by the owner count as tuned and are not put back.
- **Where settings live.** A fresh NightShift folder keeps its launcher settings under `%APPDATA%\app.nightshift.launcher`, apart from Tequila's `app.tequila.launcher`. PC Setup's "Import from Tequila" brings a Tequila profile over.
- **Fixes before Play.** The dialog has an "Open PC Setup" button rather than fix buttons of its own, and a "Don't ask about these again" box.
- **Console profile (1.0.1).** The profile no longer sets it: Tequila already chooses Series X for this card, and switching consoles resets graphics settings to that console's preset.
