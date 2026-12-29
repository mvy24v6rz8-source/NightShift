import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validate } from '../src/nightshift/lab.js'
import { profile } from '../src/nightshift/profiles.js'

test('published collection uses only unique public benchmark fields', () => {
  const bytes = readFileSync(new URL('../../community/benchmarks.json', import.meta.url))
  assert.ok(bytes.length <= 1048576)
  const cards = JSON.parse(bytes.toString('utf8'))
  assert.ok(Array.isArray(cards) && cards.length <= 2000)
  const seen = new Set()
  for (const card of cards) {
    assert.ok(validate(card))
    assert.notEqual(card.output, 'auto')
    assert.notEqual(card.gpu, 'other')
    assert.ok(card.seconds >= 50)
    const id = JSON.stringify(card, Object.keys(card).sort())
    assert.ok(!seen.has(id))
    seen.add(id)
  }
})
test('graphics comparison uses the same controls for each renderer option', () => {
  for (const name of ['dlss', 'fsr', 'xess']) {
    const p = profile('test-' + name)
    assert.deepEqual(p.patch, {
      upscaler: name,
      upscaler_mode: 'quality',
      ray_reconstruction: 'off',
      frame_generation: 'off',
    })
    assert.equal(p.store, 'settings')
  }
  assert.equal(profile('pace-90').patch.frameCap, '90')
  assert.throws(() => profile('pace-900'))
})
test('trigger profiles never change the speaker route, volume or logging', () => {
  for (const id of ['gentle', 'standard', 'firm']) {
    const p = profile(id)
    assert.deepEqual(Object.keys(p.patch).sort(), [
      'dsHaptics',
      'dsHapticsGainDb',
      'dsLightbar',
      'dsTriggerStrength',
      'dsTriggers',
    ])
    assert.equal(p.store, 'launch')
  }
})
