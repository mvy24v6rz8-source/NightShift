import { invoke } from '@tauri-apps/api/core'
import type { MyPcContext } from './mypc'
import type { TuneValue } from './tune.js'
import { profile, levels, names, issues, split } from './profiles.js'

import { hardware, makeCard, matches, presets, ranking, suggest, validate, type Card } from './lab.js'
import { comparison, attachComparison } from './compare'
import { padPanel, padBind } from './pad'

type Patch = Record<string, TuneValue>
type Provider = () => MyPcContext
type Scan = {
  health: Health | null
  hdr: { peak: number | null; bits: number; active: boolean } | null
  controller: { usb: boolean; bt: boolean; audio: boolean } | null
  cache: {
    missing: number
    changed: number
    total: number
    checkpoint: boolean
    buckets: number
    sizes: (number | null)[]
    native: boolean
  } | null
  history: Run[]
  tool: boolean
  configBackup: boolean
  iniBackup: boolean
  runtimes: { id: string; title: string; status: string; missing: string[]; mismatched: string[] }[]
}
interface Series {
  at: number
  fps: number | null
  times: number[]
  fg?: number
  n: number
}
interface Run extends Series {
  end: string
  engine: string
  code: number | null
  problem: string | null
  hitches: number
  freezes: number
  cap: number
  dlss: boolean
  rr: boolean
  output: string
  hdr: boolean | null
  padReady: boolean
  padAudio: boolean
  padConflict: boolean
  memory: { used: number; budget: number; peak: number; pressure: boolean } | null
  worst: { ms: number; label: string; cost: number; pso: number | null } | null
}
interface Capture extends Series {
  trial?: { gpu: string; output: string; scaler: string; texture: string; cap: string; reflex: string }
  card?: Card | null
  one: number | null
  tenth: number | null
  seconds: number
  ms: number
  stutters: number
  engineFps: number | null
}
type Review = { id: string; before: Patch; next: Patch; undo: boolean }
const pages = [
  'Overview',
  'Session lab',
  'Performance',
  'Mod health',
  'Graphics',
  'DualSense',
  'Stability',
  'Benchmarks',
]
let page = pages[0],
  report: Scan | undefined,
  loading = false,
  error = '',
  feedback = '',
  reviewing: Review | undefined
let recording = false,
  saving = false,
  index = 0,
  runIndex = 0,
  lastRead = 0
const key = 'nightshift.captures.v1'
const read = <T>(name: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(name) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
let captures = read<Capture[]>(key, [])
if (!Array.isArray(captures)) captures = []
const e = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
const f = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '—')
const when = (t: number) => (t ? new Date(t * 1000).toLocaleString() : 'Unknown time')
const button = (action: string, label: string, primary = false, disabled = false) =>
  `<button type="button" class="btn sm ${primary ? 'primary' : ''}" data-lab="${e(action)}" ${disabled ? 'disabled' : ''}><span>${e(label)}</span></button>`
const actions = (...items: string[]) => `<div class="ns-actions ns-left">${items.join('')}</div>`
const note = (s: string) => `<p class="ns-note">${e(s)}</p>`
const alert = (s: string) => `<p class="ns-advice">${e(s)}</p>`
const card = (title: string, body: string) =>
  `<section class="card ns-panel"><h3 class="card-title">${e(title)}</h3>${body}</section>`
const metrics = (rows: unknown[][]) =>
  `<div class="ns-kpis">${rows.map(([label, value]) => `<div><span>${e(label)}</span><strong>${e(value)}</strong></div>`).join('')}</div>`
const row = (title: string, detail: unknown) =>
  `<div class="ns-part"><span class="ns-part-label">${e(title)}</span><span class="ns-part-value">${e(detail)}</span></div>`
const value = (v: TuneValue) => (v == null ? 'Default' : v === true ? 'On' : v === false ? 'Off' : String(v))
const launch = (c: MyPcContext) => c.launch as Patch
const stored = (id: string) => 'nightshift.before.' + profile(id).group
const undoButton = (id: string) =>
  read<Patch | null>(stored(id), null) ? button('undo:' + id, 'Preview undo') : ''
const live = { fps: '', ram: '', fg: '', hitch: '' }
export function openDualSense() {
  page = 'DualSense'
  reviewing = undefined
  lastRead = 0
  feedback = ''
}
let startupAt: number | undefined
const timingKey = 'nightshift.startup.v1'
let timings = read<number[]>(timingKey, [])
timings = Array.isArray(timings) ? timings.filter((t) => Number.isFinite(t) && t > 0).slice(0, 8) : []
export function resetSession(play = false) {
  startupAt = play ? performance.now() : undefined
  live.fps = live.ram = live.fg = live.hitch = ''
  lastRead = 0
}
export function monitor(text: string) {
  if (!text.includes('larp_gpu::')) return
  const fps = text.match(/larp_gpu::host: ([\d.]+) fps,/)
  const mem = text.match(/card memory summary .*?\bcard_mb=(\d+).*?\bbudget_mb=(\d+)/)
  const fg = text.match(/frame generation: running .*?presented_each=(\d+)/)
  const hitch = text.match(/hitch: .*?dt_ms=([\d.]+)/)
  if (fps && startupAt !== undefined && Number(fps[1]) > 0) {
    timings = [(performance.now() - startupAt) / 1000, ...timings].slice(0, 8)
    startupAt = undefined
    try {
      localStorage.setItem(timingKey, JSON.stringify(timings))
    } catch {
      /* in-memory only */
    }
  }
  if (fps) live.fps = fps[1] + ' base FPS'
  if (mem)
    live.ram = mem[1] + ' / ' + mem[2] + ' MB VRAM' + (+mem[1] >= 0.95 * +mem[2] ? ' • high pressure' : '')
  if (fg) live.fg = fg[1] + '× presentation'
  if (hitch) live.hitch = 'Last hitch ' + hitch[1] + ' ms'
  if (fps || mem || fg || hitch) {
    const el = document.getElementById('ns-live')
    if (el) el.textContent = liveText()
  }
}
const liveText = () => Object.values(live).filter(Boolean).join('   ·   ') || 'Waiting for game telemetry…'
function graph(data: number[], caption: string) {
  if (!data?.length) return note('No frame intervals were reported.')
  const high = Math.max(17, ...data)
  const path = data
    .map(
      (x, i) =>
        (i ? 'L' : 'M') +
        ((i * 640) / Math.max(data.length - 1, 1)).toFixed(1) +
        ' ' +
        (98 - (x / high) * 94).toFixed(1),
    )
    .join(' ')
  return `<figure class="ns-plot"><figcaption>${e(caption)} · peak ${f(high === 17 ? Math.max(...data) : high)} ms</figcaption>
    <svg viewBox="0 0 640 100" role="img" aria-label="Frame times from oldest to newest" preserveAspectRatio="none">
      <path d="M0 25H640 M0 50H640 M0 75H640" stroke="currentColor" opacity=".14"/>
      <path d="${path} L640 100 H0Z" fill="var(--accent)" opacity=".09"/>
      <path d="${path}" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/>
    </svg></figure>`
}
function runs(history: Run[]) {
  if (!history.length)
    return note('Start a game to record a session. Recent Play sessions come from the launcher log.')
  const s = history[runIndex] ?? history[0]
  return (
    actions(...history.map((x, i) => button('run:' + i, when(x.at), s === x))) +
    metrics([
      ['Mean base FPS', f(s.fps)],
      ['Frame generation', s.fg ? s.fg + '×' : '—'],
      ['Hitches', s.hitches],
      ['Worst interval', s.worst ? f(s.worst.ms) + ' ms' : '—'],
    ]) +
    graph(s.times, 'Slowest sampled frame average per interval') +
    note(
      `${s.n} engine samples including menus and loading. These are periodic averages, not individual frame times. ${s.cap ? 'Reported output cap ' + s.cap + ' FPS.' : ''}`,
    ) +
    (s.worst
      ? alert(
          `Largest hitch · ${s.worst.label} · ${f(s.worst.cost)} ms in the longest measured stage · ${f(s.worst.pso)} ms pipeline wait. Timings can overlap and do not prove a cause.`,
        )
      : '') +
    (s.memory
      ? row('VRAM · last / budget / peak', `${s.memory.used} / ${s.memory.budget} / ${s.memory.peak} MB`) +
        (s.memory.pressure
          ? alert(
              'VRAM use reached 95% of budget or a budget limit. Close other GPU workloads and repeat the same route.',
            )
          : '')
      : note('No VRAM samples in this session.'))
  )
}
function captureView(c: MyPcContext) {
  const picked = captures[index] ?? captures[0]
  const head =
    note(
      'Return to the game within 10 seconds and drive the same route for 60 seconds. The first capture downloads Intel PresentMon 2.6.1 from GitHub and checks its SHA-256. Only local summaries are kept. If Windows denies tracing, the prompt option requests permission for Intel PresentMon only. No game injection.',
    ) +
    actions(
      button(
        'record',
        recording ? 'Capturing · return to game' : c.playing ? 'Record 60 seconds' : 'Start Play to record',
        true,
        !c.playing || recording,
      ),
      button('prompt', 'Capture with Windows prompt', false, !c.playing || recording),
      captures.length ? button('forget', 'Clear capture history', false, recording) : '',
    )
  if (!picked)
    return head + note('Use a capture for displayed FPS, 1% and 0.1% lows. No synthetic samples are used.')
  const [render, generated, method] = split(picked)
  const modes = [2, 3, 4]
    .map((mode) => {
      const samples = captures.filter((x) => x.fg === mode && x.seconds >= 50 && x.fps != null)
      const median = (values: number[]) => {
        if (!values.length) return '—'
        values.sort((a, b) => a - b)
        return f((values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2)
      }
      return row(
        mode + '× · ' + samples.length + ' runs',
        samples.length
          ? median(samples.map((x) => x.fps!)) +
              ' displayed FPS · ' +
              median(samples.flatMap((x) => (x.one == null ? [] : [x.one]))) +
              ' FPS 1% low'
          : 'No full run',
      )
    })
    .join('')
  return (
    head +
    metrics([
      ['Displayed FPS', f(picked.fps)],
      ['Rendered FPS', f(render)],
      ['Generated FPS', f(generated)],
      ['Stutters', picked.stutters],
    ]) +
    note(
      method +
        ' · ' +
        f(picked.seconds) +
        ' seconds · ' +
        picked.n +
        ' displayed frames. Stutters exceed both 33.33 ms and 2.5× the median.',
    ) +
    graph(picked.times, 'Longest displayed frame per interval') +
    `<table class="ns-table"><thead><tr><th>Capture</th><th>Mode</th><th>FPS</th><th>1% low</th><th>0.1% low</th><th>Peak ms</th></tr></thead><tbody>${captures.map((x, i) => `<tr><td>${button('capture:' + i, when(x.at), x === picked)}</td><td>${x.fg ? e(x.fg) + '×' : '—'}</td><td>${f(x.fps)}</td><td>${f(x.one)}</td><td>${f(x.tenth)}</td><td>${f(x.ms)}</td></tr>`).join('')}</tbody></table>` +
    note(
      'Comparison · medians for runs of 50 seconds or longer. Use the same route and settings for each mode.',
    ) +
    modes +
    note(
      'Mode is the configured multiplier at capture. Lows use the mean of the slowest 1% and 0.1% of displayed intervals, converted to FPS. At least 100 or 1,000 frames are required respectively.',
    )
  )
}
function graphics(c: MyPcContext, r: Scan) {
  const s = r.history[0],
    h = r.hdr
  const choices = levels(h?.peak ?? undefined)
  const hdr =
    metrics([
      ['Windows HDR', !h ? 'Unknown' : h.active ? 'Active' : 'SDR'],
      ['Output depth', h ? h.bits + ' bit' : '—'],
      ['Display peak', h?.peak ? h.peak + ' nits' : '—'],
      ['Saved HDR peak', c.settings.hdr_peak_brightness ?? 'Default'],
    ]) +
    (choices.length
      ? note(
          'Compare the Windows-reported peak with bright skies and headlights. The nearest available value is ' +
            choices[0] +
            ' nits. Calibration is approximate. These profiles change only HDR peak brightness.',
        ) +
        actions(
          ...choices.map((n, i) => button('preview:' + n, n + ' nits', !i, c.settings.hdr !== 'on')),
          undoButton('400'),
        ) +
        (c.settings.hdr !== 'on' ? note('Select HDR10 in graphics settings to use these profiles.') : '')
      : note('An active HDR10 output with a reported peak is required for calibration.'))
  const fg =
    note(
      'Compare the same scene at 2×, 3× and 4× with Performance captures. Only the multiplier changes. These controls require the DLSS generator on an RTX 50 series GPU.',
    ) +
    actions(
      ...['2x', '3x', '4x'].map((id, i) =>
        button(
          'preview:' + id,
          ['2× · Response', '3× · Balanced', '4× · Motion'][i],
          c.settings.frame_generation === id,
          c.settings.frame_generator !== 'dlss' || !/RTX\s*50/i.test(c.hardware?.gpu ?? ''),
        ),
      ),
      undoButton('2x'),
    ) +
    row(
      'Configured upscaler',
      [c.settings.upscaler, c.settings.upscaler_mode].filter(Boolean).join(' ') || 'Default',
    ) +
    row(
      'Last session · DLSS',
      s?.dlss ? 'Feature created or evaluated · ' + (s.output ?? '') : 'Unconfirmed',
    ) +
    row('Ray Reconstruction', s?.rr ? 'Observed in session' : 'Unconfirmed') +
    row('HDR at runtime', s?.hdr == null ? 'Unknown' : s.hdr ? 'Active' : 'Off')
  const gpu = c.hardware?.gpu ?? ''
  const match = captures.filter(
    (x) => validate(x.card) && matches([x.card!], machineFor(c)).length > 0 && x.seconds >= 50 && x.one,
  )
  const cap = [240, 180, 165, 144, 120, 90, 60].find(
    (x) => match.length >= 2 && match.slice(0, 2).every((run) => Number(run.one) >= x),
  )
  const pacing = card(
    'Frame pacing',
    row('Current cap', launch(c).frameCap ?? 'Default') +
      note(
        cap
          ? 'Both latest matching captures sustained at least ' +
              cap +
              ' displayed FPS at the 1% low. Test this cap only if the display supports it.'
          : 'Record two 50-second or longer preset runs with matching output, GPU, upscaler and frame generation for a suggestion above 60 FPS.',
      ) +
      actions(
        ...['auto', '60', '90', '120', '144', '165', '180', '240'].map((v) =>
          button('preview:pace-' + v, v === 'auto' ? 'Auto' : v + ' FPS', v === String(cap)),
        ),
        undoButton('pace-auto'),
      ),
  )
  const trials = card(
    'Upscaler comparison',
    note(
      'Test one upscaler at Quality with frame generation and ray reconstruction off. Install the corresponding runtime first and compare the same route after restarting. Preview undo restores the original four choices.',
    ) +
      actions(
        button('preview:test-dlss', 'DLSS', false, !/RTX/i.test(gpu)),
        button('preview:test-fsr', 'FSR'),
        button('preview:test-xess', 'XeSS'),
        undoButton('test-fsr'),
      ) +
      actions(button('page:Performance', 'Record a run'), button('page:Benchmarks', 'Compare results')),
  )
  const latency = /NVIDIA|RTX|GTX/i.test(gpu)
    ? card(
        'NVIDIA Reflex',
        note(
          'Compare input response with Boost. It can increase power consumption. Reflex stays on for DLSS frame generation.',
        ) +
          actions(
            button('preview:reflex-on', 'On'),
            button('preview:reflex-boost', 'Boost'),
            button('preview:reflex-off', 'Off', false, c.settings.frame_generation !== 'off'),
            undoButton('reflex-on'),
          ),
      )
    : ''
  return trials + pacing + latency + card('HDR calibration', hdr) + card('Frame generation profiles', fg)
}
function dual(c: MyPcContext, r: Scan) {
  const d = r.controller,
    s = r.history[0],
    l = launch(c)
  const connected = d?.usb
    ? 'USB'
    : d?.bt
      ? 'Bluetooth'
      : d?.audio
        ? 'Audio endpoint only'
        : d
          ? 'No controller detected'
          : 'Unknown'
  return card(
    'DualSense · PS5 feel',
    metrics([
      ['Connection', connected],
      ['Speaker', l.dsSpeaker],
      ['Triggers', l.dsTriggers ? l.dsTriggerStrength : 'Off'],
      ['Haptics', l.dsHaptics ? 'On' : 'Off'],
    ]) +
      note(
        'Select a preset to preview strong adaptive triggers, PS5 vibration and vehicle effects, dynamic police lights and default gain. Your keyboard and mouse stay available. Reconnect the pad before Play, then refresh here.',
      ) +
      actions(
        button('preview:police', 'PS5 feel · Police radio', true),
        button('preview:all', 'PS5 feel · All pad audio'),
        button('preview:off', 'PS5 feel · Silent speaker'),
        undoButton('police'),
      ) +
      note(
        'These resistance presets adjust triggers and vibration with dynamic game lighting. Your speaker route and audio volume stay as configured.',
      ) +
      actions(
        button('preview:gentle', 'Gentle'),
        button('preview:standard', 'Medium'),
        button('preview:firm', 'Firm'),
        undoButton('gentle'),
      ) +
      note(
        'Police radio routes game dispatch audio when available. All pad audio also includes calls and menu cues. Unplug headphones from the controller. Use Controls for individual gain, light bar and resistance adjustments.',
      ) +
      (d?.usb && !d.audio
        ? alert(
            'Windows did not report an active DualSense audio output. Enable its USB playback device and keep your usual speakers as the default.',
          )
        : '') +
      (d?.bt
        ? note(
            'Bluetooth uses the controller’s wireless audio path. Try a USB data cable if audio drops out.',
          )
        : '') +
      (s?.padConflict
        ? alert('The last game reported a DualSense mod taking over the built-in effects.')
        : '') +
      row('Last session · mixer', s?.padReady ? 'Haptic output started' : 'No confirmation') +
      row('Last session · speaker', s?.padAudio ? 'Game sent pad audio' : 'No audio frame confirmed'),
  )
}
function stability(r: Scan, c: MyPcContext) {
  const a = r.cache
  const checks = a
    ? row(
        'Bundled shader hashes',
        `${a.total - a.changed - a.missing} / ${a.total} match · ${a.changed} different · ${a.missing} missing`,
      ) +
      row('Classic shader cache', a.buckets + ' / 256 folders with sampled data') +
      row(
        'Shader / pipeline indexes',
        a.sizes.map((n) => (n ? f(n / 1048576) + ' MiB' : 'Missing or empty')).join(' / '),
      ) +
      row('Native render pack', a.native ? 'Present' : 'Not detected') +
      note(
        'Cache checks inspect file presence and size. A first run or a different engine may have no entries. Nothing is deleted, repaired or rebuilt.',
      )
    : alert('Select the game executable to inspect the cache.')
  const advice: Record<string, string> = {
    'device-lost': 'GPU device lost. Check the driver and GPU memory pressure.',
    hang: 'Hang watchdog triggered. Inspect the longest measured wait and last mod change.',
    crash: 'Unexpected exit. Review the crash report and compare a run without optional mods.',
    refused: 'Startup failed. Check the missing files and runtime versions below.',
    running: 'Still running or no final status recorded.',
    closed: 'Closed normally.',
  }
  const history = r.history
    .map(
      (s) =>
        row(when(s.at), advice[s.end] ?? s.end) +
        (s.problem ? alert(s.problem + (s.code != null ? ' · 0x' + s.code.toString(16) : '')) : '') +
        (s.freezes
          ? alert(s.freezes + ' logged stalls of at least one second. Loading can also cause these.')
          : ''),
    )
    .join('')
  return (
    card('Session health', history || note('No recent game logs.')) +
    card(
      'Cache integrity',
      checks +
        (a
          ? actions(
              button(
                'checkpoint',
                a.checkpoint ? 'Restore missing indexes' : 'Back up Classic indexes',
                false,
                c.busy || saving || recording || (!a.checkpoint && !a.sizes.every(Boolean)),
              ),
            ) +
            note(
              'One local checkpoint in the cache folder. Only the two indexes are included. Restoring checks the engine build and file hashes, skips identical files and stops on a conflict. Shader blobs and Native packs are excluded.',
            )
          : ''),
    ) +
    card(
      'NVIDIA runtime check',
      r.runtimes
        .filter((x) => ['dlss', 'dlss-rr', 'dlss-latewarp', 'streamline'].includes(x.id))
        .map(
          (x) =>
            row(x.title, x.status) +
            (x.missing.length || x.mismatched.length ? note([...x.missing, ...x.mismatched].join(', ')) : ''),
        )
        .join('') +
        note(
          'Verified means matching known files. Installed may be a different version. Optional features need their corresponding components.',
        ),
    ) +
    card(
      'Automatic backups',
      row('Launcher configuration', r.configBackup ? 'Previous copy available' : 'No copy yet') +
        row('Game settings', r.iniBackup ? 'Previous copy available' : 'No copy yet') +
        note(
          'Before a changed launcher save, NightShift keeps one previous copy beside each file as launcher-config.nightshift.previous or settings.nightshift.previous. Use Preview undo on a profile to restore its saved values.',
        ),
    )
  )
}
type Health = {
  at: number | null
  partial: boolean
  groups: [string, [number, number, number]][]
  loaded: number
  failed: number
  errors: number
  overlay: number
  bridge: boolean
  dll: (string | null)[]
  inventory?: { at: number; count: number; active: number; missing: number | null; safe: boolean | null }
}
const shareKey = 'nightshift.cards.v1'
let online: Card[] | undefined
let fetching = false
let shared = read<Card[]>(shareKey, [])
shared = Array.isArray(shared) ? shared.filter((x) => validate(x)).slice(0, 200) : []
const machineFor = (c: MyPcContext) => hardware(c.hardware?.gpu, launch(c).resolution, c.settings)
const ownCards = () => captures.flatMap((s) => (s?.card && validate(s.card) ? [s.card] : []))
function lab(c: MyPcContext, r: Scan) {
  const machine = machineFor(c)
  const local = matches(ownCards(), machine)
  const [id, reason] = suggest(c.hardware?.vramBytes ?? 0, r.history, local)
  const [name] = presets[id]
  const s = r.history[0]
  const a = r.cache
  const adverse = r.history.filter((x) => ['crash', 'hang', 'device-lost', 'refused'].includes(x.end))
  const warnings = [
    s?.problem,
    s?.memory?.pressure ? 'Memory pressure was recorded. Compare one lower streaming setting.' : '',
    a && (a.changed || a.missing)
      ? 'Shader files differ from the release. Review your replacements before repairing anything.'
      : '',
    r.health?.failed ? 'VISE reported a plugin load failure. Check Mod health.' : '',
    r.controller?.bt && launch(c).dsSpeaker === 'police'
      ? 'Use USB for police radio and check the controller speaker endpoint.'
      : '',
  ]
  return (
    card(
      'Last session' + (s ? ' · ' + when(s.at) : ''),
      metrics([
        ['Exit', s?.end ?? 'No history'],
        ['Engine FPS', f(s?.fps)],
        ['Engine hitches', s?.hitches ?? '—'],
        ['Shader matches', a ? a.total - a.changed - a.missing + ' / ' + a.total : '—'],
      ]) +
        warnings
          .filter(Boolean)
          .map((x) => alert(String(x)))
          .join('') +
        (adverse.length
          ? note(
              adverse.length +
                ' abnormal exits in the last ' +
                r.history.length +
                ' sessions. Check Stability for the recorded reason. If a mod changed, test Safe mode in Mods before altering graphics.',
            )
          : '') +
        actions(
          button('page:Performance', 'Frame capture'),
          button('page:Mod health', 'Mod health'),
          button('page:Stability', 'Recovery checks'),
        ),
    ) +
    card(
      'Adaptive recommendation · ' + name,
      note(reason) +
        note(
          'Only upscaling quality and texture streaming change. Texture streaming is experimental. The selected upscaler must support the mode. Frame generation, controller options and cache files stay untouched.',
        ) +
        actions(button('preview:' + id, 'Review ' + name, true), undoButton('console')),
    ) +
    card(
      'Choose a starting point',
      '<div class="ns-presets">' +
        Object.entries(presets)
          .map(
            ([key, [label, scale, texture]]) =>
              '<div>' +
              button('preview:' + key, label, key === id) +
              note(scale + ' scaling · ' + texture + ' textures') +
              '</div>',
          )
          .join('') +
        '</div>' +
        note(
          'Console uses quality scaling. Cinematic pairs quality scaling with high texture streaming and may require more VRAM. Close the game before applying a preset.',
        ),
    ) +
    card(
      'Startup history',
      note(
        'Seconds from launch activity to the first positive engine FPS report. This includes shader preparation and log delivery. Reaching gameplay can take longer.',
      ) +
        (timings.length
          ? metrics([
              ['Latest', f(timings[0]) + ' s'],
              ['Fastest', f(Math.min(...timings)) + ' s'],
              ['Samples', timings.length],
            ]) + row('Newest first', timings.map((t) => f(t) + ' s').join(' · '))
          : note('Play a session with engine telemetry to start recording.')),
    ) +
    card(
      'Measured on this PC',
      table(local) +
        actions(
          button('page:Benchmarks', 'Compare benchmarks'),
          button('page:Graphics', 'Compare screenshots'),
        ),
    )
  )
}
function modsView(r: Scan) {
  const h = r.health
  if (!h) return card('Mod health', note('Choose your runtime first.'))
  const total = h.groups.reduce((n, [, [count]]) => n + count, 0)
  const [root, native] = h.dll
  const inventory = h.inventory
  return (
    card(
      'VISE · ' + (h.at ? when(h.at) : 'No local log'),
      (h.at
        ? metrics([
            ['Severe hitches', total],
            ['Loaded entries', h.partial ? '—' : h.loaded],
            ['Failed entries', h.failed],
            ['Error lines', h.errors],
          ]) +
          note(
            'Timestamp is the log modification time. VISE and game logs can cover different sessions. Counts use explicit VISE load summaries and exclude plain plugins.',
          ) +
          (h.partial ? alert('Startup marker missing. Only the available tail of the log is included.') : '')
        : '') +
        (h.overlay
          ? alert(
              h.overlay +
                ' Kerosene menu warnings. Test F4 on foot with other overlays closed. Keep both loader files until you verify compatibility.',
            )
          : '') +
        (h.failed || h.errors
          ? alert(
              'Test Safe mode from Mods. Restore the same preset and enable one dependency group at a time.',
            )
          : ''),
    ) +
    card(
      'Severe hitch leaders',
      h.groups.length
        ? h.groups
            .map(
              ([label, [count, us, cost]]) =>
                '<div class="ns-leader">' +
                row(label, count + ' of ' + total + ' · ' + f(us / 1000) + ' ms worst interval') +
                '<progress max="' +
                total +
                '" value="' +
                count +
                '"></progress>' +
                note(f(cost / 1000) + ' ms cumulative time in this component while leading.') +
                '</div>',
            )
            .join('') +
            note(
              'The leading component used the most time in a warning. This alone cannot identify a faulty mod. Repeat the same route after a single change.',
            ) +
            (h.groups[0][0] === 'vise-vfs'
              ? alert(
                  'File virtualization led this sample. Compare a second drive with optional asset replacements off in a separate mod preset.',
                )
              : '')
        : note(
            h.at
              ? 'No severe hitch entries in the available log.'
              : 'Start a VISE session to collect timings.',
          ),
    ) +
    card(
      'ViceHook file check',
      row('Main · SHA-256', root?.slice(0, 16) ?? 'Unavailable') +
        row('Native · SHA-256', native?.slice(0, 16) ?? 'Unavailable') +
        (root && native && root !== native
          ? alert(
              'Different builds detected. Classic and Native can require different files. No copy was changed.',
            )
          : '') +
        (h.bridge ? note('VISE attached its compatibility bridge in this log.') : '') +
        note('Prefixes shown. Both complete hashes are compared locally.'),
    ) +
    card(
      'Saved mod inventory',
      inventory
        ? metrics([
            ['Enabled', inventory.active + ' / ' + inventory.count],
            ['Missing entries', inventory.missing ?? '—'],
            ['Safe mode', inventory.safe == null ? '—' : inventory.safe ? 'On' : 'Off'],
          ]) +
            note(
              'Snapshot from ' +
                when(inventory.at) +
                '. Export diagnostics again in Mods to refresh the inventory.',
            )
        : note('Export diagnostics in Mods to include the saved package inventory.'),
    )
  )
}
function table(rows: Card[]) {
  const ranks = ranking(rows)
  return ranks.length
    ? ranks
        .map((x) =>
          row(
            x.name + ' · ' + x.n + ' runs',
            f(x.low) + ' low · ' + f(x.fps) + ' FPS · ' + f(x.stalls) + ' stalls/min',
          ),
        )
        .join('') +
        note('Medians ranked by 1% low. Match the route, weather and mod set before drawing conclusions.')
    : note(
        'No matches. Use an explicit output resolution and a recognized GPU, then record a preset in Performance.',
      )
}
function comparisonRuns(c: MyPcContext) {
  const machine = machineFor(c)
  const records = captures.filter(
    (x) => x.trial && x.trial.gpu === machine.gpu && x.trial.output === machine.output && x.seconds >= 50,
  )
  if (!records.length)
    return note(
      'Apply a Graphics comparison profile, restart the game, then record each upscaler for 60 seconds.',
    )
  return (
    records
      .map((x) =>
        row(
          x.trial!.scaler.toUpperCase() + ' · ' + when(x.at),
          f(x.fps) +
            ' FPS · ' +
            f(x.one) +
            ' low · ' +
            x.stutters +
            ' stalls · ' +
            x.trial!.texture +
            ' textures · cap ' +
            x.trial!.cap +
            ' · Reflex ' +
            x.trial!.reflex,
        ),
      )
      .join('') +
    note(
      'Configured quality mode with frame generation and ray reconstruction off. Verify the active upscaler in the game. Keep resolution, route, cap and texture settings fixed across runs.',
    )
  )
}
function bench(c: MyPcContext) {
  const m = machineFor(c)
  const current = captures[index]?.card
  const publicRows = matches(online ?? [], m)
  const suggested = ranking(publicRows).find((row) => row.n >= 3)
  const peers = matches(shared, m)
  const best = ranking(peers).find((x) => x.n >= 3)
  return (
    card(
      'Matched benchmarks',
      metrics([
        ['GPU', m.gpu],
        ['Output', m.output],
        ['Upscaler', m.scaler],
        ['Generation', m.frames],
      ]) +
        note(
          'Matches use the configured GPU family, output, upscaler and frame generation. Actual frame types depend on the driver. Defaults can differ between PCs.',
        ) +
        table(matches(ownCards(), m)) +
        actions(button('page:Performance', 'Select or record a run')),
    ) +
    card('Upscaler runs on this PC', comparisonRuns(c)) +
    card(
      'Public benchmarks',
      note(
        'Fetch the reviewed collection from GitHub. GitHub receives a normal web request. No settings, logs or results are sent. Reports are contributed by players and kept separate from personal tuning.',
      ) +
        actions(
          button('fetch-cards', fetching ? 'Fetching…' : 'Fetch results', true, fetching),
          button('contribute', 'Submission guide'),
        ) +
        (online
          ? note(
              publicRows.length +
                ' matching runs out of ' +
                online.length +
                ' published. Matching uses the four fields above.',
            ) + (publicRows.length ? table(publicRows) : '')
          : '') +
        (suggested
          ? actions(button('preview:' + suggested.id, 'Review ' + suggested.name + ' settings'))
          : ''),
    ) +
    card(
      'Share a capture',
      note(
        'Select a run in Performance. Copy the card below to share it yourself. No automatic upload. FPS and 1% lows use displayed frames. Rendered FPS is null unless measured separately.',
      ) +
        (current && validate(current)
          ? '<textarea aria-label="Share benchmark" readonly class="ns-data">' +
            e(JSON.stringify(current)) +
            '</textarea>'
          : note(
              'Record at least 10 seconds using one of the five presets to create a card. Earlier captures remain available.',
            )),
    ) +
    card(
      'Community collection · ' + shared.length + ' saved',
      note(
        'Paste one NightShift 4 card from a friend. Results are unverified and stored on this device. Imported cards never train adaptive recommendations.',
      ) +
        '<textarea maxlength="1024" class="ns-data" aria-label="Import benchmark" id="ns-import" placeholder="Paste benchmark JSON"></textarea>' +
        actions(
          button('import', 'Check and save'),
          button('clear-shared', 'Clear collection', false, !shared.length),
        ) +
        table(peers) +
        (best ? actions(button('preview:' + best.id, 'Review ' + best.name + ' settings')) : ''),
    )
  )
}

function preview(c: MyPcContext, id: string, undo: boolean): Review {
  const p = profile(id)
  const source = p.store === 'launch' ? launch(c) : c.settings
  const snapshot = read<Patch>(stored(id), {})
  const before: Patch = {},
    next: Patch = {}
  for (const k of Object.keys(p.patch)) {
    if (undo && !Object.hasOwn(snapshot, k)) continue
    const v = undo ? snapshot[k] : p.patch[k]
    if ((source[k] ?? null) === v) continue
    before[k] = source[k] ?? null
    next[k] = v
  }
  return { id, before, next, undo }
}
function reviewHtml(c: MyPcContext) {
  if (!reviewing) return ''
  const { before, next, id, undo } = reviewing
  const disabled = c.busy || saving || recording || (profile(id).store === 'settings' && !c.canSave)
  return card(
    undo ? 'Review previous values' : 'Review changes',
    Object.keys(next)
      .map((k) => row(names[k], value(before[k]) + ' → ' + value(next[k])))
      .join('') +
      note(
        c.busy
          ? 'Stop the game before applying changes.'
          : 'Takes effect on your next launch. Other settings stay as they are.',
      ) +
      actions(
        button('cancel', 'Cancel', false, saving),
        button('apply', saving ? 'Saving…' : undo ? 'Restore' : 'Apply', true, disabled),
      ),
  )
}
async function applyProfile(context: Provider) {
  const c = context(),
    rev = reviewing
  if (!rev || c.busy || saving || recording) return
  const { id, before, next, undo } = rev
  const p = profile(id)
  if (p.store === 'settings' && !c.canSave) return
  if (JSON.stringify(rev) !== JSON.stringify(preview(c, id, undo))) {
    reviewing = undefined
    feedback = 'Settings changed during review. Select the profile again.'
    c.rerender()
    return
  }
  saving = true
  c.rerender()
  try {
    if (!undo) localStorage.setItem(stored(id), JSON.stringify({ ...before, ...read<Patch>(stored(id), {}) }))
    if (p.store === 'launch') await c.applyLaunch(next)
    else
      await c.applySettings(
        Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v === null ? 'default' : String(v)])),
      )
    if (undo) localStorage.removeItem(stored(id))
    feedback = undo ? 'Previous values restored.' : 'Profile saved. Start the game to use it.'
    reviewing = undefined
    lastRead = 0
  } catch (ex) {
    feedback = 'Could not complete the change. ' + String(ex)
  } finally {
    saving = false
    context().rerender()
  }
}
function refresh(context: Provider) {
  if (loading) return
  loading = true
  error = ''
  lastRead = Date.now()
  void invoke<Scan>('pc_insights', { config: context().configuration })
    .then((x) => {
      report = x
      runIndex = 0
    })
    .catch((ex) => {
      error = String(ex)
    })
    .finally(() => {
      loading = false
      context().rerender()
    })
}
async function record(context: Provider, prompt: boolean) {
  if (recording || !context().playing) return
  const fg = Number(context().settings.frame_generation?.replace('x', '')) || undefined
  recording = true
  feedback = ''
  context().rerender()
  try {
    const settings = { ...context().settings }
    const machine = machineFor(context())
    const trial =
      machine.frames === 'off' &&
      settings.upscaler_mode === 'quality' &&
      settings.ray_reconstruction === 'off' &&
      ['dlss', 'fsr', 'xess'].includes(machine.scaler)
        ? {
            gpu: machine.gpu,
            output: machine.output,
            scaler: machine.scaler,
            texture: settings.texture_streaming_quality ?? 'default',
            cap: String(launch(context()).frameCap ?? 'auto'),
            reflex: settings.reflex ?? 'default',
          }
        : undefined
    const sample = await invoke<Capture>('capture_frames', { prompt })
    const card = makeCard(machine, settings, sample)
    captures = [{ ...sample, fg, card, trial }, ...captures].slice(0, 12)
    index = 0
    feedback = 'Capture completed.'
    try {
      localStorage.setItem(key, JSON.stringify(captures))
    } catch {
      feedback = 'Capture shown for this launch only. Storage unavailable.'
    }
  } catch (ex) {
    feedback = String(ex)
  } finally {
    recording = false
    lastRead = 0
    context().rerender()
  }
}
export function renderInsights(host: HTMLElement, context: Provider, overview: string) {
  const c = context()
  if (page !== pages[0] && !loading && (!lastRead || Date.now() - lastRead > 120000)) refresh(context)
  const r = report
  const notices = issues(c.settings, c.launch, r?.hdr, c.hardware?.gpu)
  const panel =
    page === 'Overview'
      ? overview
      : !r
        ? ''
        : page === 'Session lab'
          ? lab(c, r)
          : page === 'Mod health'
            ? modsView(r)
            : page === 'Benchmarks'
              ? bench(c)
              : page === 'Performance'
                ? card('Frame capture', captureView(c)) + card('Recent sessions', runs(r.history))
                : page === 'Graphics'
                  ? graphics(c, r) + card('Screenshot comparison', comparison)
                  : page === 'DualSense'
                    ? dual(c, r) + card('Gamepad check', padPanel())
                    : stability(r, c)
  host.innerHTML = `<div class="runtimes-stack ns-mypc">
    <div class="ns-tabs">${pages.map((p) => button('page:' + p, p, p === page)).join('')}${page === 'Overview' ? '' : button('refresh', loading ? 'Reading…' : 'Refresh', false, loading)}</div>
    ${error && page !== 'Overview' ? alert(error) : ''}
    ${c.playing ? '<div id="ns-live" class="ns-advice" role="status">' + e(liveText()) + '</div>' : ''}
    ${feedback ? `<div class="ns-advice" role="status">${e(feedback)}</div>` : ''}
    ${reviewHtml(c)}
    ${page !== 'Overview' && page !== 'Performance' ? notices.map(alert).join('') : ''}
    ${panel || note('Reading your PC and recent sessions…')}
  </div>`
  attachComparison(host)
  padBind(host, () => context().busy)
  host.querySelectorAll<HTMLButtonElement>('button[data-lab]').forEach(
    (b) =>
      (b.onclick = () => {
        if (b.disabled || saving) return
        const [act, arg] = b.dataset.lab!.split(':')
        feedback = ''
        if (act === 'page') {
          page = arg
          reviewing = undefined
          document.getElementById('canvas')?.scrollTo(0, 0)
          if (page !== 'Overview' && (!r || page === 'DualSense')) refresh(context)
        }
        if (act === 'contribute') {
          void invoke('open_link', { name: 'benchmark-guide' }).catch(() => {
            feedback = 'Open the community folder in the NightShift repository.'
            context().rerender()
          })
        }
        if (act === 'fetch-cards' && !fetching) {
          fetching = true
          context().rerender()
          void invoke<unknown[]>('community_cards')
            .then((data) => {
              if (!Array.isArray(data) || data.length > 2000 || data.some((x) => !validate(x))) throw Error()
              online = data as Card[]
            })
            .catch(() => {
              feedback = 'Community results unavailable or invalid. Local captures are still available.'
            })
            .finally(() => {
              fetching = false
              context().rerender()
            })
          return
        }
        if (act === 'import' || act === 'clear-shared') {
          try {
            const next = act === 'import' ? [...shared] : []
            if (act === 'import') {
              const data = host.querySelector<HTMLTextAreaElement>('#ns-import')!.value.trim()
              const card = data.length <= 1024 && validate(JSON.parse(data))
              if (!card) throw Error()
              if (
                next.some((x) => Object.keys(x).every((k) => x[k as keyof Card] === card[k as keyof Card]))
              ) {
                feedback = 'That card is already saved.'
                context().rerender()
                return
              }
              if (next.length >= 200) {
                feedback = 'Local collection is full.'
                context().rerender()
                return
              }
              next.push(card)
            } else if (!window.confirm('Clear the local community collection?')) return
            localStorage.setItem(shareKey, JSON.stringify(next))
            shared = next
            feedback =
              act === 'import'
                ? 'Card saved locally. Only matching configurations are compared.'
                : 'Collection cleared.'
          } catch {
            feedback = 'Unable to save. Check the card format and available storage.'
          }
        }
        if (act === 'checkpoint' && report?.cache && !context().busy && !recording) {
          const restore = report.cache.checkpoint
          if (
            !window.confirm(
              restore
                ? 'Check this backup and restore only missing Classic index files?'
                : 'Back up both Classic cache indexes on this device?',
            )
          )
            return
          saving = true
          context().rerender()
          void invoke<string>('index_checkpoint', { restore })
            .then((msg) => {
              feedback = msg
            })
            .catch((ex) => {
              feedback = String(ex)
            })
            .finally(() => {
              saving = false
              refresh(context)
              context().rerender()
            })
          return
        }
        if (act === 'refresh') refresh(context)
        if (act === 'run') runIndex = Number(arg)
        if (act === 'capture') index = Number(arg)
        if (act === 'record' || act === 'prompt') {
          void record(context, act === 'prompt')
          return
        }
        if (act === 'forget' && window.confirm('Remove all local frame capture summaries?')) {
          localStorage.removeItem(key)
          captures = []
          index = 0
        }
        if (act === 'preview' || act === 'undo') {
          reviewing = preview(context(), arg, act === 'undo')
          document.getElementById('canvas')?.scrollTo(0, 0)
          if (!Object.keys(reviewing.next).length) {
            if (reviewing.undo) localStorage.removeItem(stored(arg))
            feedback = 'These values are already set.'
            reviewing = undefined
          }
        }
        if (act === 'cancel') reviewing = undefined
        if (act === 'apply') {
          void applyProfile(context)
          return
        }
        context().rerender()
      }),
  )
}
