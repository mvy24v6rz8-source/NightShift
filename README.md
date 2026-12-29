# NightShift

**An independent spin on [Tequila v0.8.2](https://github.com/recompdev/tequila) for Windows x64.** NightShift builds on Tequila’s D3D12 runtime and launcher to make PC setup, graphics tuning and DualSense controls easier to manage. You can see why a setting is recommended, try it, measure the result and undo the change.

[Download the latest release](https://github.com/mvy24v6rz8-source/NightShift/releases/latest) · [What changed](CHANGELOG.md) · [Report an issue](https://github.com/mvy24v6rz8-source/NightShift/issues) · [Credits](ATTRIBUTION.md)

## New in 4.1

- **Mods → Diagnostics** offers reversible group isolation for supported scripts and plugins. Keep play sessions short and avoid saving while a mod is paused.
- **My PC → Graphics** offers controlled upscaler comparisons, pacing presets and Reflex options. Review results in **Benchmarks**, alongside [opt-in community captures](https://github.com/mvy24v6rz8-source/NightShift/tree/main/community).
- **Couch Mode** extends gamepad navigation across the launcher. Press Alt+C or hold the two center buttons (View and Menu, or Create and Options). Try a vibration pulse and resistance presets in **My PC → DualSense**.
- **Release integrity** uses a versioned, signed checksum manifest. [Verification instructions](https://github.com/mvy24v6rz8-source/NightShift/blob/main/docs/nightshift/RELEASING.md) explain how to check a manual download.

## Session lab

Open **My PC → Session lab** to choose a preset, check the last session or investigate a hitch. Run the same 60-second route twice per preset, then open **Benchmarks** to compare the 1% lows. Use **Mod health** to check VISE separately. See the [measurement and recovery guide](https://github.com/mvy24v6rz8-source/NightShift/blob/main/docs/nightshift/SESSION-LAB.md).

## What NightShift improves

Open **My PC** to find the tools NightShift adds to the original launcher.

| If you want to… | Open | What you can do |
| --- | --- | --- |
| Choose settings for your PC | **Overview** | Check your GPU, memory and displays. On supported hardware, compare current and suggested settings side by side, review the reasons and undo tuning later. |
| Try a preset | **Session lab** | Review recent exits, startup timings and shader matches. |
| Investigate a plugin | **Mod health** | Find severe VISE hitches and compare ViceHook copies. |
| Compare configurations | **Benchmarks** | Compare personal captures and import results shared by friends. |
| Investigate a stutter | **Performance** | Look at frame times, memory use and long frames. Compare captures of the same route with different frame generation settings. |
| Adjust HDR or DLSS | **Graphics** | Check Windows HDR status and reported peak brightness, see which features the game used and preview changes. |
| Use a PS5 controller | **DualSense** | Check USB and speaker detection. Choose adaptive trigger strength, haptics, lighting and police radio, all controller audio or a silent speaker. |
| Investigate a crash | **Stability** | Check shader files, cache presence, runtime components and recent exits before changing settings. |

NightShift has its own release schedule and updater. You don’t need a separate Tequila installation or a Tequila update to keep NightShift current.

## Install or update

1. Download [NightShift-win64.zip](https://github.com/mvy24v6rz8-source/NightShift/releases/latest/download/NightShift-win64.zip) from NightShift Releases.
2. Extract the entire ZIP to a writable folder and open **NightShift.exe**. Keep the files together.
3. Select your own game folder. Use **Runtimes** to install the components your hardware needs, then check **PC Setup** for warnings.
4. Select **Play**. The first launch may need time to compile shaders. The progress card shows how many pipelines are ready.

**Upgrading to 4.1?** Close the game and select **Check for Updates** in your existing launcher. Keep your installation folder. Older updaters use the separate `tequila-win64.zip` compatibility download automatically. The new launcher migrates the bundled runtime and keeps your settings, mods, shaders and pipeline folders in place.

**Use NightShift.exe for your shortcuts.** The launcher starts `NightShift-Runtime.exe`. The Native components ship as `NightShift-Native.exe` and `NightShift-Native.dll`. Native mode may create files with older names internally. Leave those files in place.

Some GPU profiles and external mod tools identify the game by its executable name. Point those tools to `NightShift-Runtime.exe` if needed. A driver may compile shaders again on the first launch even with the existing cache.

## Get more from your setup

- **DualSense** works best over USB. Connect it before starting the game and check **My PC → DualSense**. For police radio, choose the police preset and apply it. Dispatch audio plays when available in the game. If a mod controls the triggers, let only one program drive them.
- **Frame comparisons** use an optional [Intel PresentMon tool](https://github.com/GameTechDev/PresentMon/releases/tag/v2.6.1). NightShift downloads it when you request a capture. Compare the same scene and watch for long frames as well as average FPS.
- **Mods** and **Marketplace** manage optional third-party content. Check each mod’s loader and game version requirements. The release does not include third-party mod packs.
- **Classic** is the default engine. The optional Native engine prepares files locally. If startup fails, check **Console → Open Logs Folder**.

## Credits and licensing

Thank you to **recompdev, Xmarc and the Tequila contributors** for the original launcher, core runtime files, graphics and shader systems that made NightShift possible. NightShift maintains this fork independently. The [full attribution record](ATTRIBUTION.md) credits the earlier projects, contributors and libraries behind that work.

NightShift is distributed under the [GNU GPL v3 or later](LICENSE). Supply your own game files. The download does not include the game or proprietary GPU vendor runtime packages.

For source builds, packaging and cache compatibility checks, see the [NightShift release guide](docs/nightshift/RELEASING.md).
