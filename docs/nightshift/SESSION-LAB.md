# Using NightShift 4.0

## Test a change on your PC

1. Open **My PC → Session lab**. The recommendation uses video memory, recent completed sessions and local captures. Review the two proposed settings. Close the game to apply them. Preview undo restores the values saved before the first change in this group.
2. Keep the same upscaler, frame generation, explicit output resolution and mod preset. Choose a route you can repeat and warm it up once after shader compilation. Avoid menus during a capture.
3. Start the game and open **My PC → Performance**. Record 60 seconds. Repeat twice per preset. PresentMon needs permission to collect frame events. A first capture can require a download.
4. Compare **Benchmarks**. A higher 1% low means the slowest frames were faster. Check stalls per minute too. The displayed rate includes generated frames when active. A missing rendered rate means the driver did not reliably classify frame types.
5. Check **Graphics** with two same-aspect screenshots. Move the divider and compare distant lines, shadows and text. Files stay local. Switching tabs or refreshing removes the comparison.

Adaptive suggestions favor lower memory use on small adapters or repeated pressure. Otherwise, once two presets each have two matched captures, the launcher compares median 1% lows. It retains up to 12 personal captures. Engine history covers up to five sessions. Startup samples cover up to eight plays from launcher activity to the first positive engine FPS line, including logging delay.

## Share without uploading logs

Select a preset capture in Performance. In Benchmarks, copy the card into a message. Your friend can paste it into their collection. Each card contains the schema, GPU family, configured output, frame generation, upscaler, preset, displayed FPS, 1% low, measured rendered FPS if available, duration and stutter count. No names, hardware identifiers beyond GPU family, screenshots, file paths or raw logs are included.

The collection holds up to 200 distinct cards locally. An unknown GPU or automatic resolution prevents a match. Configured defaults can differ across PCs. Results are self-reported. Three matching cards for a preset enable a manual preview. Imported results never feed the personal recommendation. Clear the collection independently of your own captures.

## Investigate a hitch or crash

- Open **Mod health** after playing. The reader uses up to the last 4 MiB of vise.log and the latest startup marker it can find. A partial log can miss events. Compare its timestamp with your session.
- Export new diagnostics from Mods to refresh the saved inventory. Enabled packages and successfully loaded entries measure different things. Native and Classic can use different ViceHook builds. Avoid copying one over the other based on a warning.
- For a repeatable problem, save the current mod preset. Try Safe mode, then restore a group of mods with their required loaders. Repeat the route and reintroduce one group at a time. Keep saves backed up when testing mod-dependent content.
- Under **Stability**, check recent exits, runtime files and shader hashes. Back up the two Classic indexes with the game stopped. The checkpoint lives under the configured cache folder in `.nightshift-index-backup`. Restore checks the build and both file digests. If an existing index differs, it stops. Keep a separate backup of the rest of the cache. A checkpoint cannot recover shader blobs, compiled pipelines, Native packs or saves.

## Check controller input

Focus **My PC → DualSense**, press a button and let go of both sticks. Measure the peak axis movement over five seconds. The Gamepad API reports normalized input after any driver deadzone. Controller navigation covers My PC buttons only. Use the keyboard or mouse to apply settings and operate file dialogs. Navigation stops when the game is running.

## Release scope

This release adds local launcher features. It keeps the Tequila-derived runtime unchanged. It does not provide a hosted community database, automatic upload, automatic mod isolation, dynamic graphics changes during play, new graphics drivers or renderer integrations, new game-event hooks, or a signed release channel. The public ZIP checksums provide integrity checks. They are not digital signatures.
