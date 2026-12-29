import { invoke } from '@tauri-apps/api/core'
import type { MyPcContext } from './mypc'
import type { TuneValue } from './tune.js'
import { profile, levels, names, issues, split } from './profiles.js'

type Patch = Record<string, TuneValue>
type Provider = () => MyPcContext
type Scan = {
  hdr: { peak: number | null; bits: number; active: boolean } | null
  controller: { usb: boolean; bt: boolean; audio: boolean } | null
  cache: {
    missing: number
    changed: number
    total: number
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
  one: number | null
  tenth: number | null
  seconds: number
  ms: number
  stutters: number
  engineFps: number | null
}
type Review = { id: string; before: Patch; next: Patch; undo: boolean }
const pages = ['Overview', 'Performance', 'Graphics', 'DualSense', 'Stability']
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
export function resetSession() {
  live.fps = live.ram = live.fg = live.hitch = ''
  lastRead = 0
}
export function monitor(text: string) {
  if (!text.includes('larp_gpu::')) return
  const fps = text.match(/larp_gpu::host: ([\d.]+) fps,/)
  const mem = text.match(/card memory summary .*?\bcard_mb=(\d+).*?\bbudget_mb=(\d+)/)
  const fg = text.match(/frame generation: running .*?presented_each=(\d+)/)
  const hitch = text.match(/hitch: .*?dt_ms=([\d.]+)/)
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
  return card('HDR calibration', hdr) + card('Frame generation profiles', fg)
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
function stability(r: Scan) {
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
    card('Cache integrity', checks) +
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
    const sample = await invoke<Capture>('capture_frames', { prompt })
    captures = [{ ...sample, fg }, ...captures].slice(0, 12)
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
        : page === 'Performance'
          ? card('Frame capture', captureView(c)) + card('Recent sessions', runs(r.history))
          : page === 'Graphics'
            ? graphics(c, r)
            : page === 'DualSense'
              ? dual(c, r)
              : stability(r)
  host.innerHTML = `<div class="runtimes-stack ns-mypc">
    <div class="ns-tabs">${pages.map((p) => button('page:' + p, p, p === page)).join('')}${page === 'Overview' ? '' : button('refresh', loading ? 'Reading…' : 'Refresh', false, loading)}</div>
    ${error && page !== 'Overview' ? alert(error) : ''}
    ${c.playing ? '<div id="ns-live" class="ns-advice" role="status">' + e(liveText()) + '</div>' : ''}
    ${feedback ? `<div class="ns-advice" role="status">${e(feedback)}</div>` : ''}
    ${reviewHtml(c)}
    ${page !== 'Overview' && page !== 'Performance' ? notices.map(alert).join('') : ''}
    ${panel || note('Reading your PC and recent sessions…')}
  </div>`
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
