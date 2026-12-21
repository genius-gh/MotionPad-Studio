import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { stopEsbuild } from '../src/core/build.js'
import { createProject, KITS } from '../src/core/create.js'
import { readProjectConfig } from '../src/core/package.js'
import { chrome, run } from './helpers.mjs'
import { addGenreTag, buildAndCheck, godotSkipReason, madeWith012, npmInstall, STUDIO_ROOT, temp } from './kit-helpers.mjs'

const skipChrome = chrome ? false : 'no system Chrome'
test.after(() => stopEsbuild())

test('every registered kit has game.json, AGENTS.md and a gitignore, and create fills in id and title', async () => {
  assert.deepEqual(Object.keys(KITS).sort(), ['godot', 'webgl-2d', 'webgl-3d'])
  for (const kit of Object.keys(KITS)) {
    const dir = join(temp(`kit-${kit}`), 'my-game')
    const made = await createProject({ dir, kit, title: 'My "Game"' })
    for (const file of ['game.json', 'AGENTS.md', '.gitignore']) assert.ok(made.files.includes(file), `${kit}: ${file}`)
    const config = await readProjectConfig(dir)
    assert.equal(config.id, 'my-game')
    assert.equal(config.title, 'My Game')
    assert.equal(config.kit, kit)
    assert.match(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), /My Game/)
    assert.ok(!made.files.some(f => readFileSync(join(dir, f)).includes('{{')), `${kit}: an unfilled {{placeholder}}`)
  }
})

test('create copies sounds byte for byte', async () => {
  const dir = join(temp('kit-bytes'), 'my-game')
  await createProject({ dir, kit: 'webgl-3d' })
  const source = new URL('../kits/webgl/starter-3d/public/assets/hit.wav', import.meta.url)
  assert.ok(readFileSync(source).equals(readFileSync(join(dir, 'public', 'assets', 'hit.wav'))))
})

test('the CLI offers every kit and names the one it does not know', () => {
  const r = run(['create', join(temp('kit-cli'), 'x'), '--kit', 'nope'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /webgl-2d, webgl-3d, godot|webgl-2d.*webgl-3d.*godot/)
})

test('webgl-2d kit: create, build, check', { skip: skipChrome }, async () => {
  const dir = join(temp('kit-2d'), 'my-game')
  await createProject({ dir, kit: 'webgl-2d' })
  addGenreTag(dir)
  const { checked } = await buildAndCheck(dir)
  assert.deepEqual(checked.errors, [])
})

test('webgl-3d kit: create, install, rule and menu tests, build, check', { skip: skipChrome }, async (t) => {
  const dir = join(temp('kit-3d'), 'my-game')
  await createProject({ dir, kit: 'webgl-3d' })
  addGenreTag(dir)
  if (!npmInstall(dir)) return t.skip('npm could not install three.js (offline?)')
  const rules = spawnSync(process.execPath, ['--test', 'test/rules.test.mjs', 'test/menu.test.mjs'], { cwd: dir, encoding: 'utf8' })
  assert.equal(rules.status, 0, rules.stdout + rules.stderr)
  const { checked } = await buildAndCheck(dir, { sessionAudio: true })
  assert.deepEqual(checked.errors, [])
  assert.ok(existsSync(join(dir, 'dist', 'main.js')))
})

// A 16-bit mono PCM WAV of a low sine (a hundredth of the rate), `seconds` long, at `rate`.
function sineWav(rate, seconds = 0.5) {
  const n = Math.round(rate * seconds)
  const buf = Buffer.alloc(44 + n * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24)
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * i) / 100) * 12000), 44 + i * 2)
  return buf
}

test('godot kit: sounds import as PCM by default, the per-file measure catches the rate and import mistakes that pass on their own', async () => {
  const dir = join(temp('kit-godot-audio'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  assert.match(readFileSync(join(dir, 'project', 'project.godot'), 'utf8'), /\[importer_defaults\]\s+wav=\{\s+"compress\/mode": 0\s+\}/)
  const script = join(dir, 'tools', 'measure_audio.mjs')
  const audio = join(dir, 'project', 'audio')
  mkdirSync(audio, { recursive: true })
  const measure = (env) => spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, MPSTUDIO_HOME: '', ...env } })
  const pcm = '[params]\ncompress/mode=0\n'
  writeFileSync(join(audio, 'good.wav'), sineWav(48000))
  writeFileSync(join(audio, 'good.wav.import'), pcm)
  let r = measure({ MPSTUDIO_HOME: STUDIO_ROOT })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  // The same script finds the core through the `mpstudio` command on the PATH.
  const bin = join(temp('kit-godot-bin'), 'bin')
  mkdirSync(bin)
  symlinkSync(join(STUDIO_ROOT, 'src', 'cli', 'mpstudio.mjs'), join(bin, 'mpstudio'))
  r = measure({ PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}` })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  writeFileSync(join(audio, 'half.wav'), sineWav(48000 / 2))
  writeFileSync(join(audio, 'half.wav.import'), pcm)
  r = measure({ MPSTUDIO_HOME: STUDIO_ROOT })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /FAIL half\.wav.*sample rate \d+ Hz; it is resampled/)
  writeFileSync(join(audio, 'half.wav'), sineWav(48000))
  writeFileSync(join(audio, 'half.wav.import'), '[params]\ncompress/mode=2\n')
  r = measure({ MPSTUDIO_HOME: STUDIO_ROOT })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /FAIL half\.wav.*compress\/mode=2/)
})

test('godot kit: the MP autoload has the pairs4 and cross2 keyboard maps and player_count()', async () => {
  const dir = join(temp('kit-godot-mp'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  const mp = readFileSync(join(dir, 'project', 'scripts', 'motionpad.gd'), 'utf8')
  assert.match(mp, /"pairs4": \{\s+1: \[0, "left"\], 2: \[0, "right"\], 3: \[1, "left"\], 6: \[1, "right"\],\s+9: \[2, "left"\], 8: \[2, "right"\], 7: \[3, "left"\], 4: \[3, "right"\]/)
  assert.match(mp, /"cross2": \{\s+1: \[0, "front"\], 7: \[0, "left"\], 3: \[0, "right"\], 9: \[0, "back"\],\s+2: \[1, "front"\], 4: \[1, "left"\], 6: \[1, "right"\], 8: \[1, "back"\]/)
  assert.match(mp, /func player_count\(\) -> int:/)
})

const noGodot = await godotSkipReason()
test('godot kit: create, build (rule tests and web export), check', { skip: skipChrome || noGodot || false, timeout: 600000 }, async () => {
  const dir = join(temp('kit-godot'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  addGenreTag(dir)
  const { built, checked } = await buildAndCheck(dir)
  assert.ok(built.files.includes('index.wasm') && built.files.includes('boot.js') && built.files.includes('licenses/godot-engine.txt'), built.files.join(', '))
  assert.deepEqual(checked.errors, [])
})

test('godot build: a failing rule test stops the build', { skip: noGodot || false, timeout: 600000 }, async () => {
  const dir = join(temp('kit-godot-fail'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  const { buildProject } = await import('../src/core/build.js')
  const config = await readProjectConfig(dir)
  const { writeFileSync } = await import('node:fs')
  writeFileSync(join(dir, 'project', 'test', 'run.gd'), 'extends SceneTree\nfunc _init() -> void:\n\tprinterr("FAIL: on purpose")\n\tquit(1)\n')
  await assert.rejects(buildProject(config), /res:\/\/test\/run\.gd failed[\s\S]*on purpose/)
  assert.equal(existsSync(join(dir, 'dist')), false)
})

test('godot build: a script that does not parse stops the build although Godot exits 0', { skip: noGodot || false, timeout: 600000 }, async () => {
  const dir = join(temp('kit-godot-parse'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  const { buildProject } = await import('../src/core/build.js')
  const config = await readProjectConfig(dir)
  const { writeFileSync } = await import('node:fs')
  writeFileSync(join(dir, 'project', 'test', 'run.gd'), 'extends SceneTree\nfunc _init() -> void:\n\tvar x = \n\tquit(0)\n')
  // The Windows build of Godot exits 1 for a script that does not parse; the macOS one exits 0 after printing the error.
  const how = process.platform === 'win32' ? 'godot exit 1' : 'godot printed a script error but exited 0'
  await assert.rejects(buildProject(config), new RegExp(`res://test/run\\.gd failed \\(${how}\\)[\\s\\S]*Parse Error`))
  assert.equal(existsSync(join(dir, 'dist')), false)
})

test('godot: a project made with Studio 0.1.2 whose menu.gd the author changed still builds after upgrade --apply, which writes the kit\'s board.gd and holds the tests of menu.gd', { skip: noGodot || false, timeout: 600000 }, async () => {
  const dir = await madeWith012('012-build-godot', 'godot')
  const menu = join(dir, 'project', 'scripts', 'menu.gd')
  const [first, ...rest] = readFileSync(menu, 'utf8').split('\n')
  writeFileSync(menu, [first, '# my own seat table', ...rest].join('\n'))
  const { applyUpgrade } = await import('../src/core/upgrade.js')
  const applied = await applyUpgrade(dir)
  // The kit's menu_test.gd tests setup_seat, which this menu.gd lacks: written, it would stop the build.
  const { buildProject } = await import('../src/core/build.js')
  const built = await buildProject(await readProjectConfig(dir))
  assert.ok(built.files.includes('index.wasm'), built.files.join(', '))
  const status = (path) => applied.files.find((f) => f.path === path).status
  // board.gd only draws what menu.gd returns, and draws this older menu.gd's as well.
  assert.deepEqual(applied.written, ['project/scripts/board.gd'])
  assert.equal(status('project/scripts/board.gd'), 'update')
  assert.equal(readFileSync(join(dir, 'project', 'scripts', 'board.gd'), 'utf8'), readFileSync(join(STUDIO_ROOT, 'kits', 'godot', 'starter', 'project', 'scripts', 'board.gd'), 'utf8'))
  for (const path of ['project/test/menu_test.gd', 'project/test/glyph_vectors.json']) assert.equal(status(path), 'held', path)
  // The menu vectors are the same in 0.1.2 and this kit, so there is nothing to hold.
  assert.equal(status('project/test/menu_vectors.json'), 'current')
})

test('godot: a project made with Studio 0.1.2 whose menu.gd the author moved still builds after upgrade --apply, which holds the tests of menu.gd', { skip: noGodot || false, timeout: 600000 }, async () => {
  const dir = await madeWith012('012-moved-godot', 'godot')
  const scripts = join(dir, 'project', 'scripts')
  mkdirSync(join(scripts, 'ui'))
  renameSync(join(scripts, 'menu.gd'), join(scripts, 'ui', 'menu.gd'))
  const { applyUpgrade } = await import('../src/core/upgrade.js')
  const applied = await applyUpgrade(dir)
  // MatMenu is found by its class_name in scripts/ui/; the kit's menu_test.gd beside that 0.1.2 menu.gd would stop the build.
  const { buildProject } = await import('../src/core/build.js')
  const built = await buildProject(await readProjectConfig(dir))
  assert.ok(built.files.includes('index.wasm'), built.files.join(', '))
  const status = (path) => applied.files.find((f) => f.path === path).status
  assert.equal(status('project/scripts/menu.gd'), 'removed')
  for (const path of ['project/test/menu_test.gd', 'project/test/glyph_vectors.json']) assert.equal(status(path), 'held', path)
  assert.deepEqual(applied.written, ['project/scripts/board.gd'])
})

test('godot build without Godot says what to install', async () => {
  const { buildProject } = await import('../src/core/build.js')
  const dir = join(temp('kit-nogodot'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  const config = await readProjectConfig(dir)
  const before = process.env.MPSTUDIO_GODOT
  process.env.MPSTUDIO_GODOT = join(dir, 'no-such-godot')
  try {
    await assert.rejects(buildProject(config), /Godot was not found.*web export templates/)
  } finally {
    if (before === undefined) delete process.env.MPSTUDIO_GODOT
    else process.env.MPSTUDIO_GODOT = before
  }
})
