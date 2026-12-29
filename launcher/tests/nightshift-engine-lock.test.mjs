// Release builds must prove the protected runtime trees match the reviewed baseline.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engineTrees } from './engine-lock.mjs'

test('engine and shader folders are the ones NightShift was last released with', t => {
  const now = engineTrees()
  if (!now && !process.env.CI) return t.skip('no git checkout here')
  assert.ok(now, 'Cannot verify the engine lock in CI')
  const lock = JSON.parse(readFileSync(new URL('../../docs/nightshift/engine-lock.json', import.meta.url), 'utf8'))
  assert.deepEqual(now, lock.trees, 'Protected runtime changed. Stop and review cache compatibility before release.')
})
