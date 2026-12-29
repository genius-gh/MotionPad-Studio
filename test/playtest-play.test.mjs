// Simulated players on real pages: what they do, what the command answers, and the same over MCP. The
// games whose right answer is known, and the ones that misbehave, are in playtest-play-odd.test.mjs.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { cleanProject } from '../src/core/clean.js'
import { OVERVIEW_SIZE } from '../src/core/overview.js'
import { playProject } from '../src/core/play-project.js'
import { NOT_PEOPLE } from '../src/core/play-report.js'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { createTools } from '../src/mcp/tools.mjs'
import { chrome, connectMcp } from './helpers.mjs'
import { lights, mpstudio, played, scoreOf, statesOf } from './play-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const JPEG = [0xff, 0xd8, 0xff]
const temp = (dir) => ({ MPSTUDIO_KEY_DIR: join(dir, '.keys'), MPSTUDIO_STATE_DIR: join(dir, '.state') })

/** Width and height of a JPEG, from its frame header. */
function sizeOf(data) {
  for (let i = 2; i < data.length;) {
    if (data[i + 1] >= 0xc0 && data[i + 1] <= 0xc3) return { width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5) }
    i += 2 + data.readUInt16BE(i + 2)
  }
  throw new Error('no frame')
}

// Points a step, and not points: a slow computer lets some players make fewer steps than others.
const rateOf = (row) => scoreOf(row) / row.steps
/** Whether a game told apart who aims from who does not, by what a step got them. */
const paysForAim = (row) => rateOf(row('masher')) < rateOf(row('typical')) / 6 && rateOf(row('random')) < rateOf(row('typical')) / 2
const rates = (row) => ['random', 'masher', 'typical'].map(name => `${name} ${scoreOf(row(name))} of ${row(name).steps}`).join(', ')

describe('playtest --play', { concurrency: 2, skip }, () => {
  test('a game that asks for aim: each player does as it was made to, for every seat, and every form of the answer says who played', async () => {
    const { r, row, dir, status } = await played({}, '--players', '3')
    assert.deepEqual([status, r.ok, r.play.about, r.play.layout, r.play.players, r.play.seconds, r.play.seed], [0, true, NOT_PEOPLE, 'pairs4', 3, 8, 7])
    assert.deepEqual(r.play.runs.map(run => run.player), ['idle', 'random', 'masher', 'typical', 'sharp', 'follower'])
    const idle = row('idle')
    assert.deepEqual([idle.steps, statesOf(idle), idle.lastChange], [0, ['title'], null])
    for (const name of ['random', 'masher', 'typical', 'sharp', 'follower']) {
      const one = row(name)
      assert.deepEqual(statesOf(one), ['title', 'play'], name)
      assert.ok(one.stepsBySeat.length === 3 && one.stepsBySeat.every(n => n > 0), `${name}: ${one.stepsBySeat}`)
      assert.equal(one.ended, 'time')
      assert.deepEqual(one.errors, [])
    }
    assert.ok(paysForAim(row), rates(row))
    const [typical, sharp, follower] = ['typical', 'sharp', 'follower'].map(name => scoreOf(row(name)))
    assert.ok(sharp > typical && follower > typical / 2, `${[typical, sharp, follower]}`)
    // Nearly every step of a sharp player lands on the lit tile, so the keys it presses are the tiles it means.
    assert.ok(rateOf(row('sharp')) > 0.8, `${sharp} of ${row('sharp').steps}`)
    const film = readFileSync(join(dir, r.play.film))
    assert.equal(r.play.film, '.mpstudio/check/play.jpg')
    assert.deepEqual([...film.subarray(0, 3)], JPEG)
    const { width, height } = sizeOf(film)
    assert.ok(width <= OVERVIEW_SIZE.width && height <= OVERVIEW_SIZE.height && Math.ceil(width / 28) * Math.ceil(height / 28) <= 1568, `${width}x${height}`)
    for (const run of r.play.runs) for (const picture of run.pictures) assert.ok(existsSync(join(dir, picture.file)), picture.file)
    assert.ok(row('follower').pictures.some(p => /^player 0's (left|right) \+ /.test(p.says)), JSON.stringify(row('follower').pictures))
    assert.doesNotMatch(JSON.stringify(r), /PASS|FAIL/)
  })

  test('a game that breaks half way is told with the moment, and is no failure of the command', async () => {
    const { r, row, status } = await played({ crashAt: 6 }, '--who', 'typical')
    assert.deepEqual([status, r.ok, r.findings], [0, true, []])
    const { errors, numbers, lastChange, still } = row('typical')
    assert.deepEqual([errors[0].message, errors[0].count, numbers[0].to], ['uncaught: boom', 1, 6])
    assert.ok(Math.abs(errors[0].at - lastChange) < 400 && still.ms > 3000, JSON.stringify(row('typical')))
  })

  test('wrong arguments are refused before anything is played, and no picture is written through a link', async () => {
    const dir = lights()
    for (const [args, why] of [[['--who', 'winner'], /no simulated player "winner"/], [['--players', '9'], /from 1 to 4/], [['--seconds', '1'], /5 to 300/], [['--shots', 'x.json'], /two ways to play/], [['--layout', 'full'], /not declared/]]) {
      const { status, stderr } = await mpstudio(['playtest', dir, '--play', ...args])
      assert.equal(status, 1)
      assert.match(stderr, why)
    }
    assert.match((await mpstudio(['playtest', dir, '--seed', '4'])).stderr, /--seed belongs to `playtest --play`/)
    // A folder given with --out may hold a person's own files under the same names.
    const out = lights()
    mkdirSync(join(out, 'play'))
    for (const name of ['main.gd', 'idle-1.jpg', 'idle-best.jpg']) writeFileSync(join(out, 'play', name), 'x')
    assert.equal((await mpstudio(['playtest', out, '--play', '--seconds', '5', '--who', 'idle', '--out', out])).status, 0)
    assert.deepEqual(['main.gd', 'idle-1.jpg', 'idle-best.jpg'].map(name => readFileSync(join(out, 'play', name), 'latin1') === 'x'), [true, false, true])
    if (process.platform === 'win32') return
    const elsewhere = lights()
    mkdirSync(join(dir, '.mpstudio'))
    symlinkSync(join(elsewhere, 'dist'), join(dir, '.mpstudio', 'check'))
    const { status, stderr } = await mpstudio(['playtest', dir, '--play', '--seconds', '5', '--who', 'idle'])
    assert.equal(status, 1)
    assert.match(stderr, /not written through/)
    assert.equal(existsSync(join(elsewhere, 'dist', 'play')), false)
  })

  test('over MCP: the table and the film strip in one answer, and wrong arguments refused', async () => {
    const dir = lights()
    const { client, close } = await connectMcp({ args: ['--root', dir], env: temp(dir) })
    try {
      const { tools } = await client.listTools()
      assert.match(tools.find(t => t.name === 'playtest').description, /follower: .*never a pass or a fail, and no real person/)
      const call = (args) => client.callTool({ name: 'playtest', arguments: { projectDir: dir, ...args } }, undefined, { timeout: 60000 })
      let r = await call({ play: true, who: ['masher', 'follower'], players: 2, seconds: 6, seed: 3 })
      // Only a very busy computer needs more than the one call.
      while (r.structuredContent?.state === 'working') r = await call({ run: r.structuredContent.run })
      assert.equal(r.isError, undefined, JSON.stringify(r))
      assert.equal(r.structuredContent, undefined, 'a host would show its model only that, without the picture')
      assert.deepEqual(r.content.map(c => c.type), ['text', 'image'])
      const [{ text }, { data, mimeType }] = r.content
      assert.equal(mimeType, 'image/jpeg')
      assert.ok(Buffer.from(data, 'base64').equals(readFileSync(join(dir, '.mpstudio', 'check', 'play.jpg'))))
      assert.ok(text.startsWith(NOT_PEOPLE) && text.length < 6000, text)
      assert.match(text, /^masher +\| \d+ \(\d+\+\d+\) +\| /m)
      assert.ok(!text.includes(dir), 'no local folder')
      assert.match(text, /^film strip: \.mpstudio\/check\/play\.jpg, a row for each player; the pictures themselves are in \.mpstudio\/check\/play$/m)
      assert.doesNotMatch(text, /PASS|FAIL/)
      for (const [args, why] of [[{ play: true, who: ['x'] }, /no simulated player/], [{ play: true, shots: 'a.json' }, /two ways to play/], [{ seconds: 9 }, /belongs to play/], [{ run: 'play-9' }, /no such run/], [{ play: true, seconds: 2 }, /5 to 300|integer from 5/]]) {
        const refused = await call(args)
        assert.equal(refused.isError, true)
        assert.match(refused.content[0].text, why)
      }
    } finally { await close() }
  })

  test('over MCP a long run answers before a host gives up, goes on, and is asked for again', async () => {
    const dir = lights()
    const state = { root: dir, previews: new Map(), answerMs: 3000 }
    const playtest = createTools(state).find(t => t.name === 'playtest')
    const call = async (args) => { const began = Date.now(); const r = await playtest.run({ projectDir: dir, ...args }, { progress() {}, inTurn: (job) => job() }); return { ...r, took: Date.now() - began } }
    const first = await call({ play: true, who: ['typical'], seconds: 6, seed: 3 })
    assert.ok(first.took < 5000, `${first.took}`)
    assert.deepEqual([first.structured.state, first.structured.run, first.image], ['working', 'play-1', undefined])
    assert.ok(first.structured.tell.includes('run: "play-1"') && first.text === first.structured.tell)
    assert.match((await call({ play: true })).text, /still playing this project: ask for them with run: "play-1"/)
    // What plays is the game as it was built when the run began.
    rmSync(join(dir, 'dist'), { recursive: true })
    let last = first
    // A busy computer takes its time to start a browser.
    for (let i = 0; i < 40 && last.structured.state === 'working'; i++) last = await call({ run: 'play-1' })
    assert.equal(last.structured.ok, true, last.text)
    assert.ok(last.image && scoreOf(last.structured.play.runs[0]) > 5)
    assert.equal((await call({ run: 'play-1' })).text, last.text, 'an answer that got lost can be asked for again')
    assert.match((await call({ run: 'play-2' })).text, /no such run/)
  })

  test('two projects asked to play at once: each call answers in time with the id of its run, and another tool goes on beside them', async () => {
    const [one, two] = [lights(), lights()]
    const { server, close } = createMotionPadServer({ answerMs: 3000 })
    const client = new Client({ name: 'test', version: '0' }, { capabilities: {} })
    const [here, there] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(there), client.connect(here)])
    const call = async (name, args) => { const began = Date.now(); const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 60000 }); return { r, took: Date.now() - began } }
    const play = (dir, args = { play: true, who: ['typical'], seconds: 8, seed: 3 }) => call('playtest', { projectDir: dir, ...args })
    try {
      const first = await Promise.all([play(one), play(two), call('build', { projectDir: two })])
      assert.ok(first.every(({ took }) => took < 5500), first.map(({ took }) => took).join())
      const ids = first.slice(0, 2).map(({ r }) => r.structuredContent?.run)
      assert.deepEqual(ids.toSorted(), ['play-1', 'play-2'], JSON.stringify(first))
      for (const [i, dir] of [one, two].entries()) {
        let last = await play(dir, { run: ids[i] })
        for (let n = 0; n < 40 && last.r.structuredContent?.state === 'working'; n++) last = await play(dir, { run: ids[i] })
        assert.match(last.r.content[0].text, /^typical \| \d+/m)
      }
    } finally { await client.close(); await close() }
  })

  test('`clean` while they play takes away nothing of the result', async () => {
    const dir = lights()
    let cleaned
    const r = await playProject(dir, { who: ['typical'], seconds: 5, seed: 3, onStart: () => { cleaned = new Promise(ok => setTimeout(ok, 2500)).then(() => cleanProject(dir)) } })
    assert.deepEqual((await cleaned).removed, ['.mpstudio'])
    assert.ok(r.rows[0].steps > 5 && r.film && r.rows[0].pictures.length > 1)
    for (const { file } of r.rows[0].pictures) assert.ok(existsSync(file), file)
  })

  test('where steps made without looking pay, that is seen: such a game is not taken for the first one here', async () => {
    for (const options of [{ cost: 0 }, { rule: 'mash' }]) {
      const { row } = await played(options, '--players', '3', '--who', 'random,masher,typical')
      assert.equal(paysForAim(row), false, rates(row))
    }
  })
})
