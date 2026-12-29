import test from 'node:test'
import assert from 'node:assert/strict'
import { displayChecks, mainDisplayOf } from '../src/nightshift/displays.js'

const dell = { name: 'Dell AW2726DM', width: 2560, height: 1440, refreshHz: 240, maxRefreshHz: 240, primary: true }
const aoc = { name: 'AOC 27G50F', width: 1920, height: 1080, refreshHz: 144, maxRefreshHz: 144, primary: false }
const by = (list, id) => list.find(c => c.id === id)

test('best screen primary at full refresh passes both checks', () => {
  const checks = displayChecks([dell, aoc])
  assert.equal(by(checks, 'ns-main-display').status, 'ok')
  assert.equal(by(checks, 'ns-refresh').status, 'ok')
})

test('a lesser screen as primary is a warning that names the better one', () => {
  const c = by(displayChecks([{ ...dell, primary: false }, { ...aoc, primary: true }]), 'ns-main-display')
  assert.equal(c.status, 'warn')
  assert.match(c.detail, /Dell AW2726DM/)
  assert.match(c.detail, /2560×1440/)
})

test('primary running below its top refresh is a warning with both numbers', () => {
  const c = by(displayChecks([{ ...dell, refreshHz: 60 }, aoc]), 'ns-refresh')
  assert.equal(c.status, 'warn')
  assert.match(c.detail, /60/)
  assert.match(c.detail, /240/)
})

test('a refresh rate Windows reports one short (239 for 240) still passes', () => {
  assert.equal(by(displayChecks([{ ...dell, refreshHz: 239 }]), 'ns-refresh').status, 'ok')
})

test('no display facts gives info, not an error', () => {
  for (const none of [[], null, undefined]) {
    assert.deepEqual(displayChecks(none).map(c => [c.id, c.status]), [['ns-main-display', 'info'], ['ns-refresh', 'info']])
    assert.equal(mainDisplayOf(none), null)
  }
})

test('no screen marked primary gives info', () => {
  assert.deepEqual(displayChecks([{ ...dell, primary: false }]).map(c => c.status), ['info', 'info'])
})

test('a single screen passes the main-display check', () => {
  assert.equal(by(displayChecks([dell]), 'ns-main-display').status, 'ok')
})

test('the main display is the primary one', () => {
  assert.deepEqual(mainDisplayOf([aoc, dell]), { width: 2560, height: 1440, refreshHz: 240 })
})

test('a refresh rate Windows does not report is info, not a warning', () => {
  const c = by(displayChecks([{ ...dell, refreshHz: 0 }]), 'ns-refresh')
  assert.equal(c.status, 'info')
})
