import test from 'node:test'
import assert from 'node:assert/strict'
import { hardware, presets, makeCard, ranking, validate, matches, suggest } from '../src/nightshift/lab.js'
import { profile } from '../src/nightshift/profiles.js'
const settings = { frame_generation: '4x', upscaler: 'dlss' }
const m = hardware('NVIDIA GeForce RTX 5070 Ti', '2560x1440', settings)
const run = (id, low) =>
  makeCard(m, profile(id).patch, { fps: 125, one: low, seconds: 60, stutters: 4, rendered: null })
test('five preset previews only touch scale and texture streaming', () => {
  assert.equal(Object.keys(presets).length, 5)
  for (const id of Object.keys(presets)) {
    assert.deepEqual(Object.keys(profile(id).patch).sort(), ['texture_streaming_quality', 'upscaler_mode'])
    assert.equal(run(id, 40).preset, id)
  }
})
test('no paths or names in cards, explicit measured frames only', () => {
  assert.equal(m.gpu, 'RTX5070TI')
  assert.equal(hardware('secret', 'private', {}).gpu, 'other')
  const x = run('light', 43)
  assert.equal(x.rendered, null)
  assert.equal(validate({ ...x, log: 'hidden' }), null)
  for (const patch of [
    { gpu: '<script>' },
    { preset: 'constructor' },
    { fps: Infinity },
    { seconds: 4 },
    { low: 200 },
    { rendered: 155 },
    { stutters: -1 },
  ]) {
    assert.equal(validate({ ...x, ...patch }), null)
  }
})
test('avoid matching automatic output, missing device or differing frame generation', () => {
  const c = run('console', 38)
  assert.equal(matches([c], m).length, 1)
  for (const patch of [
    { output: 'auto' },
    { gpu: 'other' },
    { frames: '2x' },
    { scaler: 'fsr' },
    { output: '1920x1080' },
  ]) {
    assert.equal(matches([c], { ...m, ...patch }).length, 0)
  }
})
test('require repeated measurements and rank by median 1% lows', () => {
  const a = [run('speed', 42), run('speed', 54), run('balanced', 51)]
  assert.equal(suggest(0, [], a)[0], 'console')
  a.push(run('balanced', 49))
  assert.equal(ranking(a)[0].low, 50)
  assert.equal(suggest(0, [], a)[0], 'balanced')
  assert.equal(suggest(6 * 2 ** 30, [], a)[0], 'light')
  assert.equal(
    suggest(
      0,
      [
        { end: 'closed', memory: { pressure: true } },
        { end: 'closed', memory: { pressure: true } },
      ],
      a,
    )[0],
    'light',
  )
})
test('one abnormal session never trains the low FPS recommendation', () => {
  assert.equal(
    suggest(
      0,
      [
        { end: 'crash', fps: 13 },
        { end: 'closed', fps: 24 },
      ],
      [],
    )[0],
    'console',
  )
  assert.equal(
    suggest(
      0,
      [
        { end: 'closed', fps: 27 },
        { end: 'closed', fps: 24 },
      ],
      [],
    )[0],
    'speed',
  )
})
