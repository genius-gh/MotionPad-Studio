// Games that show themselves on a web site, in a real browser: the runtime and the page's own player
// (contracts/motionpad-web/) in a sandboxed frame of another site that may not start sound and never has
// the focus. The moments, to the millisecond, are in attract.test.mjs.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { NO_NEXT_MS, readAttract, STILL_MS } from '../src/core/attract.js'
import { buildProject, stopEsbuild } from '../src/core/build.js'
import { closeBrowser, demonstrate, holdings, launchBrowser, watchPage } from '../src/core/check.js'
import { generateKey } from '../src/core/keys.js'
import { buildPackage, collectPackage, devManifest, readProjectConfig } from '../src/core/package.js'
import { projectSource, startGameServer } from '../src/core/server.js'
import { startChrome, startSite, visit } from './attract-host.mjs'
import { chrome, countedBrowser, run } from './helpers.mjs'
import { copyExample, godotSkipReason, npmInstall } from './kit-helpers.mjs'
import { showGame } from './video-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const noGodot = await godotSkipReason()
const PLAYING = { motionpad: 'attract', v: 1, state: 'playing' }
const STUCK = { ...PLAYING, state: 'stuck' }
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

let browser
test.before(async () => { if (!skip) browser = await startChrome() })
test.after(async () => { await browser?.close(); await stopEsbuild() })

/** A game of one page and one script. */
const small = (js) => ({
  source: async (path) => ({
    'index.html': Buffer.from('<!doctype html><html><head><meta charset="utf-8"><title>g</title></head><body><script src="main.js"></script></body></html>'),
    'main.js': Buffer.from(js),
  })[path] ?? null,
})

/** Opens the game on the site and hands it over; `visitor` is visit's (attract-host.mjs). */
async function onSite(game, use) {
  const served = await startSite(game)
  const visitor = await visit(browser, served)
  try {
    await use(visitor, served)
  } finally {
    await visitor.close()
    await served.close()
  }
}

/** The frame is what a site gives a demonstration; Chrome says so itself. */
async function assertAlone(visitor) {
  const now = await visitor.game('({ sound: (window.__contexts ?? []).map(c => c.state), focus: document.hasFocus(), touched: navigator.userActivation.hasBeenActive })')
  assert.deepEqual([now.sound.filter(state => state !== 'suspended'), now.focus, now.touched], [[], false, false])
  return now
}

const AIM = `
  const audio = new AudioContext()
  let state = 'title', score = 0, lit = 4
  window.before = { best: localStorage.getItem('best'), course: sessionStorage.course ?? null, left: localStorage.length, kept: MotionPad.storage.available }
  MotionPad.setRoute('menu')
  MotionPad.on('down', (e) => {
    if (state === 'title') { state = 'play'; MotionPad.setRoute('game') }
    else if (e.cell === lit) { score++; lit = [1, 2, 3, 4, 6, 7, 8, 9][(score * 3) % 8]; localStorage.setItem('best', score); sessionStorage.course = 'rock' }
  })
  window.__probe = () => ({ state, score, next: [{ cell: lit }] })
  MotionPad.ready()`

describe('a game that shows itself in the frame of another site', { concurrency: 3, skip }, () => {
  test('the site hears `playing` once from its own frame, with no sound, no focus and nobody touching the page', async () => {
    await onSite(small(AIM), async (visitor, served) => {
      await visitor.show()
      const heard = await visitor.hears(states => states.length > 0, 20000)
      assert.deepEqual(heard.map(({ at, ...rest }) => rest), [{ data: PLAYING, origin: served.game, ours: true }])
      await pause(STILL_MS + 1000)
      assert.deepEqual((await visitor.site('heard')).map(({ data }) => data), [PLAYING])
      const { sound } = await assertAlone(visitor)
      assert.deepEqual(sound, ['suspended'])
      assert.ok(await visitor.game('__probe().score') > 5)
      assert.deepEqual(visitor.errors, [])
    })
  })

  test('a site that is not the one the boot names hears nothing, and the game shows itself all the same', async () => {
    await onSite(small(AIM), async (visitor, served) => {
      served.told = 'https://plaza.example.com'
      await visitor.show()
      for (let i = 0; i < 100 && !(await visitor.game('window.__mpAttract?.playing')); i++) await pause(100)
      await pause(500)
      assert.ok(await visitor.game('window.__mpAttract.playing') > 0)
      assert.deepEqual(await visitor.site('heard'), [])
    })
  })

  test('what a player saved is neither read nor changed', async () => {
    await onSite(small(AIM), async (visitor, served) => {
      const before = () => visitor.game('before')
      served.shown = false
      await visitor.show()
      assert.deepEqual(await visitor.game(`localStorage.setItem('best', 77); sessionStorage.course = 'ice'; [MotionPad.attract, typeof window.__mpAttract]`), [false, 'undefined'])
      served.shown = true
      await visitor.show()
      assert.deepEqual(await before(), { best: null, course: null, left: 0, kept: false })
      await visitor.hears(states => states.length > 0, 20000)
      for (let i = 0; i < 100 && !(await visitor.game('__probe().score')); i++) await pause(100)
      assert.deepEqual(await visitor.game(`[localStorage.best === String(__probe().score), sessionStorage.course]`), [true, 'rock'], 'it can save and read as ever')
      assert.equal(await visitor.game(`MotionPad.storage.set('best', 1).then(() => 'kept', (error) => error.name)`), 'Unavailable')
      served.shown = false
      await visitor.show()
      assert.deepEqual(await before(), { best: '77', course: 'ice', left: 1, kept: false })
      assert.deepEqual(visitor.errors, [])
    })
  })

  test('a page on which nothing moves: `stuck`, 8 s after its first list', async () => {
    await onSite(small(`window.__probe = () => ({ state: 'play', score: 0, next: [{ cell: 4 }] }); MotionPad.ready()`), async (visitor) => {
      await visitor.show()
      const heard = await visitor.hears(states => states.length > 0, STILL_MS + 20000)
      assert.deepEqual(heard.map(({ data }) => data), [STUCK])
      const { stuck, why, steps } = await visitor.game('window.__mpAttract')
      assert.ok(stuck >= STILL_MS && stuck < STILL_MS + 5000, `${stuck}`)
      assert.ok(why === 'no-change' && steps > 5)
      await pause(1000)
      assert.equal(await visitor.game('window.__mpAttract.steps'), steps, 'nobody steps any more')
    })
  })

  test('a game that never names a step: `stuck`, 20 s after its load event', async () => {
    await onSite(small(`let n = 0; window.__probe = () => ({ state: 'play', score: n++ }); MotionPad.ready()`), async (visitor) => {
      await visitor.show()
      const heard = await visitor.hears(states => states.length > 0, NO_NEXT_MS + 20000)
      assert.deepEqual(heard.map(({ data }) => data), [STUCK])
      const { stuck, why, steps, load } = await visitor.game(`({ ...window.__mpAttract, load: performance.getEntriesByType('navigation')[0].loadEventStart })`)
      assert.ok(stuck - load >= NO_NEXT_MS && stuck - load < NO_NEXT_MS + 5000, `${stuck - load}`)
      assert.deepEqual([why, steps], ['no-next', 0])
    })
  })
})

test('Studio opens the same with `attract=1` and reads the same from its own page, and nothing in the page is a finding', { skip }, async () => {
  const { chromium } = await import('playwright-core')
  const served = await startGameServer({ ...small(AIM), manifest: async () => Buffer.from('{}') })
  const own = await launchBrowser(chromium)
  const held = await holdings(own)
  try {
    const found = []
    const add = (code, message) => found.push([code, message])
    const page = await watchPage(await own.newContext(), served, { add, addEcho: add })
    await page.goto(served.url)
    assert.equal(await readAttract(page), null)
    await page.goto(`${served.url}?attract=1`)
    assert.deepEqual(Object.keys(await readAttract(page)).sort(), ['playing', 'steps', 'stuck', 'why'])
    for (let i = 0; i < 100 && (await readAttract(page)).playing === null; i++) await pause(100)
    const { playing, stuck, why, steps } = await readAttract(page)
    assert.ok(playing > 0 && steps > 0)
    assert.deepEqual([stuck, why, found], [null, null, []])
  } finally {
    await closeBrowser(own, held)
    await served.close()
  }
})

/** `demonstrate` on a game of video-games.mjs, as it is in its project. */
async function shownBy(options, more = {}) {
  const config = await readProjectConfig(showGame(options))
  const served = await startGameServer({ source: projectSource(config), manifest: () => devManifest(config) })
  const outDir = mkdtempSync(join(tmpdir(), 'mpstudio-shown-'))
  try {
    return { ...await demonstrate(served, { outDir, ...more }), outDir }
  } finally { await served.close() }
}
const codesOf = ({ findings }) => findings.map(f => f.code)

describe('check watches a game show itself', { concurrency: 3, skip }, () => {
  test('one whose rounds begin again: nothing to say but when, with points and without', async () => {
    for (const then of [undefined, 'pointless']) {
      const r = await shownBy({ then })
      assert.deepEqual([codesOf(r), r.facts.stuck, r.facts.picture], [[], null, null], JSON.stringify(r))
      assert.ok(r.facts.playing > 0 && r.facts.again > r.facts.playing + 1000 && r.facts.watchedMs < r.facts.again + STILL_MS, JSON.stringify(r.facts))
      assert.match(r.notes[0], /^the game showed itself: its play began after \d+\.\d s, and a round began again by itself after/)
    }
  })

  test('one that stays on its results: E_ATTRACT_STUCK, with the picture of it and what to do', async () => {
    const r = await shownBy({ then: 'ends' })
    assert.deepEqual([codesOf(r), r.facts.why], [['E_ATTRACT_STUCK'], 'no-change'])
    assert.match(r.findings[0].message, /\(no-change\), \d+\.\d s after its play had begun: neither `score` nor `state`/)
    assert.match(r.findings[0].next, /a new round by itself/)
    assert.ok(existsSync(join(r.outDir, 'attract.png')) && r.notes[0].includes('attract.png'))
  })

  test('one that stops for good after nine seconds, whose score or state was back where it began many times by then: E_ATTRACT_STUCK', async () => {
    const stops = `if (attract) setTimeout(() => go('results'), 9000)`
    const penalties = `setInterval(() => { if (state === 'play') score = Math.max(0, score - 1) }, 250)`
    const turns = `MotionPad.on('down', () => { state = { play: 'turn', turn: 'play' }[state] ?? state })
      const whole = window.__probe
      window.__probe = () => { const { score, ...rest } = whole(); return { ...rest, next: state === 'turn' ? [{ cell: 6 }] : rest.next } }`
    const shown = await Promise.all([penalties, turns].map(more => shownBy({ then: 'ends', points: 1e6, more: `${stops}\n${more}` })))
    for (const r of shown) assert.deepEqual([codesOf(r), r.facts.again, r.facts.why], [['E_ATTRACT_STUCK'], null, 'no-change'], JSON.stringify([r.notes, r.facts]))
  })

  test('one that names no step: E_ATTRACT_NO_NEXT', async () => {
    const r = await shownBy({ then: 'mute' })
    assert.deepEqual([codesOf(r), r.facts.why, r.facts.steps], [['E_ATTRACT_NO_NEXT'], 'no-next', 0])
    assert.match(r.findings[0].message, /\(no-next\).*no `next` list within 20 s/)
    assert.match(r.findings[0].next, /^Report `next`/)
  })

  test('one that waits for its sound stops here, as it would on a site', async () => {
    const r = await shownBy({ then: 'waits for sound' })
    assert.deepEqual(codesOf(r), ['E_ATTRACT_STUCK'])
    assert.match(r.findings[0].next, /no waiting for a touch, for the focus or for sound/)
  })

  test('one that calls its play a menu never plays, and one without an end is watched for a while and that is said', async () => {
    const menu = await shownBy({ then: 'menu' }, { toPlayMs: 12000 })
    assert.deepEqual([codesOf(menu), menu.facts.playing], [['E_ATTRACT_NOT_PLAYING'], null])
    assert.match(menu.findings[0].message, /still "menu"/)
    // The second one is back at its first score all the time and the third one has rounds of three seconds, which says nothing against them.
    for (const options of [{ points: 1e6 }, { points: 1e6, more: `setInterval(() => { if (state === 'play') score = Math.max(0, score - 1) }, 250)` }, { points: 12 }]) {
      const endless = await shownBy(options, { watchedMs: 7000 })
      assert.deepEqual([codesOf(endless), endless.facts.again], [[], null], JSON.stringify(options))
      assert.match(endless.notes[0], /in the 7 s that it was watched nobody saw a round begin again/)
    }
  })

  test('what the browser refuses because nobody has touched the page is a note, whoever tells it; what the game throws and says itself is an error', async () => {
    const refused = await shownBy({ more: `if (attract) {
      new Audio().play()
      new Audio().play().catch(error => console.error(error))
      new Audio().play().catch(error => console.error('no sound at ' + location.origin + '/main.js: ' + error.message))
      new AudioContext().resume()
      navigator.vibrate(20)
      document.documentElement.requestFullscreen()
      document.documentElement.requestFullscreen().catch(error => console.error('small', error))
      document.body.requestPointerLock()
    }` })
    assert.deepEqual([codesOf(refused), refused.facts.stuck], [[], null], JSON.stringify(refused.findings))
    const [, note, ...rest] = refused.notes
    assert.deepEqual(rest, [], 'they are told once, together')
    assert.match(note, /nobody.*touch/)
    for (const said of [/play\(\) failed/, /no sound at main\.js: play\(\) failed/, /navigator\.vibrate/, /Permissions check failed/, /Pointer Lock/]) assert.match(note, said)

    const own = await shownBy({ more: `if (attract) {
      Promise.reject(new DOMException('mine', 'NotAllowedError'))
      console.error('the menu waits for a user gesture')
      setTimeout(() => { throw new Error('round 2 requires user activation') })
    }` })
    assert.deepEqual(own.findings.map(f => [f.code, f.message]).sort(), [['E_CONSOLE_ERROR', 'console.error: the menu waits for a user gesture'], ['E_UNCAUGHT', 'uncaught: mine'], ['E_UNCAUGHT', 'uncaught: round 2 requires user activation']])
  })

  test('what it wrote where no host keeps it apart is a warning', async () => {
    const r = await shownBy({ then: 'saves' })
    assert.deepEqual(r.findings.map(f => [f.code, f.severity]), [['W_ATTRACT_SAVES', 'warning']])
    assert.match(r.findings[0].message, /wrote to IndexedDB and a cookie/)
  })
})

test('`check` watches a game that says it can show itself, as a project and as a package, and starts no browser more for one that does not', { skip: skip || (process.platform === 'win32' && 'the browser is a shell script here'), timeout: 600000 }, async () => {
  const { env, starts } = countedBrowser()
  const check = (target) => { const r = run(['check', target, '--json'], env); return { status: r.status, said: JSON.parse(r.stdout), starts: starts() } }
  const plain = check(showGame({ then: 'breaks', attract: undefined }))
  assert.deepEqual([plain.status, plain.said.findings.filter(f => f.severity === 'error'), plain.said.notes.filter(n => /itself/.test(n))], [0, [], []])

  // What goes wrong only while the game shows itself is an error of the check too, and says when it was.
  const dir = showGame({ then: 'breaks' })
  const broken = check(dir)
  assert.deepEqual([broken.status, broken.starts], [1, plain.starts + 1])
  assert.deepEqual(broken.said.findings.filter(f => f.severity === 'error').map(f => [f.code, f.message]), [['E_UNCAUGHT', '[attract] uncaught: only while it shows itself']])
  assert.ok(broken.said.notes.some(n => /^the game showed itself: .*began again by itself/.test(n)), JSON.stringify(broken.said.notes))
  const { attract } = JSON.parse(readFileSync(join(dir, '.mpstudio', 'check', 'report.json'), 'utf8'))
  assert.ok(attract.playing > 0 && attract.again > 0 && attract.stuck === null)

  const { manifest, data } = await collectPackage(await readProjectConfig(showGame({ then: 'ends' })))
  const file = join(mkdtempSync(join(tmpdir(), 'mpstudio-shown-')), 'shows.mpsg')
  writeFileSync(file, buildPackage(manifest, data, generateKey()))
  const packed = check(file)
  assert.deepEqual([packed.status, packed.said.findings.filter(f => f.severity === 'error').map(f => f.code)], [1, ['E_ATTRACT_STUCK']])
})

/** The example as its package holds it, on the site: it starts by itself and the score goes on rising. */
async function showsItself(dir) {
  const config = await readProjectConfig(dir)
  await buildProject(config)
  const manifest = JSON.parse(await devManifest(config))
  await onSite({ source: projectSource(config), manifest, entry: config.entry }, async (visitor) => {
    await visitor.show()
    const heard = await visitor.hears(states => states.length > 0, 90000)
    assert.deepEqual(heard.map(({ data, ours }) => [data, ours]), [[PLAYING, true]])
    let score = 0
    for (let i = 0; i < 300 && !(score > 0); i++) { await pause(100); score = await visitor.game('window.__probe().score') }
    assert.ok(score > 0, `score ${score}`)
    const { sound } = await assertAlone(visitor)
    assert.ok(sound.length > 0, 'the game has sound, and it is off')
  })
}

test('neon-grid shows itself on the site', { skip, timeout: 600000 }, async (t) => {
  const dir = copyExample('neon-grid')
  if (!existsSync(join(dir, 'node_modules')) && !npmInstall(dir, ['ci'])) return t.skip('npm could not install three.js (offline?)')
  await showsItself(dir)
})

test('lava-hop, a Godot game, shows itself on the site', { skip: skip || noGodot || false, timeout: 900000 }, async () => {
  await showsItself(copyExample('lava-hop'))
})
