// NightShift (GPL-3.0-or-later). A word before Play when a check needs it. It never blocks: Play anyway is
// always there, and with nothing to say no dialog opens at all.

import { exclusive } from './latest.js'
import { needsAttention } from './tune.js'

export type LaunchAnswer = 'play' | 'cancel' | 'setup'
interface Check { id: string; title: string; status: string; detail: string }

const ACK_KEY = 'nightshift.prelaunch.ack'

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function acknowledged(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(ACK_KEY) ?? '[]') as unknown
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function acknowledge(ids: string[]): void {
  try {
    localStorage.setItem(ACK_KEY, JSON.stringify([...new Set([...acknowledged(), ...ids])]))
  } catch {
    // No storage: it is asked each time.
  }
}

/** How many checks the owner chose not to be asked about again. */
export function ignoredChecks(): number {
  return acknowledged().length
}

/** Asks about every check again. */
export function askAboutAllAgain(): void {
  try {
    localStorage.removeItem(ACK_KEY)
  } catch {
    // Nothing was stored, then.
  }
}

/**
 * Asks only when a check needs attention. Escape is Cancel. `setup`: the owner wants the PC Setup page.
 * While the question is open, a second Play is answered Cancel: there is never a second dialog.
 */
export const confirmLaunch: (checks: Check[]) => Promise<LaunchAnswer> = exclusive(ask, 'cancel' as LaunchAnswer)

function ask(checks: Check[]): Promise<LaunchAnswer> {
  const open = needsAttention(checks, acknowledged())
  if (!open.length) return Promise.resolve('play')
  const stock = open.some(check => !check.id.startsWith('ns-'))
  const dialog = document.createElement('dialog')
  dialog.className = 'ask-dialog ns-prelaunch'
  dialog.tabIndex = -1
  dialog.setAttribute('aria-labelledby', 'ns-prelaunch-title')
  dialog.innerHTML = `
    <h2 id="ns-prelaunch-title">${open.length === 1 ? 'One thing to look at before you play' : `${open.length} things to look at before you play`}</h2>
    <ul class="ns-prelaunch-list">${open.map(check => `<li><strong>${esc(check.title)}</strong><span>${esc(check.detail)}</span></li>`).join('')}</ul>
    <label class="ask-never"><input type="checkbox"><span>Don't ask about ${open.length === 1 ? 'this' : 'these'} again</span></label>
    <div class="ask-buttons">
      <button type="button" class="btn ghost" data-answer="cancel">Cancel</button>
      ${stock ? '<button type="button" class="btn" data-answer="setup">Open PC Setup</button>' : ''}
      <button type="button" class="btn primary" data-answer="play">Play anyway</button>
    </div>`
  document.body.append(dialog)
  return new Promise(resolve => {
    dialog.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLElement>('[data-answer]')
      if (button) dialog.close(button.dataset.answer)
    })
    dialog.addEventListener('keydown', event => event.stopPropagation())
    dialog.addEventListener('close', () => {
      const answer: LaunchAnswer = dialog.returnValue === 'play' ? 'play' : dialog.returnValue === 'setup' ? 'setup' : 'cancel'
      if (answer === 'play' && dialog.querySelector<HTMLInputElement>('.ask-never input')?.checked) acknowledge(open.map(check => check.id))
      dialog.remove()
      resolve(answer)
    })
    dialog.showModal()
    // The focus is in the popup, but on no button: an Enter still held from Play must not answer.
    dialog.focus()
  })
}
