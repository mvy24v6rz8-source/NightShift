# NightShift changelog

NightShift's own changes. What Tequila changed is in [CHANGELOG.md](../../CHANGELOG.md).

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
