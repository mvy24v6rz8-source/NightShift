import test from 'node:test'
import assert from 'node:assert/strict'
import { tuneFor, changesFor, undoFrom, LABELS } from '../src/nightshift/tune.js'

const PC = { gpu: 'NVIDIA GeForce RTX 5070', vramBytes: 12227 * 2 ** 20, logicalCores: 16,
  ramBytes: 32 * 2 ** 30, cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor', hybrid: false, x3d: true, logicalCores: 16 } }
const DELL = { width: 2560, height: 1440, refreshHz: 240 }

test('the target PC gets the approved starting profile', () => {
  const t = tuneFor(PC, DELL)
  assert.equal(t.matched, true)
  assert.deepEqual(t.launch, { resolution: '2560x1440', frameCap: 'auto',
    subrenderWorkers: 0, rt: 'hardware', keptMipsMb: null })
  assert.deepEqual(t.settings, { upscaler: 'dlss', upscaler_mode: 'quality', frame_generation: '2x',
    frame_generator: 'dlss', texture_streaming_quality: 'medium', beer_rr: 'off' })
  for (const key of [...Object.keys(t.launch), ...Object.keys(t.settings)]) {
    assert.ok(t.reasons[key], `reason for ${key}`)
    assert.ok(LABELS[key], `label for ${key}`)
  }
})

test('VSync and tearing are left as the owner has them', () => {
  const t = tuneFor(PC, DELL)
  assert.equal('vsync' in t.launch, false)
  assert.equal('allowTearing' in t.launch, false)
})

test('unknown display leaves resolution and frame cap alone', () => {
  const t = tuneFor(PC, null)
  assert.equal(t.matched, true)
  assert.equal('resolution' in t.launch, false)
  assert.equal('frameCap' in t.launch, false)
})

test('a resolution the launcher does not offer is not set', () => {
  const t = tuneFor(PC, { ...DELL, width: 2561, height: 1441 })
  assert.equal('resolution' in t.launch, false)
})

test('other hardware is not tuned', () => {
  for (const hw of [null, { ...PC, vramBytes: null }, { ...PC, vramBytes: 8 * 2 ** 30 }, { ...PC, vramBytes: 16 * 2 ** 30 },
    { ...PC, gpu: 'AMD Radeon RX 9070' }, { ...PC, logicalCores: 12 }, { ...PC, gpu: null },
    { ...PC, cpu: { ...PC.cpu, hybrid: true } }]) {
    const t = tuneFor(hw, DELL)
    assert.equal(t.matched, false)
    assert.ok(t.why)
  }
})

test('changes list only what differs, and undo restores exactly those', () => {
  const t = tuneFor(PC, DELL)
  const changes = changesFor(t, { ...t.launch, frameCap: 'off' }, { ...t.settings, upscaler_mode: 'balanced' })
  assert.deepEqual(changes.map(c => [c.store, c.key, c.from, c.to]),
    [['launch', 'frameCap', 'off', 'auto'], ['settings', 'upscaler_mode', 'balanced', 'quality']])
  assert.ok(changes.every(c => c.reason))
  assert.deepEqual(undoFrom(changes), { launch: { frameCap: 'off' }, settings: { upscaler_mode: 'balanced' } })
  assert.deepEqual(changesFor(t, t.launch, t.settings), [])
})

test('a setting missing from the settings file counts as a change from nothing', () => {
  const t = tuneFor(PC, DELL)
  const { beer_rr, ...rest } = t.settings
  const changes = changesFor(t, t.launch, rest)
  assert.deepEqual(changes.map(c => [c.key, c.from, c.to]), [['beer_rr', null, 'off']])
})

import { describeHardware } from '../src/nightshift/tune.js'

test('the target PC is described part by part', () => {
  const rows = describeHardware(PC, [
    { name: 'Dell AW2726DM', width: 2560, height: 1440, refreshHz: 240, maxRefreshHz: 240, primary: true },
    { name: 'AOC 27G50F', width: 1920, height: 1080, refreshHz: 144, maxRefreshHz: 144, primary: false },
  ])
  assert.deepEqual(rows, [
    { label: 'Graphics card', value: 'NVIDIA GeForce RTX 5070' },
    { label: 'Graphics memory', value: '12 GB' },
    { label: 'Processor', value: 'AMD Ryzen 7 7800X3D 8-Core Processor' },
    { label: 'Threads', value: '16' },
    { label: 'RAM', value: '32 GB' },
    { label: 'Main screen', value: 'Dell AW2726DM · 2560×1440 · 240 Hz' },
    { label: 'Screen 2', value: 'AOC 27G50F · 1920×1080 · 144 Hz' },
  ])
})

test('parts that could not be read say so', () => {
  const rows = describeHardware({ gpu: null, vramBytes: null, ramBytes: null, logicalCores: 0, cpu: { name: null } }, [])
  assert.deepEqual(rows.map(r => r.value), ['not detected', 'not detected', 'not detected', 'not detected', 'not detected', 'not detected'])
  assert.equal(rows.at(-1).label, 'Screens')
  assert.deepEqual(describeHardware(null, null).map(r => r.value), Array(6).fill('not detected'))
})

test('a screen whose refresh rate is unknown is listed without one', () => {
  const rows = describeHardware(PC, [{ name: '', width: 1920, height: 1080, refreshHz: 0, maxRefreshHz: 0, primary: true }])
  assert.deepEqual(rows.at(-1), { label: 'Main screen', value: 'Display · 1920×1080' })
})

import { showValue } from '../src/nightshift/tune.js'

test('values are shown in words', () => {
  assert.equal(showValue('subrenderWorkers', 0), 'Auto')
  assert.equal(showValue('subrenderWorkers', 8), '8')
  assert.equal(showValue('beer_rr', null), 'Default')
  assert.equal(showValue('upscaler', undefined), 'Default')
  assert.equal(showValue('console', 'series-x'), 'Series X')
  assert.equal(showValue('frame_generation', '2x'), '2×')
  assert.equal(showValue('resolution', '2560x1440'), '2560×1440')
  assert.equal(showValue('resolution', 'default'), 'Auto')
  assert.equal(showValue('upscaler', 'dlss'), 'DLSS')
  assert.equal(showValue('texture_streaming_quality', 'medium'), 'Medium')
  assert.equal(showValue('vsync', true), 'On')
})

import { needsAttention } from '../src/nightshift/tune.js'

test('before Play, only real problems and NightShift warnings ask for attention', () => {
  const checks = [
    { id: 'pagefile', status: 'bad' }, { id: 'driver', status: 'warn' }, { id: 'gpu', status: 'ok' }, { id: 'memory', status: 'info' },
    { id: 'ns-refresh', status: 'warn' }, { id: 'ns-main-display', status: 'ok' },
  ]
  assert.deepEqual(needsAttention(checks).map(c => c.id), ['pagefile', 'ns-refresh'])
})

test('checks the owner chose to play with are not asked about again', () => {
  const checks = [{ id: 'pagefile', status: 'bad' }, { id: 'ns-refresh', status: 'warn' }]
  assert.deepEqual(needsAttention(checks, ['pagefile']).map(c => c.id), ['ns-refresh'])
  assert.deepEqual(needsAttention(checks, ['pagefile', 'ns-refresh']), [])
})

test('nothing known means nothing to ask', () => {
  for (const none of [[], null, undefined]) assert.deepEqual(needsAttention(none), [])
  assert.deepEqual(needsAttention([null, { id: 'x' }]), [])
})

test('the CPU profile is left alone: its Auto would switch Async Compute off on an X3D chip', () => {
  const t = tuneFor(PC, DELL)
  assert.equal('cpuProfile' in t.launch, false)
})

test('frame generation 3× or 4× chosen by the owner counts as tuned', () => {
  const t = tuneFor(PC, DELL)
  for (const mine of ['3x', '4x']) {
    assert.deepEqual(changesFor(t, t.launch, { ...t.settings, frame_generation: mine }), [])
  }
  assert.deepEqual(changesFor(t, t.launch, { ...t.settings, frame_generation: 'off' }).map(c => c.key), ['frame_generation'])
})

test('a texture cache size set by hand is a change back to Auto, shown in words', () => {
  const t = tuneFor(PC, DELL)
  const changes = changesFor(t, { ...t.launch, keptMipsMb: 2048 }, t.settings)
  assert.deepEqual(changes.map(c => [c.key, c.from, c.to]), [['keptMipsMb', 2048, null]])
  assert.equal(showValue('keptMipsMb', null), 'Auto')
  assert.equal(showValue('keptMipsMb', 2048), '2048 MB')
  assert.equal(showValue('rt', 'hardware'), 'Hardware')
})

import { tuneButton } from '../src/nightshift/tune.js'

test('the console profile is left to Tequila: switching it resets graphics settings to that console\'s preset', () => {
  assert.equal('console' in tuneFor(PC, DELL).launch, false)
})

test('the Tune button says why it cannot be pressed', () => {
  assert.deepEqual(tuneButton({ changes: 3, busy: false, canSave: true }), { label: 'Tune for this PC', disabled: false, note: '' })
  assert.deepEqual(tuneButton({ changes: 0, busy: false, canSave: true }), { label: 'Already tuned', disabled: true, note: '' })
  const busy = tuneButton({ changes: 3, busy: true, canSave: true })
  assert.equal(busy.disabled, true)
  assert.match(busy.note, /game or a shader job/)
  const nowhere = tuneButton({ changes: 3, busy: false, canSave: false })
  assert.equal(nowhere.disabled, true)
  assert.match(nowhere.note, /Data Directory/)
})
