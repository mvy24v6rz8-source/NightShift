import { toggleCouch, couchActive } from './couch'
let timer = 0

let sampling = false
let peak = 0

export function padPanel() {
  return (
    '<div class="ns-pad"><p class="ns-note">Press a controller button while this window is focused. Release both sticks to check drift. Sampling records their largest movement for five seconds.</p>' +
    '<p id="ns-pad-data">Waiting for a standard gamepad…</p><p id="ns-pad-test"></p>' +
    '<button class="btn sm" id="ns-rumble">Test vibration</button> <button class="btn sm" id="ns-sample">Measure idle sticks</button> <button class="btn sm" id="ns-couch">Controller navigation</button>' +
    '<p class="ns-note">Hold View + Menu for a second or press Alt+C to toggle Couch Mode. Bumpers switch tabs. D-pad moves focus and adjusts sliders. Cross or A activates the focused control. Circle or B returns to the tabs. Use the keyboard for text and native dialogs.</p></div>'
  )
}
export function padBind(host: HTMLElement, busy: () => boolean) {
  clearInterval(timer)
  sampling = false
  const live = host.querySelector<HTMLElement>('#ns-pad-data')
  const info = host.querySelector<HTMLElement>('#ns-pad-test')
  const toggle = host.querySelector<HTMLButtonElement>('#ns-couch')
  const sample = host.querySelector<HTMLButtonElement>('#ns-sample')
  const rumble = host.querySelector<HTMLButtonElement>('#ns-rumble')
  if (rumble && info)
    rumble.onclick = async () => {
      if (busy() || !document.hasFocus()) return
      const pad = Array.from(navigator.getGamepads?.() ?? []).find(
        (p) => p?.connected && p.mapping === 'standard',
      )
      try {
        if (!pad?.vibrationActuator) throw Error()
        const result = await pad.vibrationActuator.playEffect('dual-rumble', {
          duration: 350,
          weakMagnitude: 0.3,
          strongMagnitude: 0.5,
        })
        info.textContent =
          result === 'complete'
            ? 'Test pulse sent. Confirm the vibration on the controller.'
            : 'Test was interrupted.'
      } catch {
        info.textContent =
          'The launcher could not send a standard vibration pulse. In-game DualSense features use a separate connection.'
      }
    }
  let until = 0
  let last = 0
  if (toggle) {
    toggle.textContent = couchActive() ? 'Leave Couch Mode' : 'Couch Mode'
    toggle.onclick = toggleCouch
  }
  if (sample)
    sample.onclick = () => {
      until = performance.now() + 5000
      last = performance.now()
      sampling = true
      peak = 0
    }
  if (!live) return
  timer = window.setInterval(() => {
    if (
      !live.isConnected ||
      busy() ||
      !document.hasFocus() ||
      document.querySelector('[aria-modal="true"],dialog[open]')
    ) {
      sampling = false
      if (live) live.textContent = 'Pause play and focus this window to test.'
      if (info) info.textContent = ''

      if (!live.isConnected) clearInterval(timer)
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
  }, 65)
}
