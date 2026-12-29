import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BASED_ON } from '../src/nightshift/tune.js'
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8')

test('launcher is named NightShift with its own identifier', () => {
  const conf = JSON.parse(read('../src-tauri/tauri.conf.json'))
  assert.equal(conf.productName, 'NightShift')
  assert.equal(conf.identifier, 'app.nightshift.launcher')
  assert.equal(conf.app.windows[0].title, 'NightShift')
  assert.equal(JSON.parse(read('../package.json')).version, conf.version)
})

test('the Tequila base is named', () => {
  assert.equal(BASED_ON, 'Tequila v0.8.2')
})

test('release build pins the updater to the repository that builds it', () => {
  const yml = read('../../.github/workflows/release.yml')
  assert.match(yml, /TEQUILA_UPDATE_REPO:\s*\$\{\{\s*github\.repository\s*\}\}/)
})

test('license and attribution are kept', () => {
  assert.match(read('../../LICENSE'), /GNU GENERAL PUBLIC LICENSE/)
  assert.ok(read('../../ATTRIBUTION.md').length > 0)
})

test('About, the update banner and the release notes say NightShift', () => {
  const main = read('../src/main.ts')
  assert.doesNotMatch(main, /Tequila v\$\{esc\(boot\?\.appVersion/)
  assert.match(main, /NightShift v\$\{esc\(boot\?\.appVersion \|\| packageVersion\)\}/)
  assert.match(main, /https:\/\/github\.com\/recompdev\/tequila/)
  assert.doesNotMatch(main, /TEQUILA v\$\{(esc\()?updateInfo\.latestVersion/)
  assert.doesNotMatch(main, /TEQUILA v\$\{info\.currentVersion\} is up to date/)
  const yml = read('../../.github/workflows/release.yml')
  assert.match(yml, /docs\/nightshift\/CHANGELOG\.md/)
})

test("NightShift's changelog has a section the release step can find", () => {
  const log = read('../../docs/nightshift/CHANGELOG.md')
  assert.match(log, /^## 1\.0\.0\b/m)
})
