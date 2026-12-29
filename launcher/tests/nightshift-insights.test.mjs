import test from 'node:test'
import assert from 'node:assert/strict'
import { profile, levels, issues, split } from '../src/nightshift/profiles.js'
import { readFileSync } from 'node:fs'

test('DualSense profiles opt into only their named speaker route', () => {
  for (const id of ['police', 'all', 'off']) {
    const { patch, store } = profile(id)
    assert.equal(store, 'launch')
    assert.deepEqual(patch, {
      dsTriggers: true,
      dsTriggerStrength: 'strong',
      dsLightbar: 'dynamic',
      dsHaptics: true,
      dsPs5Feel: 'on',
      dsHapticsGainDb: 0,
      dsSpeakerGainDb: 0,
      dsSpeaker: id,
    })
  }
  assert.throws(() => profile('other'))
})
test('HDR peak choices are supported and matched to the reported output', () => {
  assert.deepEqual(levels(445), [400, 500])
  assert.deepEqual(levels(null), [])
  assert.deepEqual(levels(1950), [1900, 2000])
  for (const n of levels(445)) assert.deepEqual(profile(String(n)).patch, { hdr_peak_brightness: String(n) })
  assert.throws(() => profile('445'))
})
test('frame profiles leave shader, cache, runtime and driver options alone', () => {
  for (const value of ['2x', '3x', '4x']) assert.deepEqual(profile(value).patch, { frame_generation: value })
  assert.throws(() => profile('5x'))
})
test('conflicts catch peak mismatch and controller mixer without changing inputs', () => {
  const s = Object.freeze({ hdr: 'on', hdr_peak_brightness: '2000' })
  assert.equal(issues(s, { dsSpeaker: 'police', dsHaptics: false }, { active: true, peak: 445 }).length, 2)
  assert.equal(issues(s, {}, { active: false }).length, 1)
  assert.equal(issues({ hdr: 'on', hdr_peak_brightness: '400' }, {}, { active: true, peak: 445 }).length, 0)
})
test('missing frame types never create a fake measured split', () => {
  assert.deepEqual(split({ rendered: 50, generated: 100 }).slice(0, 2), [50, 100])
  assert.match(split({ engineFps: 40, fps: 150, seconds: 60, fg: 4 })[2], /Estimated/)
  for (const c of [
    { fps: 140, fg: 4 },
    { engineFps: 80, fps: 40, seconds: 60, fg: 2 },
    { engineFps: 30, fps: 90, seconds: 5, fg: 3 },
  ])
    assert.equal(split(c)[1], null)
})
test('reference contains the complete frozen NightShift shader pack', () => {
  const lines = readFileSync(new URL('../../docs/nightshift/shader-files.sha256', import.meta.url), 'utf8')
    .trim()
    .split(/\r?\n/)
  assert.equal(lines.length, 486)
  assert.equal(new Set(lines.map((l) => l.slice(66))).size, 486)
  for (const line of lines) assert.match(line, /^[a-f0-9]{64}  [\w./-]+$/)
})
