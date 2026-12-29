// Controller navigation uses real controls and existing click handlers.
let active = false
export function toggleCouch() {
  active = !active
  document.documentElement.classList.toggle('ns-couch', active)
  const el = document.getElementById('ns-couch')
  if (el) el.textContent = active ? 'Leave Couch Mode' : 'Couch Mode'
  if (active) document.querySelector<HTMLElement>('.top-tab[aria-selected="true"]')?.focus()
}
export const couchActive = () => active

export function installCouch(busy: () => boolean) {
  let prev: boolean[] = []
  let last = -1
  let hold = 0
  let latched = false
  let repeat = 0
  let dir = 0
  let saved = 0
  function visible(el: HTMLElement) {
    return (
      !!el.getClientRects().length &&
      !el.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]') &&
      getComputedStyle(el).visibility !== 'hidden' &&
      getComputedStyle(el).pointerEvents !== 'none'
    )
  }
  function focus(el: HTMLElement | undefined) {
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyC' && !e.repeat && !busy()) {
      e.preventDefault()
      toggleCouch()
    }
  })
  setInterval(() => {
    if (!document.hasFocus() || document.hidden || busy()) {
      last = -1
      hold = 0
      dir = 0
      return
    }
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(
      (p) => p?.connected && p.mapping === 'standard',
    )
    if (!pad) {
      last = -1
      hold = 0
      dir = 0
      return
    }
    const down = pad.buttons.map((b) => b.pressed)
    const now = performance.now()
    if (last !== pad.index) {
      prev = down
      last = pad.index
      latched = !!down[8] && !!down[9]
      return
    }
    const hit = down.map((on, i) => on && !prev[i])
    prev = down
    if (down[8] && down[9]) {
      if (!hold) hold = now
      if (!latched && now - hold > 700) {
        toggleCouch()
        latched = true
      }
      return
    }
    hold = 0
    latched = false
    if (!active) return
    const modal = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"],dialog[open]'))
      .filter(visible)
      .pop()
    const root = modal ?? document.body
    const list = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:enabled,summary,a[href],input:enabled:not([type=hidden]),select:enabled,textarea:enabled,[tabindex="0"],[role=option]',
      ),
    ).filter(visible)
    const i = list.indexOf(document.activeElement as HTMLElement)
    const item = list[i]
    if (i >= 0) saved = i
    if (hit[1]) {
      if (modal) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      else if (document.activeElement?.closest('.top-tabs')) toggleCouch()
      else focus(document.querySelector<HTMLElement>('.top-tab[aria-selected="true"]') ?? undefined)
      return
    }
    if (!modal && (hit[4] || hit[5])) {
      const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.top-tab:enabled')).filter(
        visible,
      )
      if (tabs.length) {
        const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true')
        const tab = tabs[(at + (hit[5] ? 1 : -1) + tabs.length) % tabs.length]
        tab.click()
        focus(tab)
        saved = 0
      }
      return
    }
    if (hit[0] && item) {
      if (item.matches('input[type=file],textarea,input[type=text],input[type=password]')) return
      item.click()
      return
    }
    const x = pad.axes[0] ?? 0,
      y = pad.axes[1] ?? 0
    const next =
      down[12] || y < -0.65
        ? -2
        : down[13] || y > 0.65
          ? 2
          : down[14] || x < -0.65
            ? -1
            : down[15] || x > 0.65
              ? 1
              : 0
    const fresh = dir !== next
    dir = next
    if (!next || (!fresh && now < repeat) || !list.length) return
    repeat = now + (fresh ? 410 : 140)
    const delta = Math.sign(next)
    if (Math.abs(next) === 1 && item instanceof HTMLSelectElement) {
      const n = item.selectedIndex + delta
      if (item.options[n] && !item.options[n].disabled) {
        item.selectedIndex = n
        item.dispatchEvent(new Event('change', { bubbles: true }))
      }
    } else if (Math.abs(next) === 1 && item instanceof HTMLInputElement && item.type === 'range') {
      if (delta > 0) item.stepUp()
      else item.stepDown()
      for (const type of ['input', 'change']) item.dispatchEvent(new Event(type, { bubbles: true }))
    } else focus(list[i < 0 ? Math.min(saved, list.length - 1) : (i + delta + list.length) % list.length])
  }, 65)
}
