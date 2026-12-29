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

test('every build uses only NightShift stable releases', () => {
  const updater = read('../src-tauri/src/updater.rs').split('#[cfg(test)]')[0]
  assert.ok(updater.includes('pub const REPO: &str = "mvy24v6rz8-source/NightShift";'))
  assert.doesNotMatch(updater, /recompdev|Ememas07|DEV_REPO|TEQUILA_UPDATE_REPO|gtahub|allow_dev_updates/)
  assert.doesNotMatch(read('../src/controls.ts'), /allowDevUpdates/)
  assert.doesNotMatch(read('../src-tauri/src/main.rs'), /allow_dev_updates/)
  assert.match(read('../../.github/workflows/release.yml'), /npm test/)
})

test('launcher version matches the latest NightShift notes', () => {
  const version = JSON.parse(read('../package.json')).version
  assert.equal(read('../../CHANGELOG.md').match(/^## ([0-9.]+)/m)[1], version)
  assert.ok(read('../src-tauri/Cargo.toml').includes('version = "' + version + '"'))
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
  assert.match(yml, /CHANGELOG\.md/)
})

test("NightShift's changelog has a section the release step can find", () => {
  const log = read('../../CHANGELOG.md')
  assert.match(log, /^## 1\.0\.0\b/m)
})

test('the launcher shows NightShift, except where it really means Tequila', () => {
  // Importing a Tequila profile, the credits and the engine's own log lines keep the name.
  const keeps = /Tequila runtime|Import|import |[Pp]revious|older|Pick TEQUILA|TEQUILA detected|app\.tequila|'Tequila',|fork of Tequila|original Tequila developers|TequilaI|refreshTequila|renderTequila|open-tequila|tequila-browse/
  const shown = read('../src/main.ts').split('\n').filter(line =>
    /\b(TEQUILA|Tequila)\b(?![_-])/.test(line) && !keeps.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line))
  assert.deepEqual(shown, [])
  assert.match(read('../index.html'), /<title>NightShift<\/title>/)
})

test('the logo is NightShift\'s own, and the intro shows it still', () => {
  assert.match(read('../src/main.ts'), /from '\.\/assets\/nightshift-logo\.png'/)
  assert.ok(readFileSync(new URL('../src/assets/nightshift-logo.png', import.meta.url)).length > 10_000)
  assert.match(read('../src/splash.ts'), /const NIGHTSHIFT_STILL: boolean = true/)
})

test('the launcher ships as NightShift.exe, and under the old name for launchers of 1.0', () => {
  const pack = read('../../scripts/build-release.ps1')
  assert.match(pack, /\$rootFiles = @\('tequila\.exe', 'tequila-launcher\.exe', 'NightShift\.exe'/)
  assert.match(pack, /\$entryNames = @\('tequila\.exe', 'tequila-launcher\.exe', 'NightShift\.exe'\)/)
  const updater = read('../src-tauri/src/updater.rs')
  assert.match(updater, /"tequila\.exe" \| "NightShift\.exe" \| "tequila-launcher\.exe"/)
  assert.match(updater, /install_dir\.join\("NightShift\.exe"\)/)
  assert.match(read('../src-tauri/src/config.rs'), /eq_ignore_ascii_case\("nightshift\.exe"\)/)
})

test('NightShift uses the branded runtime and accepts previous installations', () => {
  const updater = read('../src-tauri/src/updater.rs')
  assert.ok(updater.includes('pub const ASSET_NAME: &str = "NightShift-win64.zip"'))
  assert.ok(updater.includes('"tequila.exe", "NightShift-Runtime.exe"'))
  assert.ok(read('../src/controls.ts').includes('NightShift-Runtime.exe'))
})
