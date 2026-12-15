// Runs the Studio's whole export pipeline (build, check with the session sound measurement, sign,
// read back) on a COPY of this project with a throwaway key, then `verify`s the result.
// It never touches your real author key: the person exports their own game with `mpstudio export`.
//
// Usage: node tools/export-test.mjs <work-dir> [out.mpsg]
//   <work-dir> must be empty or new; the copy and the throwaway key live there.
import { cp, mkdir, readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuthorKey } from '../../../src/core/authorkey.js'
import { exportGame } from '../../../src/core/export.js'

const here = dirname(fileURLToPath(import.meta.url))
const studio = resolve(here, '..', '..', '..')
const work = resolve(process.argv[2] ?? '')
if (!process.argv[2]) throw new Error('usage: node tools/export-test.mjs <work-dir> [out.mpsg]')
await mkdir(work, { recursive: true })
if ((await readdir(work)).length) throw new Error(`${work} is not empty`)
const copy = join(work, 'game')
await cp(resolve(here, '..'), copy, {
  recursive: true,
  filter: (src) => !/[\\/](dist|\.mpstudio|\.godot|node_modules)([\\/]|$)/.test(src) && !src.endsWith('.mpsg'),
})
const keyFolder = join(work, 'throwaway-key')
await createAuthorKey(keyFolder)
const out = resolve(process.argv[3] ?? join(work, 'pedal-pals.mpsg'))
const lines = []
const result = await exportGame({ projectDir: copy, keyFolder, out, confirm: async (s) => { lines.push(...s); return true }, log: (l) => { lines.push(l); console.log(l) } })
if (!result.ok) {
  console.error(`export failed: ${result.reason}\n${(result.errors ?? []).join('\n')}`)
  process.exit(1)
}
console.log(`written ${result.path} (${result.size} bytes)`)
const verify = spawnSync(process.execPath, [join(studio, 'src', 'cli', 'mpstudio.mjs'), 'verify', result.path], { encoding: 'utf8' })
console.log(verify.stdout.trim())
process.exit(verify.status ?? 1)
