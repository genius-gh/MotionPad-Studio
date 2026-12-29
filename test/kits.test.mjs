import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { godotBinary } from '../src/core/build-godot.js'
import { buildProject, stopEsbuild } from '../src/core/build.js'
import { createProject, KITS } from '../src/core/create.js'
import { devManifest, readProjectConfig } from '../src/core/package.js'
import { projectSource } from '../src/core/server.js'
import { startChrome, startSite, visit } from './attract-host.mjs'
import { chrome, run } from './helpers.mjs'
import { playWithHostCaptain } from './host-captain.mjs'
import { addGenreTag, buildAndCheck, godotSkipReason, madeWith, madeWith012, nodeTest, npmInstall, STUDIO_ROOT, temp } from './kit-helpers.mjs'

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
  const { checked } = await buildAndCheck(dir, { sessionAudio: true })
  assert.deepEqual(checked.errors, [])
  // The one kit with no sound gets one line about it, not one for each way of looking.
  assert.deepEqual(checked.report.notes.map(n => n.split(':')[0]).filter(n => n !== 'the game showed itself'), ['no sound'])
  assert.deepEqual(checked.findings.filter(f => /^W_(PAGE|STEPS|HOST)/.test(f.code)), [])
})

test('webgl-3d kit: create, install, rule and menu tests, build, check, and the captain a host names', { skip: skipChrome }, async (t) => {
  const dir = join(temp('kit-3d'), 'my-game')
  await createProject({ dir, kit: 'webgl-3d' })
  addGenreTag(dir)
  if (!npmInstall(dir)) return t.skip('npm could not install three.js (offline?)')
  const rules = nodeTest(['test/rules.test.mjs', 'test/menu.test.mjs'], { cwd: dir })
  assert.equal(rules.status, 0, rules.stdout + rules.stderr)
  const { checked } = await buildAndCheck(dir, { sessionAudio: true })
  assert.deepEqual(checked.errors, [])
  assert.ok(existsSync(join(dir, 'dist', 'main.js')))
  await playWithHostCaptain(dir)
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

/** The pixels of a PNG as Chrome writes it (8 bits a channel, not interlaced): { width, height, at(x, y) }. */
function pixelsOf(png) {
  const [width, height, channels] = [png.readUInt32BE(16), png.readUInt32BE(20), { 2: 3, 6: 4 }[png[25]]]
  assert.deepEqual([png[24], png[28], channels > 0], [8, 0, true])
  const data = []
  for (let i = 8; i < png.length; i += 12 + png.readUInt32BE(i)) if (png.toString('latin1', i + 4, i + 8) === 'IDAT') data.push(png.subarray(i + 8, i + 8 + png.readUInt32BE(i)))
  const raw = inflateSync(Buffer.concat(data))
  const stride = width * channels
  const out = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels] : 0
      const b = y ? out[(y - 1) * stride + x] : 0
      const c = x >= channels && y ? out[(y - 1) * stride + x - channels] : 0
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)]
      const add = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]
      out[y * stride + x] = raw[y * (stride + 1) + 1 + x] + add
    }
  }
  return { width, height, at: (x, y) => [...out.subarray(y * stride + x * channels, y * stride + x * channels + 3)] }
}

/** The kit's title page on a screen of any shape: its two options in the middle, the hint bar from edge to edge along the bottom. */
function assertCentred(png, size) {
  const { width, height, at } = pixelsOf(png)
  const far = (p, q) => p.reduce((sum, v, i) => sum + Math.abs(v - q[i]), 0)
  const ground = at(2, 2)
  // An option's box is lighter than the ground and wider than anything else in the upper two thirds.
  let widest = null
  for (let y = 0; y < height * 0.66; y++) {
    const lit = Array.from({ length: width }, (_, x) => x).filter(x => far(at(x, y), ground) > 24)
    if (lit.length && (!widest || lit.at(-1) - lit[0] > widest.right - widest.left)) widest = { left: lit[0], right: lit.at(-1) }
  }
  assert.ok(widest && Math.abs(widest.left - (width - 1 - widest.right)) <= 3, `${size}: the options go from ${widest?.left} to ${widest?.right} of ${width}`)
  const [left, middle, right] = [3, Math.round(width / 2) - 3, width - 4].map(x => at(x, height - 4))
  assert.ok(far(left, right) < 6 && far(left, middle) < 6 && far(left, ground) > 6, `${size}: the hint bar is ${left}, ${middle}, ${right} on ${ground}`)
}

/** Starts a Godot project without a window: an export does not notice a call to a function that is not there. */
function startsWithoutErrors(dir) {
  const r = spawnSync(godotBinary(), ['--headless', '--path', join(dir, 'project'), '--quit-after', '5'], { encoding: 'utf8', timeout: 120000 })
  assert.doesNotMatch(r.stdout + r.stderr, /SCRIPT ERROR/)
}

test('godot kit: create, build (rule tests and web export), check, and the captain a host names', { skip: skipChrome || noGodot || false, timeout: 600000 }, async () => {
  const dir = join(temp('kit-godot'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  addGenreTag(dir)
  const { built, checked } = await buildAndCheck(dir)
  assert.ok(built.files.includes('index.wasm') && built.files.includes('boot.js') && built.files.includes('licenses/godot-engine.txt'), built.files.join(', '))
  assert.deepEqual(checked.errors, [])
  for (const { width, height, screenshot } of checked.report.screens) assertCentred(readFileSync(screenshot), `${width}x${height}`)
  await playWithHostCaptain(dir)
})

test('godot kit: the engine\'s sound worklets stay as they are, and with build.fewerSoundMessages send far fewer messages and play the same', { skip: noGodot || false, timeout: 600000 }, async () => {
  const { buildProject } = await import('../src/core/build.js')
  const dir = join(temp('kit-godot-messages'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  const worklets = ['index.audio.worklet.js', 'index.audio.position.worklet.js']
  // With it a test run inside a test runs nothing and exits 0.
  const { NODE_TEST_CONTEXT, ...env } = process.env
  const built = async (more) => {
    writeFileSync(file, JSON.stringify({ ...config, build: { ...config.build, ...more } }))
    const { warnings } = await buildProject(await readProjectConfig(dir))
    // The tests pedal-pals has for its own two worklets.
    const tests = spawnSync(process.execPath, ['--test', join(STUDIO_ROOT, 'examples', 'pedal-pals', 'test', 'audio-worklets.test.mjs')], { encoding: 'utf8', env: { ...env, WORKLETS: join(dir, 'dist') } })
    return { warnings: warnings.filter(w => /sound|fewerSoundMessages/.test(w)), texts: worklets.map(name => readFileSync(join(dir, 'dist', name), 'utf8')), tests }
  }
  const usual = await built({})
  assert.ok(usual.texts.every(text => !/reportAt|this\.played/.test(text)))
  assert.deepEqual([...usual.tests.stdout.matchAll(/^✖ (.*?) \(/gm)].map(m => m[1]).filter((name, i, all) => all.indexOf(name) === i), ['a playing sound reports its position about ten times a second, not once per audio block', 'the mixer asks for more every fourth block, not every block'])
  const fewer = await built({ fewerSoundMessages: true })
  assert.deepEqual(fewer.warnings, [])
  assert.equal(fewer.tests.status, 0, fewer.tests.stdout)
  assert.ok(fewer.texts.every(text => /Permission is hereby granted/.test(text)), 'the licence of the changed files stays in them')
})

// The engine asks for the focus when it starts, and Chrome says that a frame of another site may not have it.
const FOCUS = /focus-without-user-activation/

/** The files a Godot game keeps in the browser under user://. */
const USER_FILES = `new Promise((ok, no) => {
  const open = indexedDB.open('/userfs')
  open.onerror = () => no(open.error)
  open.onsuccess = () => {
    if (!open.result.objectStoreNames.contains('FILE_DATA')) return ok([])
    const keys = open.result.transaction('FILE_DATA').objectStore('FILE_DATA').getAllKeys()
    keys.onsuccess = () => ok(keys.result)
  }
})`

/** Plays the built kit in the frame of another site: by itself for a minute, which is four rounds, then as a player gets it. */
async function showsItself(dir) {
  assert.equal(JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8')).attract, true)
  const config = await readProjectConfig(dir)
  await buildProject(config)
  const served = await startSite({ source: projectSource(config), manifest: JSON.parse(await devManifest(config)), entry: config.entry })
  const browser = await startChrome()
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
  try {
    const visitor = await visit(browser, served)
    const probe = () => visitor.game('window.__probe?.() ?? {}')
    await visitor.show()
    // From the first moment on: a title that the page's player steps away from is seen as well.
    const seen = new Set()
    let score = 0
    let best = 0
    let rounds = 0
    for (const end = Date.now() + 120000; rounds < 4 && Date.now() < end; await wait(100)) {
      const now = await probe()
      if (now.state !== undefined && now.state !== 'loading') seen.add(now.state)
      best = Math.max(best, now.score ?? 0)
      if (now.score < score) rounds++
      score = now.score
    }
    assert.deepEqual([rounds, [...seen]], [4, ['play']], 'round after round, and no menu before them or between them')
    assert.ok(best >= 10, `${best} steps that counted in a round of 15 s`)
    assert.deepEqual((await visitor.site('heard')).map(({ data, ours }) => [data.state, ours]), [['playing', true]])
    const { sound, focus, touched } = await visitor.game('({ sound: (window.__contexts ?? []).map(c => c.state), focus: document.hasFocus(), touched: navigator.userActivation.hasBeenActive })')
    assert.deepEqual([sound.filter((state) => state !== 'suspended'), focus, touched], [[], false, false])
    if (config.kit === 'godot') assert.deepEqual((await visitor.game(USER_FILES)).filter((name) => name.endsWith('.cfg')), [], 'no record is kept')

    served.shown = false
    await visitor.show()
    for (const end = Date.now() + 60000; (await probe()).state !== 'title' && Date.now() < end;) await wait(100)
    await wait(1000)
    const title = await probe()
    assert.deepEqual([title.state, title.score], ['title', 0], 'a player finds the title, and it waits')
    const list = (now) => (typeof now.next === 'string' ? JSON.parse(now.next) : now.next)
    assert.deepEqual(list(title), [{ player: 0, key: '2' }])
    await visitor.game(`for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, { key: 'w', code: 'KeyW', bubbles: true }))`)
    await wait(1000)
    const play = await probe()
    assert.equal(play.state, 'play')
    assert.deepEqual(Object.keys(list(play)[0]), [config.kit === 'webgl-2d' ? 'player' : 'cell'])
    assert.deepEqual(visitor.errors.filter((line) => !FOCUS.test(line)), [])
  } finally {
    await browser.close()
    await served.close()
  }
}

describe('every kit shows itself on a web site, without sound and focus, and a player still gets the title', { concurrency: 3, skip: skipChrome }, () => {
  for (const kit of Object.keys(KITS)) {
    test(kit, { skip: (kit === 'godot' && noGodot) || false, timeout: 900000 }, async (t) => {
      const dir = join(temp(`kit-attract-${kit}`), 'my-game')
      await createProject({ dir, kit })
      if (kit === 'webgl-3d' && !npmInstall(dir)) return t.skip('npm could not install three.js (offline?)')
      await showsItself(dir)
    })
  }
})

// The board with a menu that says the captain has just changed and has none, as an author's own menu.gd may.
const NOBODY_TO_ANNOUNCE = `extends SceneTree

class Spy extends MatMenu:
	var asked: Array[int] = []
	func marker(p: int) -> Dictionary:
		asked.append(p)
		return super(p)
	func changed() -> bool:
		return true

func _init() -> void:
	_run()

func _run() -> void:
	await process_frame
	var board: Node2D = load("res://main.tscn").instantiate()
	root.add_child(board)
	await process_frame
	var spy := Spy.new([["left", "right"], ["left", "right"]], ["normal", "short"])
	board._menu = spy
	board._page = "title"
	for i in 5:
		await process_frame
	print("asked for ", spy.asked)
	quit(1 if spy.asked.is_empty() or spy.asked.has(-1) else 0)
`
test('godot kit: the board announces no captain when there is none, however soon after a change', { skip: noGodot || false, timeout: 600000 }, async () => {
  const dir = join(temp('kit-godot-nobody'), 'my-game')
  await createProject({ dir, kit: 'godot' })
  const godot = (...args) => spawnSync(godotBinary(), ['--headless', '--path', join(dir, 'project'), ...args], { encoding: 'utf8', timeout: 300000 })
  godot('--import')
  writeFileSync(join(dir, 'project', 'test', 'nobody.gd'), NOBODY_TO_ANNOUNCE)
  const r = godot('--script', 'res://test/nobody.gd')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.doesNotMatch(r.stdout + r.stderr, /SCRIPT ERROR/)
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
  // Godot on Windows and Linux exits 1 for a script that does not parse; on macOS it exits 0 after printing the error.
  const how = process.platform === 'darwin' ? 'godot printed a script error but exited 0' : 'godot exit 1'
  await assert.rejects(buildProject(config), new RegExp(`res://test/run\\.gd failed \\(${how}\\)[\\s\\S]*Parse Error`))
  assert.equal(existsSync(join(dir, 'dist')), false)
})

test('godot: a project made with Studio 0.1.2 whose menu.gd the author changed still builds after upgrade --apply, which holds the kit\'s board.gd and the tests of menu.gd', { skip: noGodot || false, timeout: 600000 }, async () => {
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
  startsWithoutErrors(dir)
  const status = (path) => applied.files.find((f) => f.path === path).status
  // The kit's board.gd calls host_captain, which this menu.gd lacks as well; motionpad.gd runs with the older board.gd.
  assert.deepEqual(applied.written, ['project/scripts/motionpad.gd', 'shell/boot.js'])
  for (const path of ['project/scripts/board.gd', 'project/test/menu_test.gd', 'project/test/glyph_vectors.json', 'project/test/menu_vectors.json']) assert.equal(status(path), 'held', path)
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
  startsWithoutErrors(dir)
  const status = (path) => applied.files.find((f) => f.path === path).status
  assert.equal(status('project/scripts/menu.gd'), 'removed')
  for (const path of ['project/scripts/board.gd', 'project/test/menu_test.gd', 'project/test/glyph_vectors.json', 'project/test/menu_vectors.json']) assert.equal(status(path), 'held', path)
  assert.deepEqual(applied.written, ['project/scripts/motionpad.gd', 'shell/boot.js'])
})

test('godot: a project made with Studio 0.2.0 whose board.gd the author changed builds after upgrade --apply with the kit\'s new menu.gd and motionpad.gd beside it; one whose motionpad.gd they changed builds with the older board.gd', { skip: noGodot || false, timeout: 600000 }, async () => {
  const { applyUpgrade } = await import('../src/core/upgrade.js')
  const { buildProject } = await import('../src/core/build.js')
  const rest = ['project/scripts/menu.gd', 'project/test/menu_test.gd', 'project/test/menu_vectors.json', 'shell/boot.js']
  for (const [mine, written] of [['board.gd', ['project/scripts/menu.gd', 'project/scripts/motionpad.gd', ...rest.slice(1)]], ['motionpad.gd', rest]]) {
    const dir = await madeWith('0.2.0', `020-build-${mine}`, 'godot')
    const file = join(dir, 'project', 'scripts', mine)
    writeFileSync(file, `${readFileSync(file, 'utf8')}\n\n# my own line\n`)
    assert.deepEqual((await applyUpgrade(dir)).written, written, mine)
    const built = await buildProject(await readProjectConfig(dir))
    assert.ok(built.files.includes('index.wasm'), built.files.join(', '))
    startsWithoutErrors(dir)
  }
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
