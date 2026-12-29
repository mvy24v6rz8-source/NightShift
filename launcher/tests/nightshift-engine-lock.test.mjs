// NightShift never changes the engine or the shaders: only a merged Tequila release may. This test fails when
// those folders differ from docs/nightshift/engine-lock.json, so a change is never shipped unnoticed. After a
// deliberate change (an official Tequila release merged in), run `node launcher/tests/engine-lock.mjs --write`
// and tell the owner whether that release prepares shaders again.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engineTrees } from './engine-lock.mjs'

test('engine and shader folders are the ones NightShift was last released with', t => {
  const now = engineTrees()
  if (!now) return t.skip('no git checkout here')
  const lock = JSON.parse(readFileSync(new URL('../../docs/nightshift/engine-lock.json', import.meta.url), 'utf8'))
  assert.deepEqual(now, lock.trees, 'Engine or shader files changed. If Tequila was merged in, update the lock and warn the owner.')
})
