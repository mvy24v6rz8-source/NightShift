# NightShift changelog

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

## 1.1.0 — based on Tequila v0.8.2

Shaders and pipelines: unchanged. No engine or shader file differs from 1.0.1, and the game program is still `tequila.exe`.

- **NightShift everywhere the launcher speaks:** window title, header, hero, notices, update messages, PC Setup checks, Mods and Marketplace texts. "Tequila" stays only where it means Tequila: the credits, and importing a Tequila profile.
- **New logo and icon:** block letters with a crescent moon, in the launcher's own heading typeface.
- **The launcher is `NightShift.exe`.** The update button brings it: a 1.0 launcher updates itself under its old name, then puts `NightShift.exe` beside it at the next start. Open NightShift.exe from then on; `tequila-launcher.exe` stays as a working copy for old shortcuts.
- **Intro:** the new logo fades in still. The chrome film was built from the outlines of the Tequila lettering and is not shown.
- **Not renamed:** `tequila.exe` and the in-game overlay text. The graphics driver files its shader cache and per-program settings by that program's name.
- Texts changed here are English only; other languages show them in English until translated.

## 1.0.1 — based on Tequila v0.8.2

Shaders and pipelines: unchanged. No engine or shader file differs from 1.0.0.

- **Screen names.** My PC shows the names screens are sold under instead of "Generic PnP Monitor", where Windows knows them.
- **Tune says why it is greyed out:** while the game or a shader job runs, or when no data folder is set yet (it no longer saves half a tuning then).
- **"Default" instead of "not set"** for settings the game still has at its own value.
- **Console profile left alone.** Tequila already picks Series X for this card, and switching it would reset graphics settings.
- **Before Play:** pressing Play twice no longer opens two dialogs, and My PC has a button to be asked again about checks you chose to ignore.
- **Messages:** something that went wrong on My PC is shown in red, not green.
- **Start:** opening on My PC no longer hides the Developer Mode tip or a notice from the start.
- **A card that cannot be read** is asked for twice at most, not for ever.

## 1.0.0 — based on Tequila v0.8.2

- **Own name and update source.** The launcher is called NightShift, keeps its app data apart from Tequila's, and its update button asks this repository alone.
- **My PC tab.** Lists the graphics card, processor, RAM and screens it found. *Tune for this PC* shows every setting it would change, with the reason, and changes nothing until Apply. *Undo tuning* puts back what stood before.
- **Tuning profile** for a 12 GB NVIDIA card with 16 threads: Series X profile, the main screen's resolution, DLSS Quality, frame generation 2×, automatic frame cap, medium texture streaming, Max Ray Tracing off. Other hardware is left to Tequila's own suggestions.
- **Two screen checks:** the game opens on the best screen, and that screen runs at its top refresh rate.
- **A word before Play** when a PC check needs a fix or a screen check warns. Play anyway is always there.
