// NightShift (GPL-3.0-or-later). Pure logic for the My PC tab; no DOM, no Tauri, so node --test can run it.

/** The Tequila release this NightShift is built on. Change it when an official release is merged in. */
export const BASED_ON = 'Tequila v0.8.2'

const GIB = 2 ** 30

/** Resolutions the profile may set; each is a choice of the launcher's own resolution list. */
const RESOLUTIONS = new Set(['1920x1080', '2560x1440', '3840x2160'])

/** A readable name for every key the profile can set. */
export const LABELS = {
  resolution: 'Resolution',
  frameCap: 'Total FPS cap',
  subrenderWorkers: 'CPU workers',
  rt: 'Ray tracing',
  keptMipsMb: 'Texture (mip) cache',
  upscaler: 'Upscaler',
  upscaler_mode: 'Upscaling quality',
  frame_generation: 'Frame generation',
  frame_generator: 'Frame generator',
  texture_streaming_quality: 'Texture streaming',
  beer_rr: 'Max Ray Tracing',
}

/**
 * The starting profile for the PC NightShift is built for: an NVIDIA card with 11 to 14 GB, 16 or more threads,
 * no P+E cores. Anything else is not tuned, and keeps Tequila's own suggestions.
 */
export function tuneFor(hardware, mainDisplay) {
  const no = why => ({ matched: false, why })
  if (!hardware) return no('The hardware could not be read.')
  const gb = (hardware.vramBytes ?? 0) / GIB
  if (!hardware.gpu || !(gb > 0)) return no('The graphics card could not be read.')
  if (!/nvidia/i.test(hardware.gpu)) return no('This profile is for an NVIDIA card; this PC keeps Tequila\'s own suggestions.')
  if (gb < 11 || gb >= 14) return no('This profile is for a 12 GB card; this PC keeps Tequila\'s own suggestions.')
  if (!(hardware.logicalCores >= 16)) return no('This profile is for a processor with 16 threads or more.')
  if (hardware.cpu?.hybrid === true) return no('This profile is not for processors with P and E cores.')

  // (The console profile stays Tequila's to choose: it already picks Series X for this card, and switching it
  // resets the graphics settings to that console's preset, which a tuning must not do unasked.)
  const launch = {}
  const reasons = {}
  const size = mainDisplay ? `${mainDisplay.width}x${mainDisplay.height}` : null
  if (size && RESOLUTIONS.has(size)) {
    launch.resolution = size
    reasons.resolution = 'The main screen\'s own resolution.'
  }
  if (mainDisplay) {
    launch.frameCap = 'auto'
    reasons.frameCap = 'Sits just below the screen\'s refresh rate, which keeps variable refresh engaged.'
  }
  launch.subrenderWorkers = 0
  reasons.subrenderWorkers = `Auto picks the larger worker count for ${hardware.logicalCores} threads.`
  // (The CPU profile stays the owner's: its Auto picks the experimental X3D profile, which also turns Async Compute off.)
  launch.rt = 'hardware'
  reasons.rt = 'An RTX card traces rays in hardware.'
  launch.keptMipsMb = null
  reasons.keptMipsMb = 'Tequila\'s guidance for 8 to 12 GB cards.'

  const settings = {
    upscaler: 'dlss',
    upscaler_mode: 'quality',
    frame_generation: '2x',
    frame_generator: 'dlss',
    texture_streaming_quality: 'medium',
    beer_rr: 'off',
  }
  Object.assign(reasons, {
    upscaler: 'DLSS is the upscaler made for this card.',
    upscaler_mode: 'Keeps the picture sharp while saving graphics memory.',
    frame_generation: 'Doubles the frames shown; 3× and 4× add more input lag.',
    frame_generator: 'DLSS frame generation is the one made for this card.',
    texture_streaming_quality: 'Tequila\'s guidance for cards under 14 GB.',
    beer_rr: 'Max Ray Tracing wants more graphics memory headroom than 12 GB leaves.',
  })
  // (Values the owner may have chosen instead; they count as tuned.)
  const accept = { frame_generation: ['3x', '4x'] }
  return { matched: true, launch, settings, reasons, accept }
}

/** What applying `target` would change, in the profile's order; settings that already match are left out. */
export function changesFor(target, currentLaunch, currentSettings) {
  const changes = []
  for (const [store, wanted, current] of [
    ['launch', target.launch, currentLaunch ?? {}],
    ['settings', target.settings, currentSettings ?? {}],
  ]) {
    for (const [key, to] of Object.entries(wanted)) {
      const from = current[key] ?? null
      if (from !== to && !target.accept?.[key]?.includes(from)) changes.push({ store, key, from, to, reason: target.reasons[key] })
    }
  }
  return changes
}

/** The values from before a tuning, by store: what Undo writes back. */
export function undoFrom(changes) {
  const undo = { launch: {}, settings: {} }
  for (const change of changes) undo[change.store][change.key] = change.from
  return undo
}

const NONE = 'not detected'

/** Whole gigabytes as the box says them: a 12 GB card reports a little under 12 GiB. */
const gigabytes = bytes => (bytes > 0 ? `${Math.round(bytes / GIB)} GB` : NONE)

/** The rows of the My PC list: one per part, then one per screen with the main one first. */
export function describeHardware(hardware, displays) {
  const rows = [
    { label: 'Graphics card', value: hardware?.gpu || NONE },
    { label: 'Graphics memory', value: gigabytes(hardware?.vramBytes ?? 0) },
    { label: 'Processor', value: hardware?.cpu?.name?.trim() || NONE },
    { label: 'Threads', value: hardware?.logicalCores > 0 ? String(hardware.logicalCores) : NONE },
    { label: 'RAM', value: gigabytes(hardware?.ramBytes ?? 0) },
  ]
  const screens = Array.isArray(displays) ? displays.filter(Boolean) : []
  if (!screens.length) return [...rows, { label: 'Screens', value: NONE }]
  const ordered = [...screens.filter(d => d.primary), ...screens.filter(d => !d.primary)]
  ordered.forEach((d, index) => {
    const parts = [d.name || 'Display', `${d.width}×${d.height}`]
    if (d.refreshHz > 0) parts.push(`${d.refreshHz} Hz`)
    rows.push({ label: d.primary ? 'Main screen' : `Screen ${index + 1}`, value: parts.join(' · ') })
  })
  return rows
}

const WORDS = { 'series-x': 'Series X', 'series-s': 'Series S', dlss: 'DLSS', fsr: 'FSR', xess: 'XeSS', default: 'Auto', auto: 'Auto' }

/** A setting's value as the owner reads it. */
export function showValue(key, value) {
  if (key === 'keptMipsMb') return value === null || value === undefined ? 'Auto' : `${value} MB`
  if (value === null || value === undefined || value === '') return 'Default'
  if (value === true) return 'On'
  if (value === false) return 'Off'
  if (key === 'subrenderWorkers' && value === 0) return 'Auto'
  const text = String(value)
  if (WORDS[text]) return WORDS[text]
  if (/^\d+x\d+$/.test(text)) return text.replace('x', '×')
  if (/^\d+x$/.test(text)) return text.replace('x', '×')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * The checks worth a word before Play: Tequila's own that need a fix, and NightShift's (`ns-`) that warn.
 * `acknowledged`: ids the owner chose to play with and not be asked about again.
 */
export function needsAttention(checks, acknowledged = []) {
  if (!Array.isArray(checks)) return []
  const known = new Set(acknowledged)
  return checks.filter(check =>
    check && !known.has(check.id) &&
    (check.status === 'bad' || (check.status === 'warn' && String(check.id).startsWith('ns-'))))
}

/** The Tune button: what it says, whether it can be pressed, and why not. */
export function tuneButton({ changes, busy, canSave }) {
  if (!canSave) return { label: 'Tune for this PC', disabled: true, note: 'Set the Data Directory in Settings → Game & Paths first: the tuning is saved there.' }
  if (!changes) return { label: 'Already tuned', disabled: true, note: '' }
  if (busy) return { label: 'Tune for this PC', disabled: true, note: 'Not while the game or a shader job runs.' }
  return { label: 'Tune for this PC', disabled: false, note: '' }
}
