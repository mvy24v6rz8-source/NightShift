// Opt in per visit. Never read gamepad input during gameplay or activate Apply from the pad.
let timer = 0
let navigating = false
let sampling = false
let peak = 0
let previous: boolean[] = []
export function padPanel() {
  return (
    '<div class="ns-pad"><p class="ns-note">Press a controller button while this window is focused. Release both sticks to check drift. Sampling records their largest movement for five seconds.</p>' +
    '<p id="ns-pad-data">Waiting for a standard gamepad…</p><p id="ns-pad-test"></p>' +
    '<button class="btn sm" id="ns-sample">Measure idle sticks</button> <button class="btn sm" id="ns-couch">Controller navigation</button>' +
    '<p class="ns-note">Use the D-pad to move through My PC buttons, Cross or A to select, Circle or B to stop. Use a mouse or keyboard for changes. Navigation stops during play or when leaving My PC.</p></div>'
  )
}
export function padBind(host: HTMLElement, busy: () => boolean) {
  clearInterval(timer)
  sampling = false
  const live = host.querySelector<HTMLElement>('#ns-pad-data')
  const info = host.querySelector<HTMLElement>('#ns-pad-test')
  const panel = host.querySelector<HTMLElement>('.ns-mypc')!
  const toggle = host.querySelector<HTMLButtonElement>('#ns-couch')
  const sample = host.querySelector<HTMLButtonElement>('#ns-sample')
  let until = 0
  let last = 0
  function paint() {
    panel.classList.toggle('ns-nav', navigating)
    if (toggle) toggle.textContent = navigating ? 'Stop controller navigation' : 'Controller navigation'
  }
  if (toggle)
    toggle.onclick = () => {
      navigating = !navigating
      paint()
    }
  if (sample)
    sample.onclick = () => {
      until = performance.now() + 5000
      last = performance.now()
      sampling = true
      peak = 0
    }
  paint()
  if (!live && !navigating) return
  timer = window.setInterval(() => {
    if (
      !panel.isConnected ||
      busy() ||
      !document.hasFocus() ||
      document.querySelector('[aria-modal="true"],dialog[open]')
    ) {
      navigating = sampling = false
      if (live) live.textContent = 'Pause play and focus this window to test.'
      if (info) info.textContent = ''
      paint()
      if (!panel.isConnected) clearInterval(timer)
      return
    }
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(
      (p) => p?.connected && p.mapping === 'standard',
    )
    if (!pad) {
      if (live) live.textContent = 'Waiting for a standard gamepad…'
      if (info) info.textContent = ''
      sampling = false
      return
    }
    const pct = (n: number) => Math.round(n * 100) + '%'
    const axes = pad.axes.slice(0, 4)
    if (live)
      live.textContent =
        'Left ' +
        axes.slice(0, 2).map(pct).join(' / ') +
        ' · Right ' +
        axes.slice(2).map(pct).join(' / ') +
        ' · Triggers ' +
        pad.buttons
          .slice(6, 8)
          .map((b) => pct(b.value))
          .join(' / ')
    if (sampling && info) {
      const now = performance.now()
      if (now - last > 500) {
        sampling = false
        info.textContent = 'Sampling interrupted. Try again.'
        return
      }
      last = now
      peak = Math.max(peak, ...axes.map(Math.abs))
      sampling = now < until
      info.textContent = (sampling ? 'Measuring… ' : 'Peak idle axis movement · ') + pct(peak)
    }
    const buttons = pad.buttons.map((b) => b.pressed)
    const pressed = buttons.map((on, i) => on && previous[i] === false)
    previous = buttons
    if (!navigating) return
    if (pressed[1]) {
      navigating = false
      paint()
      return
    }
    const list = Array.from(panel.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(
      (b) => b.offsetWidth > 0,
    )
    const i = list.findIndex((b) => b === document.activeElement)
    const delta = pressed[12] || pressed[14] ? -1 : pressed[13] || pressed[15] ? 1 : 0
    if (delta && list.length) list[i < 0 ? 0 : (i + delta + list.length) % list.length].focus()
    if (
      pressed[0] &&
      i >= 0 &&
      /^(page:|preview:|undo:|run:|capture:|refresh$|cancel$)/.test(list[i].dataset.lab ?? '')
    )
      list[i].click()
  }, 65)
}
