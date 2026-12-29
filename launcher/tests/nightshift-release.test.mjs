import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'

const read = path => readFileSync(new URL('../../' + path, import.meta.url))

test('both release routes use the reviewed NightShift overlay', () => {
  const logo = read('docs/nightshift/art/overlay.rgba.zlib')
  const original = read('crates/larp-gpu/src/overlay/tequila_logo.rgba.zlib')
  const sha = bytes => createHash('sha256').update(bytes).digest('hex')
  assert.equal(logo.length, 63036)
  assert.equal(logo.length, original.length)
  assert.notEqual(sha(logo), sha(original))
  const sourceBuild = read('scripts/set-version.py').toString()
  assert.ok(sourceBuild.includes(sha(logo)))
  assert.ok(sourceBuild.includes(sha(original)))
  const portable = read('scripts/package-launcher.ps1').toString()
  assert.match(portable, /docs\/nightshift\/art\/overlay\.rgba\.zlib/)
  assert.match(portable, /native\/tequila_native\.dll/)
  const pixels = inflateSync(logo, { maxOutputLength: 320 * 156 * 4 })
  assert.equal(pixels.length, 320 * 156 * 4)
  assert.equal(pixels[3], 0)
  let opaque = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3]
    assert.ok(Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) <= a)
    if (a > 200) opaque++
  }
  assert.ok(opaque > 5000)
})

test('the public changelog supplies both the download and the release notes', () => {
  assert.match(read('CHANGELOG.md').toString(), /^# NightShift changelog/)
  assert.match(read('scripts/package-launcher.ps1').toString(), /'CHANGELOG\.md' = 'CHANGELOG\.md'/)
  assert.match(read('.github/workflows/release.yml').toString(), /Get-Content -Raw 'CHANGELOG\.md'/)
  assert.match(read('README.md').toString(), /Tequila v0\.8\.2/)
})
