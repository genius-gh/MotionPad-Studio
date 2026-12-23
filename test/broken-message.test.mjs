// A browser whose message arrives broken (test/broken-pipe.mjs does it every time): its session ends
// as such, whatever command opened it, and everything else goes on.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { killBrowser } from '../src/core/check.js'
import { chrome, connectMcp } from './helpers.mjs'
import { lights, mpstudio } from './play-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const incomplete = (bytes) => new RegExp(`a message from the browser arrived incomplete \\(${bytes} bytes\\), so its session was ended$`, 'm')
const AGAIN = /^Run the same command again, alone/
const CUT = '{"id":12,"result":{"data":"iVBOR'
// What the browser says when the page loads the game, and when the game asks to be closed.
const LOADS = 'main.js'
const EXITS = '{\\"t\\":\\"exit\\"}'
const PRELOAD = new URL('./broken-pipe.mjs', import.meta.url).href

// Chrome on Linux keeps the socket of its profile lock in a folder of its own in the temporary folder, and leaves it when it is ended by force.
const ours = (temp) => readdirSync(temp).filter(name => !(process.platform === 'linux' && /^\.?(com\.google\.Chrome|org\.chromium\.Chromium)\.\w{6}$/.test(name)))

/** The environment of a command with a broken browser, the temporary folder it has for itself, and the browsers it started. */
function breaking(how) {
  const temp = mkdtempSync(join(tmpdir(), 'mpstudio-broken-'))
  const list = join(mkdtempSync(join(tmpdir(), 'mpstudio-browsers-')), 'pids')
  const browsers = () => readFileSync(list, 'utf8').trim().split('\n').map(Number)
  return { temp, browsers, env: { NODE_OPTIONS: `--import ${PRELOAD}`, BROKEN_PIPE: JSON.stringify({ browser: 1, afterMs: 0, text: '', ...how }), BROKEN_PIPE_BROWSERS: list, TMPDIR: temp, TEMP: temp, TMP: temp } }
}

const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
/** Those of `pids` that go on running. A busy Windows takes its time to end a killed browser. */
async function running(pids) {
  for (let i = 0; i < 60 && pids.some(alive); i++) await new Promise(ok => setTimeout(ok, 500))
  return pids.filter(alive)
}

async function command(args, how) {
  const { temp, browsers, env } = breaking(how)
  const out = await mpstudio(args, undefined, env)
  assert.ok(browsers().length > 0)
  return { ...out, browsers, left: async () => ({ files: ours(temp), browsers: await running(browsers()) }) }
}
const NOTHING = { files: [], browsers: [] }

describe('a browser that sends a broken message', { concurrency: 3, skip }, () => {
  test('simulated players: the command ends as stopped, and what was played is told', async () => {
    // The game closes itself for whoever never steps, so one player is through by then.
    const dir = lights({ script: "let made = 0; MotionPad.on('down', () => { made++ }); setTimeout(() => { if (!made) MotionPad.exit() }, 6000)" })
    const { status, stdout, stderr, left } = await command(['playtest', dir, '--play', '--seconds', '200', '--seed', '7', '--who', 'idle,masher,sharp', '--json'], { after: EXITS, afterMs: 3000 })
    assert.equal(stderr, '')
    const r = JSON.parse(stdout)
    assert.deepEqual([status, r.ok, r.findings.map(f => f.code)], [1, false, ['E_PLAYTEST_STOPPED']])
    assert.match(r.findings[0].message, /^the browser session of masher, sharp stopped early: a message/)
    assert.match(r.findings[0].message, incomplete(0))
    assert.match(r.findings[0].next, AGAIN)
    const row = (name) => r.play.runs.find(run => run.player === name)
    assert.deepEqual(['idle', 'masher', 'sharp'].map(name => row(name).ended), ['left', 'stopped', 'stopped'])
    assert.ok(row('sharp').steps > 3 && row('masher').steps > 10, stdout)
    assert.ok(existsSync(join(dir, r.play.film)))
    assert.deepEqual(await left(), NOTHING)
  })

  test('at the very start, and with a message cut in the middle: no crash, and nothing is left', async () => {
    const dir = lights()
    const [first, cut] = await Promise.all([{ afterMs: 0 }, { after: LOADS, afterMs: 500, text: CUT }].map(how => command(['playtest', dir, '--play', '--seconds', '5', '--who', 'idle', '--out', mkdtempSync(join(tmpdir(), 'mpstudio-out-')), '--json'], how)))
    for (const { status, stdout, stderr, left } of [first, cut]) {
      assert.equal(stderr, '')
      assert.deepEqual([status, JSON.parse(stdout).ok, await left()], [1, false, NOTHING], stdout)
    }
    for (const [{ stdout }, bytes] of [[first, 0], [cut, CUT.length]]) {
      const [finding, ...others] = JSON.parse(stdout).findings
      assert.deepEqual([finding.code, others], ['E_PLAYTEST_STOPPED', []])
      assert.match(finding.message, incomplete(bytes))
      assert.match(finding.next, AGAIN)
    }
  })

  test('the browser that only draws the film strip costs no more than the strip', async () => {
    const { status, stdout, stderr, left } = await command(['playtest', lights(), '--play', '--seconds', '5', '--who', 'idle', '--json'], { browser: 2 })
    assert.deepEqual([status, stderr, await left()], [0, '', NOTHING])
    const { ok, play } = JSON.parse(stdout)
    assert.deepEqual([ok, play.film, play.runs[0].ended], [true, null, 'time'])
  })

  test('check: the keyboard session or the app sessions stop, the others are still made', async () => {
    const [keyboard, app] = await Promise.all([1, 2].map(browser => command(['check', lights(), '--json'], { browser, after: LOADS, afterMs: 500 })))
    for (const { status, stderr, left } of [keyboard, app]) assert.deepEqual([status, stderr, await left()], [1, '', NOTHING])
    const stops = ({ stdout }) => JSON.parse(stdout).findings.filter(f => f.code === 'E_PLAYTEST_STOPPED')
    assert.deepEqual([stops(keyboard).length, stops(app).length], [1, 1], keyboard.stdout + app.stdout)
    for (const [[stop], what] of [[stops(keyboard), 'playtest stopped: '], [stops(app), 'host-mode pass stopped: ']]) {
      assert.ok(stop.message.startsWith(what), stop.message)
      assert.match(stop.message, incomplete(0))
      assert.match(stop.next, AGAIN)
    }
  })

  test('check --session-audio: the sound session stops, and says what to do', async () => {
    const dir = lights()
    // The page that loads the game after the keyboard session and the app sessions have theirs.
    const { status, stdout, stderr, left } = await command(['check', dir, '--session-audio', '--json'], { browser: 3, after: LOADS, afterMs: 500 })
    assert.deepEqual([status, stderr, await left()], [1, '', NOTHING], stdout)
    const { findings: [stop, ...others], sessionSound } = JSON.parse(stdout)
    assert.deepEqual([stop.code, others.filter(f => f.severity === 'error'), sessionSound], ['E_PLAYTEST_STOPPED', [], null])
    assert.ok(stop.message.startsWith('[session] playtest stopped: '), stop.message)
    assert.match(stop.message, incomplete(0))
    assert.match(stop.next, AGAIN)
  })

  test('over MCP: one of two calls at the same time stops, the other one and the next are answered', async () => {
    const [a, b] = [lights(), lights()]
    const { temp, browsers, env } = breaking({ after: LOADS, afterMs: 500 })
    const { client, close, stderr } = await connectMcp({ args: ['--root', tmpdir()], env: { ...env, MPSTUDIO_KEY_DIR: join(temp, 'keys'), MPSTUDIO_STATE_DIR: join(temp, 'state') } })
    try {
      const ask = (args) => client.callTool({ name: 'playtest', arguments: args }, undefined, { timeout: 60000 })
      const call = async (projectDir) => {
        let r = await ask({ projectDir, play: true, who: ['idle'], seconds: 5 })
        while (r.structuredContent?.state === 'working') r = await ask({ projectDir, run: r.structuredContent.run })
        return r
      }
      const both = await Promise.all([call(a), call(b)])
      assert.deepEqual(both.map(r => Boolean(r.isError)).sort(), [false, true], JSON.stringify(both).slice(0, 2000))
      assert.match(both.find(r => r.isError).content[0].text, incomplete(0))
      const next = await call(a)
      assert.equal(next.isError, undefined, JSON.stringify(next).slice(0, 2000))
      assert.deepEqual([await running(browsers()), stderr()], [[], ''])
    } finally { await close() }
    assert.deepEqual(ours(temp).filter(name => !['keys', 'state'].includes(name)), [])
  })

  test('any other error that nobody caught still ends the command', async () => {
    const { status, stdout, stderr, browsers } = await command(['playtest', lights(), '--play', '--seconds', '8', '--who', 'idle', '--json'], { browser: 0, throw: true })
    // Such an end leaves its browser to Playwright, which on Windows does not always get to it.
    for (const pid of browsers().filter(alive)) killBrowser(pid)
    assert.deepEqual([status, stdout], [1, ''])
    assert.match(stderr, /SyntaxError: Unexpected end of JSON input/)
  })
})
