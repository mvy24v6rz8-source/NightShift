// NightShift (GPL-3.0-or-later). Pure logic for the two monitor checks; the facts come from `display_info`
// (launcher/src-tauri/src/nightshift_displays.rs).

const WHERE = 'Windows Settings → System → Display'

const label = d => `${d.name || 'Display'} (${d.width}×${d.height}, ${d.maxRefreshHz || d.refreshHz} Hz)`

/** More pixels first, then the higher top refresh rate. */
const better = (a, b) => b.width * b.height - a.width * a.height || (b.maxRefreshHz || 0) - (a.maxRefreshHz || 0)

const primaryOf = displays => (Array.isArray(displays) ? displays.find(d => d && d.primary) : undefined) ?? null

/** The screen the game opens on: Windows' main display. */
export function mainDisplayOf(displays) {
  const main = primaryOf(displays)
  return main ? { width: main.width, height: main.height, refreshHz: main.refreshHz } : null
}

/** The two NightShift checks, always both and in this order. */
export function displayChecks(displays) {
  const main = primaryOf(displays)
  if (!main) {
    const detail = 'The screens could not be read, so this was not checked.'
    return [
      { id: 'ns-main-display', title: 'Game opens on the best screen', status: 'info', detail },
      { id: 'ns-refresh', title: 'Main screen runs at its top refresh rate', status: 'info', detail },
    ]
  }
  const best = [...displays].filter(Boolean).sort(better)[0]
  const onBest = better(main, best) <= 0
  const top = main.maxRefreshHz || main.refreshHz
  const refresh = main.refreshHz > 0
    ? null
    : { id: 'ns-refresh', title: 'Main screen runs at its top refresh rate', status: 'info', detail: 'Windows did not report the refresh rate, so this was not checked.' }
  // Windows reports 239 for 239.76 Hz modes and the like.
  const atTop = main.refreshHz >= top - 1
  return [
    {
      id: 'ns-main-display',
      title: 'Game opens on the best screen',
      status: onBest ? 'ok' : 'warn',
      detail: onBest
        ? `The game opens on ${label(main)}.`
        : `The game opens on ${label(main)}, but ${label(best)} is the better screen. In ${WHERE}, select it and tick "Make this my main display".`,
    },
    refresh ?? {
      id: 'ns-refresh',
      title: 'Main screen runs at its top refresh rate',
      status: atTop ? 'ok' : 'warn',
      detail: atTop
        ? `${main.name || 'The main screen'} runs at ${main.refreshHz} Hz.`
        : `${main.name || 'The main screen'} runs at ${main.refreshHz} Hz but can do ${top} Hz. In ${WHERE} → Advanced display, choose ${top} Hz.`,
    },
  ]
}
