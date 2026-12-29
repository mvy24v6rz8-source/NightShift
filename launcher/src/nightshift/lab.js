// Portable cards deliberately omit paths, timestamps, raw logs, serials and user text.
export const presets = {
  console: ['Console', 'quality', 'medium'],
  speed: ['Performance', 'performance', 'medium'],
  balanced: ['Balanced', 'balanced', 'medium'],
  cinema: ['Cinematic', 'quality', 'high'],
  light: ['Low memory', 'performance', 'low'],
}
export function hardware(gpu, resolution, settings) {
  const model = String(gpu)
    .toUpperCase()
    .match(/\b(?:(?:RTX|GTX|RX)\s?\d{3,4}(?:\s?(?:TI SUPER|TI|SUPER|XTX|XT|GRE))?|ARC\s?[AB]\d{3})\b/)?.[0]
  return {
    gpu: model?.replaceAll(' ', '') || 'other',
    output: /^\d{3,5}x\d{3,5}$/.test(resolution) ? resolution : 'auto',
    frames: ['off', '2x', '3x', '4x'].includes(settings.frame_generation)
      ? settings.frame_generation
      : 'default',
    scaler: ['fsr', 'fsr2', 'fsr3', 'dlss', 'xess', 'off'].includes(settings.upscaler)
      ? settings.upscaler
      : 'default',
  }
}

export function makeCard(machine, settings, capture) {
  const preset = Object.keys(presets).find((id) => {
    const [, mode, texture] = presets[id]
    return mode === settings.upscaler_mode && texture === settings.texture_streaming_quality
  })
  if (!preset) return null
  const round = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null)
  return validate({
    schema: 'nightshift-4',
    ...machine,
    preset,
    fps: round(capture.fps),
    low: round(capture.one),
    rendered: round(capture.rendered),
    seconds: round(capture.seconds),
    stutters: capture.stutters,
  })
}

export function validate(x) {
  if (!x || typeof x !== 'object' || x.schema !== 'nightshift-4' || Object.keys(x).length !== 11) return null
  const machine = hardware(x.gpu, x.output, { frame_generation: x.frames, upscaler: x.scaler })
  if (Object.keys(machine).some((k) => typeof x[k] !== 'string' || machine[k] !== x[k])) return null
  const rate = (n) => Number.isFinite(n) && n > 0 && n <= 2000
  if (
    typeof x.preset !== 'string' ||
    !Object.hasOwn(presets, x.preset) ||
    !rate(x.fps) ||
    !rate(x.low) ||
    x.low > x.fps ||
    (x.rendered !== null && (!rate(x.rendered) || x.rendered > x.fps)) ||
    !Number.isFinite(x.seconds) ||
    x.seconds < 10 ||
    x.seconds > 3600 ||
    !Number.isInteger(x.stutters) ||
    x.stutters < 0 ||
    x.stutters > x.seconds * (x.fps + 1)
  )
    return null
  return x
}

export function matches(cards, machine) {
  if (machine.gpu === 'other' || machine.output === 'auto') return []
  return cards.filter((c) => validate(c) && Object.keys(machine).every((k) => machine[k] === c[k]))
}

export function ranking(cards) {
  const median = (a) => {
    a.sort((a, b) => a - b)
    return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
  }
  return Object.entries(presets)
    .flatMap(([id, [name]]) => {
      const rows = cards.filter((c) => c.preset === id)
      if (!rows.length) return []
      return [
        {
          id,
          name,
          n: rows.length,
          low: median(rows.map((c) => c.low)),
          fps: median(rows.map((c) => c.fps)),
          stalls: median(rows.map((c) => (60 * c.stutters) / c.seconds)),
        },
      ]
    })
    .sort((a, b) => b.low - a.low || a.stalls - b.stalls)
}

// Prioritize repeatable lows. Never use community reports for automatic tuning.
export function suggest(vram, history, local) {
  const recent = history.filter((s) => s.end === 'closed').slice(0, 3)
  const pressure = recent.filter((s) => s.memory?.pressure).length
  if (pressure >= 2 || (vram > 0 && vram < 8 * 2 ** 30))
    return [
      'light',
      pressure >= 2
        ? 'Video memory pressure appeared in multiple completed sessions. Try a lower streaming budget.'
        : 'The adapter reports less than 8 GiB of video memory. Test lower texture streaming first.',
    ]
  const runs = ranking(local).filter((r) => r.n >= 2)
  if (runs.length >= 2)
    return [
      runs[0].id,
      'Highest median 1% low among your presets with at least two matched captures. Repeat the same route to verify.',
    ]
  if (pressure)
    return [
      'balanced',
      'A recent session reported memory pressure. Test medium streaming and compare the same route.',
    ]
  if (recent.filter((s) => s.fps > 0 && s.fps < 45).length >= 2)
    return [
      'speed',
      'Multiple completed runs averaged below 45 engine FPS. Test a lower internal resolution.',
    ]
  return [
    'console',
    'Start with quality upscaling and medium streaming. Capture two runs per preset on the same route to personalize this suggestion.',
  ]
}
