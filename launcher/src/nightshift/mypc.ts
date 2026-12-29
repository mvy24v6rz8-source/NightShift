// NightShift (GPL-3.0-or-later). The My PC tab: the parts of this PC, the two screen checks, and a tuning that
// shows every change before it is made and can be undone. What to tune is decided in tune.js.

import { renderInsights } from './insights'
import { invoke } from '@tauri-apps/api/core'
import { displayChecks, mainDisplayOf, type DisplayFacts } from './displays.js'
import { latest } from './latest.js'
import { askAboutAllAgain, ignoredChecks } from './prelaunch'
import {
  changesFor,
  describeHardware,
  LABELS,
  showValue,
  tuneButton,
  tuneFor,
  undoFrom,
  type TuneChange,
  type TuneHardware,
  type TuneUndo,
  type TuneValue,
} from './tune.js'

export interface MyPcContext {
  configuration: object
  playing: boolean
  hardware: TuneHardware | undefined
  /** The launcher's own options, as saved. */
  launch: object
  /** settings.ini, as saved; a key that is not there is at its default. */
  settings: Record<string, string>
  /** Whether the game or a shader job runs: nothing is changed meanwhile. */
  busy: boolean
  /** Whether there is a data folder to save settings.ini in. */
  canSave: boolean
  applyLaunch(patch: Record<string, TuneValue>): Promise<void>
  applySettings(changes: Record<string, string>): Promise<void>
  rerender(): void
}

const UNDO_KEY = 'nightshift.tuning.undo'

/** The screens, read again each time they are asked for: the owner may have changed them in Windows meanwhile. */
const screens = latest<DisplayFacts[]>(
  () => invoke<DisplayFacts[]>('display_info').then(list => (Array.isArray(list) ? list : [])),
  [],
)
/** Whether a render already waits for the first read. */
let waitingForScreens = false
/** The changes on show for a yes or no; null while none are. */
let review: TuneChange[] | null = null
let working = false
let message = ''
/** Whether `message` tells of something that went wrong. */
let failed = false
let undoWarned = false

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** The screens as last read; undefined before the first read is done. */
export function knownDisplays(): DisplayFacts[] | undefined {
  return screens.value()
}

/** Reads the screens again. Every caller hears when it is done. */
export function refreshDisplays(): Promise<void> {
  return screens.refresh()
}

function readUndo(): TuneUndo | null {
  try {
    const raw = localStorage.getItem(UNDO_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<TuneUndo> | null
    if (!parsed || typeof parsed !== 'object') return null
    const undo = { launch: parsed.launch ?? {}, settings: parsed.settings ?? {} }
    return Object.keys(undo.launch).length || Object.keys(undo.settings).length ? undo : null
  } catch {
    return null
  }
}

/** Keeps what stood before the first tuning: a second tuning must not overwrite it with tuned values. */
function storeUndo(next: TuneUndo): boolean {
  try {
    const before = readUndo()
    const merged: TuneUndo = {
      launch: { ...next.launch, ...before?.launch },
      settings: { ...next.settings, ...before?.settings },
    }
    localStorage.setItem(UNDO_KEY, JSON.stringify(merged))
    return true
  } catch {
    return false
  }
}

function clearUndo(): void {
  try {
    localStorage.removeItem(UNDO_KEY)
  } catch {
    // Nothing was stored, then.
  }
}

async function write(ctx: MyPcContext, launch: Record<string, TuneValue>, settings: Record<string, TuneValue>): Promise<void> {
  if (Object.keys(launch).length) await ctx.applyLaunch(launch)
  const entries = Object.entries(settings).map(([key, value]) => [key, value === null ? 'default' : String(value)] as const)
  if (entries.length) await ctx.applySettings(Object.fromEntries(entries))
}

async function apply(context: () => MyPcContext, changes: TuneChange[]): Promise<void> {
  const ctx = context()
  if (!storeUndo(undoFrom(changes)) && !undoWarned) {
    undoWarned = true
    message = 'Undo cannot be stored on this PC. Press Apply again to tune anyway; the list above shows what stood before.'
    failed = true
    ctx.rerender()
    return
  }
  working = true
  ctx.rerender()
  try {
    const pick = (store: TuneChange['store']) =>
      Object.fromEntries(changes.filter(c => c.store === store).map(c => [c.key, c.to]))
    await write(ctx, pick('launch'), pick('settings'))
    message = `Tuned: ${changes.length} setting${changes.length === 1 ? '' : 's'} changed. They apply the next time the game starts.`
    failed = false
    review = null
  } catch (error) {
    message = `Tuning stopped: ${String(error)}`
    failed = true
  } finally {
    working = false
    context().rerender()
  }
}

async function undo(context: () => MyPcContext): Promise<void> {
  const ctx = context()
  const before = readUndo()
  if (!before) return
  working = true
  ctx.rerender()
  try {
    await write(ctx, before.launch, before.settings)
    clearUndo()
    message = 'Tuning undone: the settings are as they were before.'
    failed = false
  } catch (error) {
    message = `Undo stopped: ${String(error)}`
    failed = true
  } finally {
    working = false
    review = null
    context().rerender()
  }
}

function partsHtml(ctx: MyPcContext): string {
  const rows = describeHardware(ctx.hardware ?? null, screens.value() ?? null)
  return rows
    .map(row => `<div class="ns-part"><span class="ns-part-label">${esc(row.label)}</span><span class="ns-part-value">${esc(row.value).replace(/ (Hz|GB)$/, '&nbsp;$1')}</span></div>`)
    .join('')
}

function screensHtml(): string {
  const known = screens.value()
  if (!known) return '<div class="empty-state">Reading the screens…</div>'
  return displayChecks(known)
    .map(check => {
      const dot = check.status === 'ok' ? 'ok' : check.status === 'warn' ? 'warn' : 'hollow'
      return `
        <article class="runtime-row setup-row" data-status="${esc(check.status)}">
          <div class="runtime-info">
            <div class="runtime-title-line"><span class="dot ${dot}"></span><h2 class="runtime-title">${esc(check.title)}</h2></div>
            <p class="runtime-detail">${esc(check.detail)}</p>
          </div>
        </article>`
    })
    .join('')
}

function tuningHtml(ctx: MyPcContext): string {
  if (!ctx.hardware) return '<div class="empty-state">Reading this PC…</div>'
  const tuning = tuneFor(ctx.hardware, mainDisplayOf(screens.value()))
  const stored = readUndo()
  const undoButton = stored
    ? `<button type="button" class="btn sm" data-ns="undo"${working || ctx.busy || !ctx.canSave ? ' disabled' : ''}><span>Undo tuning</span></button>`
    : ''
  if (!tuning.matched) {
    return `<div class="empty-state">${esc(tuning.why)}</div>${undoButton ? `<div class="ns-actions">${undoButton}</div>` : ''}`
  }
  const current = { launch: ctx.launch as Record<string, TuneValue>, settings: ctx.settings }
  const changes = changesFor(tuning, ctx.launch, ctx.settings)
  const changed = new Set(changes.map(c => `${c.store}.${c.key}`))
  const rows = (['launch', 'settings'] as const)
    .flatMap(store => Object.entries(tuning[store]).map(([key, to]) => ({ store, key, to: to as TuneValue })))
    .map(({ store, key, to }) => {
      const differs = changed.has(`${store}.${key}`)
      return `
        <tr class="${differs ? 'ns-differs' : ''}">
          <th scope="row">${esc(LABELS[key] ?? key)}</th>
          <td>${esc(showValue(key, current[store][key]))}</td>
          <td>${differs ? esc(showValue(key, to)) : '<span class="ns-same">Keep current</span>'}</td>
          <td class="ns-reason">${esc(tuning.reasons[key] ?? '')}</td>
        </tr>`
    })
    .join('')
  const lock = working || ctx.busy || !ctx.canSave
  const tune = tuneButton({ changes: changes.length, busy: working || ctx.busy, canSave: ctx.canSave })
  const actions = review
    ? `<span class="ns-ask">Change ${review.length} setting${review.length === 1 ? '' : 's'} as listed?</span>
       <button type="button" class="btn sm" data-ns="cancel"${working ? ' disabled' : ''}><span>Cancel</span></button>
       <button type="button" class="btn primary" data-ns="apply"${lock ? ' disabled' : ''}><span>${working ? 'Applying…' : 'Apply'}</span></button>`
    : `${undoButton}
       <button type="button" class="btn primary" data-ns="tune"${tune.disabled ? ' disabled' : ''}><span>${esc(tune.label)}</span></button>`
  return `
    <table class="ns-table ns-tuning">
      <thead><tr><th scope="col">Setting</th><th scope="col">Current</th><th scope="col">After tuning</th><th scope="col">Reason</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="ns-note">Review changes before you select Apply. “Default” uses the game’s own setting.${tune.note ? ` ${esc(tune.note)}` : ''}</p>
    <div class="ns-actions">${actions}</div>`
}

/** What tuning would change right now, from the settings as they stand at this moment. */
function changesNow(ctx: MyPcContext): TuneChange[] {
  const tuning = ctx.hardware ? tuneFor(ctx.hardware, mainDisplayOf(screens.value())) : null
  return tuning?.matched ? changesFor(tuning, ctx.launch, ctx.settings) : []
}

/**
 * Draws the tab into `host`. Buttons are wired here, so the launcher needs no knowledge of them. `context` is asked
 * again at every click: the settings, and whether the game runs, may have changed since the tab was drawn.
 */
export function renderMyPc(host: HTMLElement, context: () => MyPcContext): void {
  const ctx = context()
  if (!screens.value() && !waitingForScreens) {
    waitingForScreens = true
    void screens.refresh().then(() => {
      waitingForScreens = false
      context().rerender()
    })
  }
  renderInsights(host, context, `
      <section class="card" aria-label="This PC">
        <span class="card-title">This PC</span>
        <div class="ns-parts">${partsHtml(ctx)}</div>
      </section>
      <section class="card" aria-label="Tuning">
        <span class="card-title">Tuning</span>
        ${tuningHtml(ctx)}
        ${message ? `<p class="ns-message${failed ? ' ns-message-error' : ''}" role="status">${esc(message)}</p>` : ''}
      </section>
      <section class="card" aria-label="Screens">
        <span class="card-title">Screens</span>
        ${screensHtml()}
        ${ignoredChecks() ? `<div class="ns-actions"><span class="ns-ask">You chose not to be asked about ${ignoredChecks()} check${ignoredChecks() === 1 ? '' : 's'} before Play.</span><button type="button" class="btn sm" data-ns="ask-again"><span>Ask about them again</span></button></div>` : ''}
      </section>`)
  host.querySelector('.ns-mypc')?.addEventListener('click', event => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-ns]')
    if (!button || button.disabled) return
    const action = button.dataset.ns
    const now = context()
    if (action === 'ask-again') {
      askAboutAllAgain()
      now.rerender()
    } else if (action === 'tune') {
      const changes = changesNow(now)
      review = changes.length ? changes : null
      message = ''
      failed = false
      now.rerender()
    } else if (action === 'cancel') {
      review = null
      message = ''
      now.rerender()
    } else if (action === 'apply' && review?.length) {
      // (Asked again: a setting changed since the list was drawn must not be stored as what stood before.)
      const changes = changesNow(now)
      if (changes.length && !now.busy && now.canSave) void apply(context, changes)
      else {
        review = null
        now.rerender()
      }
    } else if (action === 'undo' && !now.busy && now.canSave) {
      void undo(context)
    }
  })
}
