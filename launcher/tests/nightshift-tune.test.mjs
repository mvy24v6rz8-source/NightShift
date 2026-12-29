import test from 'node:test'
import assert from 'node:assert/strict'
import { tuneFor, changesFor, undoFrom, LABELS } from '../src/nightshift/tune.js'

const PC = { gpu: 'NVIDIA GeForce RTX 5070', vramBytes: 12227 * 2 ** 20, logicalCores: 16,
  ramBytes: 32 * 2 ** 30, cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor', hybrid: false, x3d: true, logicalCores: 16 } }
const DELL = { width: 2560, height: 1440, refreshHz: 240 }

test('the target PC gets the approved starting profile', () => {
  const t = tuneFor(PC, DELL)
  assert.equal(t.matched, true)
  assert.deepEqual(t.launch, { console: 'series-x', resolution: '2560x1440', frameCap: 'auto',
    subrenderWorkers: 0, cpuProfile: 'auto' })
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
