import test from 'node:test'
import assert from 'node:assert/strict'
import { latest } from '../src/nightshift/latest.js'

test('every refresh reads again, and every caller hears of its own', async () => {
  let reads = 0
  const screens = latest(async () => [`read ${++reads}`])
  assert.equal(screens.value(), undefined)
  const heard = []
  await screens.refresh().then(() => heard.push('first'))
  assert.deepEqual(screens.value(), ['read 1'])
  await screens.refresh().then(() => heard.push('second'))
  assert.deepEqual(screens.value(), ['read 2'])
  assert.deepEqual(heard, ['first', 'second'])
})

test('callers that ask while a read runs share it, and both hear', async () => {
  let reads = 0
  let release
  const screens = latest(() => new Promise(resolve => { reads++; release = () => resolve(['x']) }))
  const heard = []
  const a = screens.refresh().then(() => heard.push('a'))
  const b = screens.refresh().then(() => heard.push('b'))
  assert.equal(screens.busy(), true)
  release()
  await Promise.all([a, b])
  assert.equal(reads, 1)
  assert.deepEqual(heard, ['a', 'b'])
  assert.equal(screens.busy(), false)
})

test('a read that fails gives the fallback, and the next refresh tries again', async () => {
  let reads = 0
  const screens = latest(async () => { if (++reads === 1) throw new Error('no'); return ['ok'] }, [])
  await screens.refresh()
  assert.deepEqual(screens.value(), [])
  await screens.refresh()
  assert.deepEqual(screens.value(), ['ok'])
})
