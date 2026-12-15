import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { buildProject, stopEsbuild } from '../src/core/build.js'
import { createProject } from '../src/core/create.js'
import { exportGame } from '../src/core/export.js'
import { readProjectConfig } from '../src/core/package.js'
import { checkTarget, projectStatus } from '../src/core/project-check.js'
import { chrome, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))

async function newGame(main) {
  const dir = join(temp('game'), 'my-game')
  await createProject({ dir, title: 'My Game' })
  if (main) writeFileSync(join(dir, 'src', 'main.js'), main)
  return dir
}

// A game that makes a tone in code the first time a cell is stepped on.
const tone = (hz) => `
let started = false
MotionPad.on('down', () => {
  if (started) return
  started = true
  const ctx = new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = ${hz}
  gain.gain.value = 0.2
  osc.connect(gain).connect(ctx.destination)
  osc.start()
})
window.__probe = () => ({ started })
MotionPad.ready()
`

test.after(() => stopEsbuild())

test('create scaffolds a project and refuses a folder that has files', async () => {
  const dir = await newGame()
  const config = await readProjectConfig(dir)
  assert.equal(config.id, 'my-game')
  assert.equal(config.title, 'My Game')
  assert.equal(config.kit, 'webgl-2d')
  assert.match(readFileSync(join(dir, '.gitignore'), 'utf8'), /^dist\/$/m)
  await assert.rejects(createProject({ dir }), /not empty/)
  await assert.rejects(createProject({ dir: join(temp('kit'), 'x'), kit: 'nope' }), /unknown kit/)
  await assert.rejects(createProject({ dir: join(temp('kit'), 'x'), id: 'Bad Id' }), /game id/)
  await assert.rejects(createProject({ dir: join(temp('kit'), 'x'), id: 'Bad Id' }), (error) => error.studioCode === 'E_ARGS' && /--id/.test(error.next) && !/doctor/.test(error.next))
})

test('build bundles into lower-case multi-file output and empties the folder first', async () => {
  const dir = await newGame("import('./lazy.js').then(m => m.hello()); MotionPad.ready()\n")
  writeFileSync(join(dir, 'src', 'lazy.js'), 'export const hello = () => { window.__probe = () => ({ lazy: true }) }\n')
  writeFileSync(join(dir, 'dist-stale.txt'), 'x')
  const config = await readProjectConfig(dir)
  await buildProject(config).then(() => buildProject(config))
  const { files } = await buildProject(config)
  assert.ok(files.includes('index.html') && files.includes('main.js'))
  const chunk = files.find(f => f.startsWith('chunks/'))
  assert.ok(chunk, files.join(', '))
  assert.equal(chunk, chunk.toLowerCase())
  assert.ok(readFileSync(join(config.distDir, 'main.js'), 'utf8').includes(chunk.split('/').pop()))
  await assert.rejects(buildProject({ ...config, build: { entries: ['src/missing.js'] } }), /build failed/)
})

test('create, build, check, export and verify round trip', { skip }, async () => {
  const dir = await newGame()
  const keyFolder = join(temp('keys'), 'k')
  const { key } = await createAuthorKey(keyFolder)
  assert.ok(key)

  const before = await projectStatus(dir, { keyFolder })
  assert.deepEqual([before.dist.exists, before.lastCheck, before.lastSignedBy, before.authorKeyPresent], [false, null, null, true])

  await buildProject(await readProjectConfig(dir))
  const checked = await checkTarget(dir, { sessionAudio: true })
  assert.deepEqual(checked.errors, [])
  assert.equal(existsSync(join(dir, '.mpstudio', 'check', 'report.json')), true)

  const lines = []
  const result = await exportGame({ projectDir: dir, keyFolder, confirm: async (s) => { lines.push(...s); return true }, log: (l) => lines.push(l) })
  assert.equal(result.ok, true, lines.join('\n'))
  assert.equal(result.path, join(dir, 'my-game.mpsg'))
  assert.match(result.sha256, /^[0-9a-f]{64}$/)
  assert.ok(lines.some(l => /1\/5 build/.test(l)) && lines.some(l => /second run/.test(l)))

  const verify = run(['verify', result.path])
  assert.equal(verify.status, 0, verify.stdout + verify.stderr)
  assert.match(verify.stdout, new RegExp(`^OK my-game 0\\.1\\.0 fingerprint ${result.fingerprint}`))
  const config = JSON.parse(await readFile(join(dir, 'game.json'), 'utf8'))
  assert.equal(config.lastSignedBy, result.fingerprint)
  const after = await projectStatus(dir, { keyFolder })
  assert.deepEqual([after.lastCheck.ok, after.lastSignedBy], [true, result.fingerprint])

  const packaged = await checkTarget(result.path, { sessionAudio: false, outDir: temp('out') })
  assert.deepEqual(packaged.errors, [])

  const other = join(temp('keys'), 'k')
  await createAuthorKey(other)
  const warned = []
  const again = await exportGame({ projectDir: dir, keyFolder: other, out: join(temp('out'), 'again.mpsg'), confirm: async () => true, log: (l) => warned.push(l) })
  assert.equal(again.ok, true)
  assert.ok(warned.some(l => /last signed by key/.test(l)))
})

test('export writes nothing when the person says no, or when the check fails', { skip }, async () => {
  const keyFolder = join(temp('keys'), 'k')
  await createAuthorKey(keyFolder)
  const declined = await newGame()
  const out = join(temp('out'), 'declined.mpsg')
  const no = await exportGame({ projectDir: declined, keyFolder, out, confirm: async () => false })
  assert.deepEqual([no.ok, no.reason], [false, 'cancelled'])
  assert.equal(existsSync(out), false)

  const broken = await newGame()
  writeFileSync(join(broken, 'public', 'index.html'), '<!doctype html><html><head><meta charset="utf-8"></head><body><script>window.x = 1</script><script type="module" src="main.js"></script></body></html>')
  const failedOut = join(temp('out'), 'failed.mpsg')
  const failed = await exportGame({ projectDir: broken, keyFolder, out: failedOut, confirm: async () => true })
  assert.equal(failed.ok, false)
  assert.ok(failed.errors.some(e => /CSP violation/.test(e)))
  assert.equal(existsSync(failedOut), false)
})

test('the whole-session sound run: a tone in code passes, one above the ceiling fails', { skip }, async () => {
  const quiet = await newGame(tone(440))
  await buildProject(await readProjectConfig(quiet))
  const ok = await checkTarget(quiet, { sessionAudio: true })
  assert.deepEqual(ok.errors, [])
  assert.ok(ok.report.session.length >= 1 && ok.report.session.every(s => s.ok), JSON.stringify(ok.report.session))

  const loud = await newGame(tone(21000))
  await buildProject(await readProjectConfig(loud))
  const bad = await checkTarget(loud, { sessionAudio: true })
  assert.ok(bad.errors.some(e => /^session sound 1: high-frequency content/.test(e)), bad.errors.join('\n'))
  const without = await checkTarget(loud, { sessionAudio: false })
  assert.deepEqual(without.errors, [], 'the plain check does not run the session measurement')
})

test('status and build through the command line', () => {
  const dir = join(temp('cli'), 'cli-game')
  const created = run(['create', dir, '--title', 'CLI Game'])
  assert.equal(created.status, 0, created.stderr)
  assert.equal(run(['create', dir]).status, 1)
  const built = run(['build', dir])
  assert.equal(built.status, 0, built.stderr)
  assert.match(built.stdout, /built 2 files/)
  const status = run(['status', dir], { MPSTUDIO_KEY_DIR: temp('nokey') })
  assert.equal(status.status, 0, status.stderr)
  assert.match(status.stdout, /CLI Game \(cli-game\) 0\.1\.0, kit webgl-2d/)
  assert.match(status.stdout, /last check: never/)
  assert.match(status.stdout, /author key: none/)
})
