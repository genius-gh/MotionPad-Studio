// Simulated players on games whose right answer is known, and on games that misbehave. They run side
// by side, a browser each.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { killBrowser, launchBrowser } from '../src/core/check.js'
import { playPlan } from '../src/core/play-project.js'
import { NOT_PEOPLE } from '../src/core/play-report.js'
import { playRuns } from '../src/core/play.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { chrome, connectMcp } from './helpers.mjs'
import { killBrowserOf, lights, mpstudio, played, scoreOf, statesOf, stillRunning, tellingLeft } from './play-games.mjs'

const skip = chrome ? false : 'no system Chrome'

/** What `work` comes to while every page the players get goes through onPage(page, browser) first. */
async function through(onPage, work) {
  const { chromium } = await import('playwright-core')
  const launch = chromium.launch
  chromium.launch = async (...args) => {
    const browser = await launch.apply(chromium, args)
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...options) => {
      const context = await newContext(...options)
      context.on('page', (page) => onPage(page, browser))
      return context
    }
    return browser
  }
  try { return await work() } finally { chromium.launch = launch }
}

/** playRuns on the game in `dir`. late: how many ms its script takes to come, the first time, the second and so on. */
async function runsOn(dir, plan, late = []) {
  const read = folderSource(join(dir, 'dist'))
  const delays = [...late]
  const source = async (path) => { if (path === 'main.js') await wait(delays.shift() ?? 0); return read(path) }
  const served = await startGameServer({ source, manifest: async () => readFileSync(join(dir, 'game.json')) })
  try {
    return await playRuns(served, playPlan(JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8')).pad, plan))
  } finally { await served.close() }
}

describe('playtest --play, odd games', { concurrency: 3, skip }, () => {
  test('where every step scores, the masher ends highest; what the game does not report leaves its players out', async () => {
    const dir = lights({ rule: 'mash', shown: null })
    const { status, stdout } = await mpstudio(['playtest', dir, '--play', '--seconds', '8', '--seed', '7'])
    assert.equal(status, 0, stdout)
    const lines = stdout.split('\n')
    assert.ok(lines.includes(NOT_PEOPLE))
    const score = (name) => Number(/score 0 -> (\d+)/.exec(lines.find(line => line.startsWith(`${name} `)))[1])
    assert.ok(score('masher') > score('sharp') && score('sharp') > score('typical') && score('typical') > score('random'), stdout)
    assert.match(stdout, /^left out: follower\. .*`shown`.*simulated-players\.md/m)
    assert.doesNotMatch(stdout, /PASS|FAIL/)
    assert.doesNotMatch(stdout, /left out: typical/)
    const { r } = await played({ next: false, shown: null })
    assert.deepEqual([r.ok, r.play.runs.map(run => run.player), r.play.leftOut], [true, ['idle', 'random', 'masher'], [{ player: 'typical', needs: 'next' }, { player: 'sharp', needs: 'next' }, { player: 'follower', needs: 'shown' }]])
  })

  test('a title nobody can leave: every player steps, and nothing ever changes', async () => {
    const { r, status } = await played({ rule: 'title' }, '--who', 'random,masher,typical')
    assert.equal(status, 0)
    for (const run of r.play.runs) {
      assert.ok(run.steps > 5)
      assert.deepEqual([statesOf(run), run.lastChange, run.still.from], [['title'], null, 0])
    }
  })

  test('prompts that name the wrong tile get the follower nowhere, and the pictures say what they named', async () => {
    const { row } = await played({ shown: 'wrong' }, '--who', 'typical,follower')
    assert.ok(scoreOf(row('typical')) > 10)
    const follower = row('follower')
    assert.equal(scoreOf(follower), 0)
    assert.ok(follower.steps > 10 && follower.offNext > follower.steps * 0.8, `${follower.offNext} of ${follower.steps}`)
    assert.ok(follower.lastChange < 2500)
  })

  test('a game that shows nothing while it waits for a step: the follower stands still, and it is said from when to when', async () => {
    const dir = lights({ shown: 'nothing' })
    const { stdout } = await mpstudio(['playtest', dir, '--play', '--seconds', '12', '--seed', '7', '--who', 'typical,follower'])
    assert.match(stdout, /^follower +\| 0 \(0\+0\+0\+0\) +\| 1[12]\.\d s from 0\.0 +\| title +\| score 0$/m)
    assert.match(stdout, /^follower: the screen asked it for nothing from 0\.\d to 1[12]\.\d s, and it stood still: it remembers nothing that a prompt taught before\. /m)
    assert.doesNotMatch(stdout, /^typical: /m)
    // The same list twice cannot be told from a copy, and is said to be so.
    const copy = await mpstudio(['playtest', lights({ shown: 'copy' }), '--play', '--seconds', '6', '--who', 'follower'])
    assert.match(copy.stdout, /`shown` is the game's own word; nothing compared it with the screen\. It was the same as `next` all the time: if it is only a copy/)
  })

  test('a round that ends is told by its states; one that never ends stops when the time is up', async () => {
    const { row } = await played({ seconds: 3 }, '--who', 'typical,sharp')
    assert.deepEqual(statesOf(row('typical')), ['title', 'play', 'results'])
    assert.ok(row('typical').states[2].at > 3000)
    const endless = (await played({}, '--who', 'typical')).row('typical')
    assert.deepEqual([endless.ended, statesOf(endless).at(-1), endless.ms], ['time', 'play', 8000])
  })

  test('a results page as the guide asks for it: `next` is empty, the screen says how to play again, and neither contradicts the other', async () => {
    const { row } = await played({ seconds: 3, probe: 'const v = usual(); if (state === "results") v.shown = seats.map((cells, player) => ({ player, cell: cells[0] })); return v' }, '--who', 'follower')
    const follower = row('follower')
    assert.equal(statesOf(follower).at(-1), 'results')
    assert.ok(follower.steps > scoreOf(follower) + 8, `it steps on the results too: ${follower.steps}`)
    assert.equal(follower.offNext, undefined)
  })

  test('a page that draws nothing, or loses its picture and does not get it back, is said once for all players', async () => {
    const gl = (later) => `const c = document.createElement('canvas'); c.style = 'position:fixed;inset:0;width:100vw;height:100vh'; document.body.append(c)
const gl = c.getContext('webgl'), ext = gl.getExtension('WEBGL_lose_context'); c.addEventListener('webglcontextlost', (e) => e.preventDefault()); setTimeout(() => { ext.loseContext(); ${later} }, 3000)`
    const all = await Promise.all([{ script: "document.querySelector('canvas').remove()" }, { script: gl('') }, { script: gl('setTimeout(() => ext.restoreContext(), 300)') }, { script: gl('c.remove()') }].map((options) => mpstudio(['playtest', lights(options), '--play', '--seconds', '6', '--who', 'idle,masher'])))
    for (const { status, stdout } of all) assert.equal(status, 0, stdout)
    const [empty, lost, back, thrown] = all.map(({ stdout }) => stdout.split('\n').filter(line => /flat colour|WebGL/.test(line)))
    assert.deepEqual(empty, ['every picture of idle and masher is one flat colour: the game ran and drew nothing. If that is the design, ignore this'])
    assert.equal(lost.length, 1, all[1].stdout)
    assert.match(lost[0], /^the browser took the WebGL picture of idle and masher away \(first at [0-3]\.\d s\) and it never came back/)
    assert.deepEqual([back, thrown], [[], []])
  })

  test('probes that throw, return something huge, change their shape or name other people\'s tiles do not stop a run', async () => {
    const [throwing, huge, shifting, reaching] = await Promise.all([
      played({ probe: 'if (n % 3 === 0) throw new Error("no\\u001b[31m"); return usual()' }, '--who', 'typical'),
      played({ probe: 'return { ...usual(), deep: "x".repeat(200000), next: Array.from({ length: 90000 }, () => ({ player: 0 })) }' }, '--who', 'idle,typical'),
      played({ probe: 'if (n < 60) return usual(); return n % 2 ? "gone" : { state: ["odd", { a: 1 }], next: { player: 0 } }' }, '--who', 'typical'),
      played({ probe: 'const v = usual(); if (state === "play") v.next = v.next.map((s) => ({ ...s, player: (s.player + 1) % 4 })); return v' }, '--who', 'typical'),
    ])
    assert.ok(scoreOf(throwing.row('typical')) > 5)
    assert.deepEqual(throwing.row('typical').unread, ['window.__probe() threw'])
    assert.equal(huge.row('typical').ended, 'time')
    assert.match(huge.row('typical').unread[0], /^window\.__probe\(\) returned 2\d{5} characters, too many to read$/)
    assert.deepEqual(huge.row('typical').problems.next, ['the list is a text that is not JSON'])
    assert.deepEqual(statesOf(shifting.row('typical')), ['title', 'play', '["odd",{"a":1}]'])
    assert.deepEqual(shifting.row('typical').problems.next, ['it is {"player":0}, not a list'])
    const other = reaching.row('typical')
    // Its own are only the first steps, made on the title; one of each player may land after the start.
    assert.ok(scoreOf(other) <= 4 && other.steps <= 8, `${scoreOf(other)} points, ${other.steps} steps`)
    assert.match(other.problems.next[0], /^cell \d is player \d's, not player \d's$/)
    for (const { r } of [throwing, huge, shifting, reaching]) assert.deepEqual([r.ok, r.findings], [true, []])
  })

  test('a page that loads itself again, leaves for another one, hangs or asks to be closed is told as that', async () => {
    const at = (what) => `setTimeout(() => { ${what} }, 3500)`
    const [again, away, hang, exit, hash] = await Promise.all([
      played({ script: `if (!sessionStorage.again) { sessionStorage.again = 1; ${at('location.reload()')} }` }, '--who', 'typical'),
      played({ script: at('location.href = "https://example.org/"') }, '--who', 'masher'),
      played({ script: at('for (;;);') }, '--who', 'masher', '--seconds', '14'),
      played({ script: at('MotionPad.exit()') }, '--who', 'typical'),
      // The other place it asks for is refused, and the page stays.
      played({ script: "delete window.__probe; let made = 0; setTimeout(() => { location.href = 'https://example.org/' }, 1000); MotionPad.on('down', () => { location.hash = ++made })" }, '--who', 'masher'),
    ])
    const reloaded = again.row('typical')
    assert.match(reloaded.notes[0], /^the page was loaded again, or left for another one, at \d\.\d s$/)
    assert.deepEqual(statesOf(reloaded), ['title', 'play', 'title', 'play'], 'it goes on on the new page')
    assert.ok(reloaded.framesPerSecond > 0)
    assert.match(away.row('masher').errors.map(e => e.message).join(), /navigation away from the game|request outside the game's origin/)
    assert.equal(hang.row('masher').ended, 'silent')
    assert.ok(hang.row('masher').ms < 13000)
    assert.equal(exit.row('typical').ended, 'left')
    assert.ok(exit.row('typical').ms < 5000)
    const { steps, notes, unread } = hash.row('masher')
    assert.ok(steps > 40, `another place on the same page stops nobody: ${steps} steps`)
    assert.deepEqual([notes, unread], [[], ['there is no window.__probe()']])
    for (const { status } of [again, away, hang, exit, hash]) assert.equal(status, 0)
  })

  test('a game that never gets ready was not played: that is the one thing that fails the command', async () => {
    const dir = lights()
    const main = join(dir, 'dist', 'main.js')
    writeFileSync(main, readFileSync(main, 'utf8').replace('MotionPad.ready()', 'throw new Error("no picture")'))
    const { status, stdout } = await mpstudio(['playtest', dir, '--play', '--seconds', '5', '--who', 'idle', '--json'])
    const r = JSON.parse(stdout)
    assert.deepEqual([status, r.ok, r.findings.map(f => f.code)], [1, false, ['E_READY_TIMEOUT']])
    assert.match(r.findings[0].message, /never called MotionPad\.ready\(\) for idle; the first error was: uncaught: no picture$/)
  })

  test('a page that says ready and then answers nothing is told as that, and no player as left out by the game', async () => {
    const { r, status } = await played({ probe: 'for (;;);' }, '--who', 'idle,typical')
    assert.deepEqual([status, r.ok, r.findings.map(f => f.code), r.play.leftOut, r.play.runs], [1, false, ['E_PLAYTEST_TIMEOUT'], [], []])
    assert.match(r.findings[0].message, /did not answer for 30 s, on this computer at this time, for idle, typical: nothing is known of how the game went for them$/)
  })

  test('a page that did not load right among the others gets a second chance, and the answer says so', async () => {
    const dir = lights()
    const read = folderSource(join(dir, 'dist'))
    let cut = true
    const source = async (path) => { if (path !== 'main.js' || !cut) return read(path); cut = false; return Buffer.from('throw new Error("cut short")') }
    const served = await startGameServer({ source, manifest: async () => readFileSync(join(dir, 'game.json')) })
    try {
      const plan = playPlan(JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8')).pad, { who: ['typical'], seconds: 5 })
      const { runs: [run], findings } = await playRuns(served, plan)
      assert.deepEqual([run.ended, run.notes, findings], ['time', ['its first page did not get ready; this is the second'], []])
      assert.ok(run.steps > 5)
    } finally { await served.close() }
  })

  // The kill ends these runs. They are asked for so long because a busy computer takes long over 400 readings.
  // The game closes itself for whoever made no step in so many of them, so one player is through when the browser is killed.
  // Before anybody may step there are up to 230: 1.2 s of quiet and a first picture of 8 s, one each 40 ms.
  const SHORT = { script: "let made = 0; MotionPad.on('down', () => { made++ }); const idle = setInterval(() => { if (made || n > 400) clearInterval(idle); if (!made && n > 400) MotionPad.exit() }, 100)" }

  test('the browser is killed half way: every run is told, the one that was over as such, and nothing is left running', async () => {
    const dir = lights(SHORT)
    const { env, left } = tellingLeft()
    let killed
    let pid
    const { status, stdout, stderr } = await mpstudio(['playtest', dir, '--play', '--seconds', '200', '--seed', '7', '--who', 'idle,masher,sharp', '--json'], (child) => { pid = child.pid; killed = killBrowserOf(pid, left) }, env)
    const processes = await killed
    assert.equal(stderr, '')
    const r = JSON.parse(stdout)
    const row = (name) => r.play.runs.find(run => run.player === name)
    assert.deepEqual([status, r.ok, r.findings.map(f => f.code)], [1, false, ['E_PLAYTEST_STOPPED']])
    assert.match(r.findings[0].message, /of masher, sharp stopped/)
    assert.deepEqual(['idle', 'masher', 'sharp'].map(name => row(name).ended), ['left', 'stopped', 'stopped'])
    assert.ok(scoreOf(row('sharp')) >= 10)
    assert.deepEqual(statesOf(row('masher')), ['title', 'play'])
    assert.ok(row('masher').steps > 50 && row('masher').ms < 200000 && row('masher').pictures.length > 1, JSON.stringify(row('masher')))
    assert.ok(existsSync(join(dir, r.play.film)))
    assert.deepEqual(await stillRunning(processes, pid), [])
  })

  test('the same over MCP: the server answers with what was played, and goes on answering', async () => {
    const dir = lights(SHORT)
    const { env, left } = tellingLeft()
    const { client, close } = await connectMcp({ args: ['--root', dir], env: { ...env, MPSTUDIO_KEY_DIR: join(dir, '.keys'), MPSTUDIO_STATE_DIR: join(dir, '.state') } })
    const { pid } = client.transport
    let processes
    try {
      const call = async (args) => {
        let r = await client.callTool({ name: 'playtest', arguments: { projectDir: dir, ...args } }, undefined, { timeout: 60000 })
        while (r.structuredContent?.state === 'working') r = await client.callTool({ name: 'playtest', arguments: { projectDir: dir, run: r.structuredContent.run } }, undefined, { timeout: 60000 })
        return r
      }
      const [r, seen] = await Promise.all([call({ play: true, seconds: 200, seed: 7 }), killBrowserOf(pid, left)])
      processes = seen
      assert.deepEqual([r.isError, r.content.map(c => c.type)], [true, ['text', 'image']], JSON.stringify(r).slice(0, 2000))
      const { text } = r.content[0]
      assert.match(text, /^masher: the browser session stopped \(at \d+\.\d s\)$/m)
      assert.match(text, /^idle: the game called MotionPad\.exit\(\)/m)
      assert.match(text, /^error: the browser session of random, .*masher.* stopped early$/m)
      assert.deepEqual(await stillRunning(processes, pid), [])
      const again = await call({ play: true, who: ['idle'], seconds: 5 })
      assert.equal(again.isError, undefined, JSON.stringify(again).slice(0, 2000))
    } finally { await close() }
    assert.deepEqual(await stillRunning(processes, pid), [])
  })
})

test('on a computer so busy that a picture comes late, its label still fits what is on it; where the game changes too fast for that, nothing is claimed', { skip }, async () => {
  const late = (page) => {
    const screenshot = page.screenshot.bind(page)
    page.screenshot = async (o) => { await wait(200); const data = await screenshot(o); await wait(200); return data }
  }
  // The n-th screen is one colour that no other has, and asks for tile 1 or 2 by turns.
  const TELL = "const at = Number(state.slice(1)) || 0; return { state: 's' + at, shown: [{ cell: 1 + at % 2 }] }"
  // As a prompt that is there for 0.2 s of every second, and gone both before a picture and after it; the timed pictures come at every phase of that second.
  const FLASH = 'const at = Number(state.slice(1)) || 0; return { state: "play", shown: at % 5 ? [] : [{ cell: 1 }] }'
  const screens = (everyMs, probe) => lights({ rule: 'title', script: `setInterval(() => { state = 's' + (Number(state.slice(1)) + 1 || 1) }, ${everyMs})
const paint = () => { const n = Number(state.slice(1)) || 0; g.fillStyle = 'rgb(' + [n % 6, Math.floor(n / 6) % 6, Math.floor(n / 36)].map((c) => c * 50).join() + ')'; g.fillRect(0, 0, 960, 540); requestAnimationFrame(paint) }
paint()`, probe })
  const played = async (everyMs, probe = TELL) => {
    const { runs, findings } = await through(late, () => runsOn(screens(everyMs, probe), { who: ['idle', 'follower'], seconds: 8 }))
    assert.deepEqual(findings, [])
    return runs.flatMap(run => run.pictures.map((picture, i, all) => ({ ...picture, who: `${run.player} ${i + 1} of ${all.length}` })))
  }
  const slow = await played(1500)
  const fast = await played(150)
  const flash = await played(200, FLASH)
  const browser = await launchBrowser((await import('playwright-core')).chromium)
  try {
    const page = await browser.newPage()
    const on = async ({ data }) => {
      const [r, g, b] = await page.evaluate(async (b64) => {
        const c = new OffscreenCanvas(1, 1).getContext('2d')
        c.drawImage(await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob()), -480, -270)
        return [...c.getImageData(0, 0, 1, 1).data]
      }, data.toString('base64'))
      return Math.round(r / 50) + 6 * Math.round(g / 50) + 36 * Math.round(b / 50)
    }
    for (const picture of slow) {
      const n = await on(picture)
      assert.ok(picture.unsure?.includes('state') || picture.state === `s${n}`, `${picture.who} shows s${n} and is labelled ${picture.state}`)
      assert.ok(picture.unsure?.includes('shown') || picture.cells === String(1 + n % 2), `${picture.who} shows s${n} and says that it asks for ${picture.cells}`)
    }
    for (const picture of flash) {
      const n = await on(picture)
      assert.equal(picture.state, 'play')
      assert.ok(picture.unsure?.includes('shown') || picture.cells === (n % 5 ? 'nothing' : '1'), `${picture.who} shows s${n} and says that it asks for ${picture.cells}`)
    }
  } finally { await browser.close() }
  assert.ok(flash.some(picture => !picture.unsure), 'between two of them the pictures are told')
  const labelled = slow.filter(picture => !picture.unsure)
  assert.ok(labelled.length > slow.length / 2, `labelled: ${labelled.length} of ${slow.length}`)
  for (const { who, unsure, state, says, cells } of fast) assert.deepEqual({ unsure, state, says, cells }, { unsure: ['state', 'shown'], state: null, says: undefined, cells: undefined }, who)
})

test('the page loads itself again while a picture is taken: what the new one says first is told, since nobody steps on it before it was read', { skip }, async () => {
  const { runs: [run], findings } = await through((page) => {
    const [evaluate, screenshot, down] = [page.evaluate.bind(page), page.screenshot.bind(page), page.keyboard.down.bind(page.keyboard)]
    let pictures = 0
    let readies = 0
    let stepped
    const step = new Promise((ok) => { stepped = ok })
    page.on('console', (m) => { if (m.text().endsWith('{"t":"ready"}')) readies++ })
    page.screenshot = async (o) => {
      if (++pictures === 2) await Promise.all([page.waitForEvent('framenavigated'), evaluate(() => { setTimeout(() => location.reload()) })])
      return screenshot(o)
    }
    page.keyboard.down = async (key) => { await down(key); if (readies === 2) stepped() }
    // The new page answers only after a step on it, as on a busy computer; or, when there is none, a second later.
    page.evaluate = async (...o) => { if (readies === 2) await Promise.race([step, wait(1000)]); return evaluate(...o) }
  }, () => runsOn(lights(), { who: ['masher'], seconds: 8 }, [0, 700]))
  assert.deepEqual([run.ended, findings], ['time', []])
  assert.match(run.notes.join(), /^the page was loaded again, or left for another one, at \d\.\d s$/)
  // While it loads it is not said to have no window.__probe().
  assert.deepEqual({ states: run.story.states().map(s => s.state), unread: run.unread }, { states: ['title', 'play', 'title', 'play'], unread: [] })
})

test('the browser is killed while a picture is taken, and nobody hears of it: no game is said to hang, or to have been played to the end', { skip }, async () => {
  // A busy Windows takes that long to end a killed browser, and closes its pipe only then.
  const HEARD_MS = 15000
  const all = await through((page, browser) => {
    const { _connection: { _transport: transport }, options } = browser._connection.toImpl(browser)
    const screenshot = page.screenshot.bind(page)
    let pictures = 0
    page.screenshot = (o) => {
      if (++pictures === 2) {
        transport._dispatch = () => {}
        const heard = setTimeout(() => killBrowser(options.browserProcess.process.pid), HEARD_MS)
        browser.on('disconnected', () => clearTimeout(heard))
      }
      return screenshot(o)
    }
  }, () => Promise.all([40, 5].map(async (seconds) => ({ seconds, ...await runsOn(lights(), { who: ['idle', 'masher'], seconds }) }))))
  assert.deepEqual(all.map(({ seconds, runs }) => [seconds, ...runs.map(run => run.ended)]), [[40, 'stopped', 'stopped'], [5, 'stopped', 'stopped']])
  for (const { runs, findings } of all) {
    assert.deepEqual(findings.map(f => [f.code, f.message]), [['E_PLAYTEST_STOPPED', 'the browser session of idle, masher stopped early']])
    assert.deepEqual(runs[1].story.states().map(s => s.state), ['title', 'play'], 'what was played is told')
    for (const run of runs) assert.ok(run.ms < HEARD_MS && !run.blank, `${run.player} after ${run.ms} ms`)
  }
})

test('on a computer so slow that the game loads for seconds and then takes long to answer, nobody is told as left out or silent', { skip }, async () => {
  const { runs, findings } = await through((page) => {
    const evaluate = page.evaluate.bind(page)
    let first
    page.evaluate = async (...o) => { await (first ??= wait(2500)); return evaluate(...o) }
  }, () => runsOn(lights(), { who: ['idle', 'typical', 'follower'], seconds: 5 }, [4000, 4000, 4000]))
  assert.deepEqual([runs.map(run => [run.player, run.ended]), findings], [[['idle', 'time'], ['typical', 'time'], ['follower', 'time']], []])
  for (const run of runs.slice(1)) assert.deepEqual(run.story.states().map(s => s.state), ['title', 'play'])
})

test('a page that crashes before it answered anything is told as crashed, not as a game that reports nothing', { skip }, async () => {
  const { runs: [run], findings } = await through((page) => {
    page.evaluate = async () => { await (await page.context().newCDPSession(page)).send('Page.crash') }
  }, () => runsOn(lights(), { who: ['typical'], seconds: 40 }))
  assert.deepEqual([run.ended, findings], ['crashed', []])
})
