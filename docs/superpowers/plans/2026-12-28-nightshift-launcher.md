# NightShift Launcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Tequila v0.8.2 launcher into NightShift 1.0.0: own name, own update source, a "My PC" tab with a reversible tuning profile for one specific PC, and two monitor checks shown before Play.

**Architecture:** All decisions (what to tune, what a display check reports) live in small pure JavaScript modules under `launcher/src/nightshift/`, tested with `node --test` exactly like the existing `preset.js`. The Tauri/Rust side gains one small file that reports raw display facts. `main.ts` gets only thin hooks, so official Tequila releases keep merging cleanly.

**Tech Stack:** Tauri 2, TypeScript 5.9, Vite 7, Rust (launcher backend), `node --test`, GitHub Actions (`.github/workflows/release.yml`).

**Spec:** `docs/superpowers/specs/2026-12-28-nightshift-launcher-design.md`

## Global Constraints

- Launcher only: no edits under `crates/`, `apps/larp/`, `native/`, `shaders/`.
- No edits to the mod manager, marketplace, trophies or files under `launcher/src/locales/`. New text is English.
- `LICENSE` and `ATTRIBUTION.md` stay unchanged. No game files, no proprietary NVIDIA/AMD/Intel files.
- No setting changes without showing old and new value and getting a confirmation; every tuning has an undo.
- Play is never blocked by a check.
- Hardware other than the target PC keeps Tequila's stock behaviour.
- Release asset name stays `tequila-win64.zip` and the program names stay `tequila-launcher.exe` / `tequila.exe` (the updater and the engine expect them).
- Version line starts at `1.0.0`; no dash in published versions.
- Every file NightShift adds or changes is listed in `docs/nightshift/CHANGES.md`.
- The builder cannot run Windows binaries. Proof per task: `cd launcher && npm test` and `npx tsc --noEmit`; proof for the whole: a green "Release Windows x64" run.

## Review Focus

1. Hardware fields are `null` (VRAM, display size, CPU name unknown): the My PC tab shows "not detected" for that part and Tune offers nothing for settings that depend on it.
2. A different PC (not 12 GB NVIDIA with 16 threads): `tuneFor` returns `{ matched: false }` and the tab says the profile is for another PC; nothing is changed.
3. Only one monitor, or the 1080p screen is the Windows primary: the "right monitor" check reports it instead of throwing.
4. Browser storage unavailable: tuning still applies after a notice that Undo will not be available; nothing throws.
5. The owner changed a tuned setting by hand before pressing Undo: Undo restores only the keys the tuning changed, to their pre-tuning values.

---

## File Structure

| File | Responsibility |
|---|---|
| `launcher/src/nightshift/tune.js` (+ `tune.d.ts`) | Pure: target profile for a PC, list of changes, undo data |
| `launcher/src/nightshift/displays.js` (+ `displays.d.ts`) | Pure: the two monitor checks from raw display facts |
| `launcher/src/nightshift/mypc.ts` | Renders the My PC tab and wires its buttons |
| `launcher/src/nightshift/prelaunch.ts` | Collects red checks and renders the pre-Play notice |
| `launcher/src/nightshift/nightshift.css` | Styles for the above, using existing theme variables |
| `launcher/src-tauri/src/nightshift_displays.rs` | `display_info` command: raw facts for each monitor |
| `launcher/tests/nightshift-tune.test.mjs`, `nightshift-displays.test.mjs` | Tests |
| `docs/nightshift/CHANGES.md`, `docs/nightshift/ISSUES.md` | Merge record and report log |

---

### Task 1: Identity, version line and update source

**Files:**
- Modify: `launcher/src-tauri/tauri.conf.json`, `launcher/package.json`, `launcher/src-tauri/Cargo.toml` (package version only), `launcher/src/main.ts` (lines 1063–1072: page title and subtitle), `.github/workflows/release.yml`, `README.md` (top only)
- Create: `docs/nightshift/CHANGES.md`, `docs/nightshift/ISSUES.md`, `launcher/tests/nightshift-identity.test.mjs`

**Interfaces:**
- Produces: product name `NightShift`; identifier `app.nightshift.launcher`; launcher version `1.0.0`; constant `BASED_ON = 'Tequila v0.8.2'` exported from `launcher/src/nightshift/tune.js` (created here as a one-line module, extended in Task 2).

- [ ] **Step 1: Write the failing test** `launcher/tests/nightshift-identity.test.mjs`

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8')

test('launcher is named NightShift 1.0.0 with its own identifier', () => {
  const conf = JSON.parse(read('../src-tauri/tauri.conf.json'))
  assert.equal(conf.productName, 'NightShift')
  assert.equal(conf.identifier, 'app.nightshift.launcher')
  assert.equal(conf.app.windows[0].title, 'NightShift')
  assert.match(conf.version, /^1\.\d+\.\d+$/)
  assert.equal(JSON.parse(read('../package.json')).version, conf.version)
})

test('release build pins the updater to the repository that builds it', () => {
  const yml = read('../../.github/workflows/release.yml')
  assert.match(yml, /TEQUILA_UPDATE_REPO:\s*\$\{\{\s*github\.repository\s*\}\}/)
})

test('license and attribution are kept', () => {
  assert.match(read('../../LICENSE'), /GNU GENERAL PUBLIC LICENSE/)
  assert.ok(read('../../ATTRIBUTION.md').length > 0)
})
```

- [ ] **Step 2:** Run `cd launcher && npm test`. Expected: the first two tests FAIL.
- [ ] **Step 3:** Set `productName`, window `title` to `NightShift`, `identifier` to `app.nightshift.launcher`, and version `1.0.0` in `tauri.conf.json`, `package.json` and the `[package] version` of `launcher/src-tauri/Cargo.toml`. Before changing the Cargo version, confirm with `grep -n CARGO_PKG_VERSION launcher/src-tauri/src/*.rs` that the updater compares the launcher's own version to the release tag; if it compares a different value, change that value's source instead and note it in CHANGES.md.
- [ ] **Step 4:** In `release.yml`, add `TEQUILA_UPDATE_REPO: ${{ github.repository }}` to the `env:` of the step "Build launcher executable". Change nothing else in the workflow.
- [ ] **Step 5:** In `main.ts` change the two user-visible strings at lines 1063 and 1071–1072 from `TEQUILA` to `NightShift`, and make the 1071 subtitle read `NightShift v${version} · based on Tequila v0.8.2 · …` using `BASED_ON`. Leave every other `TEQUILA` string (they describe importing from Tequila folders, which is still true).
- [ ] **Step 6:** Add four lines at the very top of `README.md`: what NightShift is, that it is a personal fork of recompdev/tequila v0.8.2 under GPL-3.0-or-later, a link to the original, and that credits are in ATTRIBUTION.md. Leave the rest.
- [ ] **Step 7:** Create `docs/nightshift/CHANGES.md` (table: file, what changed, why) with this task's files, and `docs/nightshift/ISSUES.md` (table: date, report, change, version) with no rows.
- [ ] **Step 8:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 9:** Commit: `git commit -m "NightShift 1.0.0: name, identifier, update source"`.

### Task 2: Tuning profile logic

**Files:**
- Modify: `launcher/src/nightshift/tune.js`
- Create: `launcher/src/nightshift/tune.d.ts`, `launcher/tests/nightshift-tune.test.mjs`

**Interfaces:**
- Consumes: the `Hardware` shape from `launcher/src/types.ts` (`gpu`, `vramBytes`, `logicalCores`, `ramBytes`, `cpu.x3d`, `cpu.hybrid`).
- Produces:
  - `tuneFor(hardware, mainDisplay) -> { matched: false, why: string } | { matched: true, launch: Record<string, string|number|boolean>, settings: Record<string, string>, reasons: Record<string, string> }` where `mainDisplay` is `{ width, height, refreshHz, vrr } | null`.
  - `changesFor(target, currentLaunch, currentSettings) -> Array<{ store: 'launch'|'settings', key, from, to, reason }>` (only keys whose value differs).
  - `undoFrom(changes) -> { launch: Record<string, unknown>, settings: Record<string, string> }` (the `from` values).
  - `LABELS: Record<string, string>` (a readable name for every key `tuneFor` can return).

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { tuneFor, changesFor, undoFrom, LABELS } from '../src/nightshift/tune.js'

const PC = { gpu: 'NVIDIA GeForce RTX 5070', vramBytes: 12227 * 2 ** 20, logicalCores: 16,
  ramBytes: 32 * 2 ** 30, cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor', hybrid: false, x3d: true, logicalCores: 16 } }
const DELL = { width: 2560, height: 1440, refreshHz: 240, vrr: true }

test('the target PC gets the approved starting profile', () => {
  const t = tuneFor(PC, DELL)
  assert.equal(t.matched, true)
  assert.deepEqual(t.launch, { console: 'series-x', resolution: '2560x1440', frameCap: 'auto',
    subrenderWorkers: 0, cpuProfile: 'auto', vsync: false, allowTearing: false })
  assert.deepEqual(t.settings, { upscaler: 'dlss', upscaler_mode: 'quality', frame_generation: '2x',
    frame_generator: 'dlss', texture_streaming_quality: 'medium', beer_rr: 'off' })
  for (const key of [...Object.keys(t.launch), ...Object.keys(t.settings)]) {
    assert.ok(t.reasons[key], `reason for ${key}`); assert.ok(LABELS[key], `label for ${key}`)
  }
})

test('unknown display leaves resolution and frame cap alone', () => {
  const t = tuneFor(PC, null)
  assert.equal('resolution' in t.launch, false); assert.equal('frameCap' in t.launch, false)
})

test('other hardware is not tuned', () => {
  for (const hw of [{ ...PC, vramBytes: null }, { ...PC, vramBytes: 8 * 2 ** 30 },
    { ...PC, gpu: 'AMD Radeon RX 9070' }, { ...PC, logicalCores: 12 }, { ...PC, gpu: null }]) {
    const t = tuneFor(hw, DELL); assert.equal(t.matched, false); assert.ok(t.why)
  }
})

test('changes list only what differs, and undo restores exactly those', () => {
  const t = tuneFor(PC, DELL)
  const changes = changesFor(t, { ...t.launch, frameCap: 'off' }, { ...t.settings, upscaler_mode: 'balanced' })
  assert.deepEqual(changes.map(c => [c.store, c.key, c.from, c.to]),
    [['launch', 'frameCap', 'off', 'auto'], ['settings', 'upscaler_mode', 'balanced', 'quality']])
  assert.deepEqual(undoFrom(changes), { launch: { frameCap: 'off' }, settings: { upscaler_mode: 'balanced' } })
  assert.deepEqual(changesFor(t, t.launch, t.settings), [])
})
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL (functions not exported).
- [ ] **Step 3:** Implement the four exports. Match rule: `gpu` contains `NVIDIA`, VRAM from 11 GiB up to but not including 14 GiB, `logicalCores >= 16`, `cpu.hybrid !== true`. The `vsync: false, allowTearing: false` pair is included only when `mainDisplay.vrr` is true. Before fixing the key names, confirm each against the code and correct the test if one differs: launch keys in `launcher/src/types.ts` (`LaunchOptions`), settings keys and allowed values in `launcher/src-tauri/src/settings.rs`. Reason texts come from the spec's profile table.
- [ ] **Step 4:** Write `tune.d.ts` with the signatures above.
- [ ] **Step 5:** Run `npm test` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 6:** Commit: `git commit -m "NightShift: tuning profile logic"`.

### Task 3: Display facts and the two monitor checks

**Files:**
- Create: `launcher/src-tauri/src/nightshift_displays.rs`, `launcher/src/nightshift/displays.js`, `launcher/src/nightshift/displays.d.ts`, `launcher/tests/nightshift-displays.test.mjs`
- Modify: `launcher/src-tauri/src/main.rs` (one `mod` line, one entry in the `invoke_handler` list)

**Interfaces:**
- Produces (Rust): `#[tauri::command] pub fn display_info() -> Vec<Display>` with `Display { name: String, width: u32, height: u32, refresh_hz: u32, max_refresh_hz: u32, primary: bool }`, serialized camelCase. On non-Windows it returns an empty list.
- Produces (JS): `mainDisplayOf(displays) -> { width, height, refreshHz, vrr: boolean } | null` (the primary one; `vrr` is passed in by the caller as a second argument defaulting to `false`), and `displayChecks(displays) -> Array<{ id: 'ns-main-display' | 'ns-refresh', title, status: 'ok'|'warn'|'info', detail }>`.

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { displayChecks, mainDisplayOf } from '../src/nightshift/displays.js'

const dell = { name: 'Dell AW2726DM', width: 2560, height: 1440, refreshHz: 240, maxRefreshHz: 240, primary: true }
const aoc = { name: 'AOC 27G50F', width: 1920, height: 1080, refreshHz: 144, maxRefreshHz: 144, primary: false }
const by = (list, id) => list.find(c => c.id === id)

test('best screen primary at full refresh passes both checks', () => {
  const checks = displayChecks([dell, aoc])
  assert.equal(by(checks, 'ns-main-display').status, 'ok')
  assert.equal(by(checks, 'ns-refresh').status, 'ok')
})

test('a lesser screen as primary is a warning that names the better one', () => {
  const c = by(displayChecks([{ ...dell, primary: false }, { ...aoc, primary: true }]), 'ns-main-display')
  assert.equal(c.status, 'warn'); assert.match(c.detail, /Dell AW2726DM/)
})

test('primary running below its top refresh is a warning with both numbers', () => {
  const c = by(displayChecks([{ ...dell, refreshHz: 60 }, aoc]), 'ns-refresh')
  assert.equal(c.status, 'warn'); assert.match(c.detail, /60/); assert.match(c.detail, /240/)
})

test('no display facts gives info, not an error', () => {
  assert.deepEqual(displayChecks([]).map(c => c.status), ['info', 'info'])
  assert.equal(mainDisplayOf([]), null)
})

test('a single screen passes the main-display check', () => {
  assert.equal(by(displayChecks([dell]), 'ns-main-display').status, 'ok')
})
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `displays.js`. "Better" means more pixels, then higher `maxRefreshHz`. Details are plain sentences that say what to change in Windows (Settings → System → Display).
- [ ] **Step 4:** Implement `nightshift_displays.rs` under `#[cfg(windows)]` with `EnumDisplayDevicesW` + `EnumDisplaySettingsW` (`ENUM_CURRENT_SETTINGS` for the current mode; iterate modes for `max_refresh_hz` at the current resolution), declaring the functions with `#[link(name = "user32")]` the way `hardware.rs::primary_display` does (no new crate). Any failed call skips that display. Register the command in `main.rs`.
- [ ] **Step 5:** Run `npm test`, `npx tsc --noEmit`. Expected: PASS. (The Rust file is proven by the Windows build in Task 6.)
- [ ] **Step 6:** Commit: `git commit -m "NightShift: display facts and monitor checks"`.

### Task 4: My PC tab

**Files:**
- Create: `launcher/src/nightshift/mypc.ts`, `launcher/src/nightshift/nightshift.css`
- Modify: `launcher/src/types.ts` (add `'MyPC'` to `Tab`), `launcher/src/main.ts` (TABS entry placed first with label `My PC`; one branch where the pane for a tab is rendered; import of the css)

**Interfaces:**
- Consumes: `tuneFor`, `changesFor`, `undoFrom`, `LABELS` (Task 2); `displayChecks`, `mainDisplayOf` (Task 3); commands `hardware_info`, `display_info`, `save_config`, `save_settings`, `load_settings`, `pc_checks`.
- Produces: `renderMyPc(host: HTMLElement, ctx: MyPcContext): void` and `interface MyPcContext { config: Config; settings: Values; hardware: Hardware | null; saveLaunch(patch): Promise<void>; saveSettings(changes): Promise<void>; refresh(): void }`. `main.ts` builds `ctx` from its existing state and save helpers (`save_config` at line 785, `save_settings` at line 840).

- [ ] **Step 1:** Add to `nightshift-tune.test.mjs` a test for the pure helper the tab uses: `describeHardware(hardware, displays) -> Array<{ label, value }>` exported from `tune.js`, asserting that the target PC yields rows `Graphics card`, `Graphics memory` (`12 GB`), `Processor`, `Threads` (`16`), `RAM` (`32 GB`), one row per display with resolution and refresh, and that every `null` field yields the value `not detected`. Run: FAIL.
- [ ] **Step 2:** Implement `describeHardware`. Run: PASS.
- [ ] **Step 3:** Implement `renderMyPc`: the hardware rows; the tuned-profile table (setting, current value, tuned value, reason) when `tuneFor` matches, or the `why` sentence when it does not; **Tune for this PC**, which opens a confirmation listing `changesFor(...)` and applies only on confirm (launch keys through `ctx.saveLaunch`, settings keys through `ctx.saveSettings`), then stores `undoFrom(changes)` under the storage key `nightshift.tuning.undo` inside `try/catch`; **Undo tuning**, shown only when that key holds data, which writes the stored values back and clears the key. If storage throws, apply after a second notice that Undo will not be available. With no differences, the button reads "Already tuned" and is disabled.
- [ ] **Step 4:** Hook the tab into `main.ts` and make it the tab shown at start once setup is complete (`ready`); before setup is complete the existing start tab stays.
- [ ] **Step 5:** Style with existing theme variables from `theme.css`; no new colours or fonts.
- [ ] **Step 6:** Run `npm test`, `npx tsc --noEmit`, `npx vite build`. Expected: all succeed.
- [ ] **Step 7:** Commit: `git commit -m "NightShift: My PC tab with tune and undo"`.

### Task 5: Checks before Play

**Files:**
- Create: `launcher/src/nightshift/prelaunch.ts`
- Modify: `launcher/src/main.ts` (one call at the start of the Play action; find it with `grep -n "launch_game\|data-action=\"play\"" launcher/src/main.ts`), `launcher/src/nightshift/tune.js` + test

**Interfaces:**
- Consumes: `pc_checks` and `pc_fix` commands (shapes `SetupCheck` in `types.ts`), `displayChecks` (Task 3).
- Produces: `needsAttention(checks) -> checks[]` in `tune.js` (pure: those with status `bad`, plus NightShift checks with status `warn`), and `confirmLaunch(host, checks, fix): Promise<'play' | 'cancel'>` in `prelaunch.ts`.

- [ ] **Step 1:** Test `needsAttention`: `bad` stock checks are kept, `warn`/`ok`/`info` stock checks are not, NightShift (`id` starting `ns-`) `warn` checks are kept, an empty list returns an empty list. Run: FAIL.
- [ ] **Step 2:** Implement `needsAttention`. Run: PASS.
- [ ] **Step 3:** Implement `confirmLaunch`: with nothing needing attention it resolves `'play'` at once with no dialog; otherwise it lists each check with its detail, a **Fix** button where the stock check offers one (calling `fix(id)` and re-listing), **Play anyway** and **Cancel**. A failure while gathering checks resolves `'play'`: a broken check never blocks the game.
- [ ] **Step 4:** Call it at the start of the Play action in `main.ts`; `'cancel'` returns without launching.
- [ ] **Step 5:** Run `npm test`, `npx tsc --noEmit`, `npx vite build`. Expected: all succeed.
- [ ] **Step 6:** Commit: `git commit -m "NightShift: checks before Play"`.

### Task 6: First release

**Files:**
- Modify: `docs/nightshift/CHANGES.md`, `CHANGELOG.md` (a `NightShift 1.0.0` entry at the top)

- [ ] **Step 1:** Bring `docs/nightshift/CHANGES.md` up to date with every file touched in Tasks 1–5 (`git diff --stat v0.8.2..HEAD`).
- [ ] **Step 2:** Run the full local proof once more: `cd launcher && npm test && npx tsc --noEmit && npx vite build`.
- [ ] **Step 3:** Push the branch, merge it into `main` (with the owner's go-ahead), and have the owner enable Actions on the fork if GitHub asks.
- [ ] **Step 4:** Start the workflow "Release Windows x64" with version `1.0.0` and `lto: thin` for the first try. Expected: a green run and a release `v1.0.0` holding `tequila-win64.zip`. On a red run, read the failing step's log, fix, and re-run; the Windows-only code from Task 3 is the likeliest cause.
- [ ] **Step 5:** Once green with `thin`, publish with `lto: fat` as `1.0.1` if the owner wants the fully optimised build as his daily one.
- [ ] **Step 6:** Hand the owner the first-run checklist: extract into a new folder, open `tequila-launcher.exe`, confirm the window says NightShift, the My PC tab lists his parts and both monitors, Tune shows a change list, Undo restores it, and the update button reports "up to date".
