import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Everything shaders and pipelines are made by or from. The launcher and the docs are not among them. */
export const ENGINE = ['apps', 'crates', 'native', 'shaders', 'third-party', '.github/native-pipelines.gz']
const root = fileURLToPath(new URL('../../', import.meta.url))

/** Git's own content ids of those folders at HEAD; null outside a git checkout. */
export function engineTrees() {
  try {
    return Object.fromEntries(ENGINE.map(path =>
      [path, execFileSync('git', ['-C', root, 'rev-parse', `HEAD:${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()]))
  } catch {
    return null
  }
}

if (process.argv.includes('--write')) {
  const trees = engineTrees()
  if (!trees) throw new Error('no git checkout here')
  const based = process.argv[process.argv.indexOf('--write') + 1] ?? 'Tequila v0.8.2'
  writeFileSync(new URL('../../docs/nightshift/engine-lock.json', import.meta.url), JSON.stringify({ basedOn: based, trees }, null, 2) + '\n')
  console.log('engine lock written for', based)
}
