import assert from 'node:assert/strict'
import { STAMP } from '../src/core/output-folder.js'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { staticChecks } from '../src/core/check.js'
import { cleanProject } from '../src/core/clean.js'
import { devicePasses } from '../src/core/host-session.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { createProject } from '../src/core/create.js'
import { SHOTS_EXAMPLE } from '../src/core/findings.js'
import { playersListProblem } from '../src/core/pad.js'
import { listFiles } from '../src/core/package.js'
import { parseShots, parseShotsText } from '../src/core/shots.js'
import { suggestPath } from '../src/core/spec.js'
import { chrome, cleanProject as fixtureProject, connectMcp, run } from './helpers.mjs'
import { addGenreTag } from './kit-helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))

test('top-level players: 1 and/or 2 pass; anything else gets a message that points at pad.players', () => {
  for (const ok of [undefined, [1], [2], [1, 2]]) assert.equal(playersListProblem(ok), null)
  const pad = { layouts: ['pairs4'], players: { min: 2, max: 4 } }
  for (const bad of [[2, 3, 4], 4, { min: 2, max: 4 }, [], [3], [2, 2]]) {
    const message = playersListProblem(bad, pad)
    assert.match(message, /^game\.json: "players" is /)
    assert.match(message, /only lists the counts 1 and\/or 2/)
    assert.match(message, /"players": \{ "min": 2, "max": 4 \}/)
  }
})

test('a game for 2 to 4 players declares [2] plus pad.players and the check path accepts it', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const dir = join(temp('players'), 'g')
  await createProject({ dir })
  addGenreTag(dir)
  const config = JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ ...config, players: [2, 3, 4], pad: { layouts: ['pairs4'], players: { min: 2, max: 4 } } }))
  const bad = run(['check', dir])
  assert.equal(bad.status, 1)
  assert.match(bad.stdout, /game\.json: "players" is \[2,3,4\]/)
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ ...config, players: [2], pad: { layouts: ['pairs4'], players: { min: 2, max: 4 } } }))
  const started = Date.now()
  const good = run(['check', dir])
  // Which passes finished, and when each file was written, for a failure seen only on another system.
  const passes = () => {
    const state = join(dir, '.mpstudio', 'check')
    const files = readdirSync(state).map(f => `${f} +${((statSync(join(state, f)).mtimeMs - started) / 1000).toFixed(1)} s`)
    try { const r = JSON.parse(readFileSync(join(state, 'report.json'), 'utf8')); return `${files.join(', ')}\n${JSON.stringify({ host: r.host, screens: r.screens })}` } catch (e) { return `${files.join(', ')}\nno report: ${e.message}` }
  }
  assert.equal(good.status, 0, `${good.stdout}${good.stderr}\n${good.status === 0 ? '' : passes()}`)
})

test('the host-mode passes run one game page at a time, each closed before the next opens', { skip: chrome ? false : 'no system Chrome' }, async () => {
  // Every page asks for a file named after its width ten times a second; the server logs each as a 404.
  const dir = temp('one-page')
  writeFileSync(join(dir, 'index.html'), '<!doctype html>\n<html><head><meta charset="utf-8"><title>p</title></head><body><script src="main.js"></script></body></html>')
  writeFileSync(join(dir, 'main.js'), "setInterval(() => fetch('alive-' + innerWidth + '.txt').catch(() => {}), 100)\nMotionPad.ready()")
  const lines = []
  const served = await startGameServer({ source: folderSource(dir), manifest: () => Buffer.from('{}'), entry: 'index.html', log: (line) => lines.push(line) })
  try {
    await devicePasses(served, { pad: undefined, layoutIds: ['full'], outDir: temp('one-page-out'), keyboard: new Map([['full', { advanced: true, ids: [] }]]) })
  } finally {
    await served.close()
  }
  const widths = lines.map(l => /alive-(\d+)\.txt/.exec(l)?.[1]).filter(Boolean)
  const order = widths.filter((w, i) => w !== widths[i - 1])
  assert.deepEqual(order, ['1280', '915', '1024'], `the order the pages asked in: ${order.join(' ')}`)
})

test('a file name with capitals or spaces fails with its name and a kebab-case spelling', async () => {
  assert.equal(suggestPath('assets/Player Sprite.PNG'), 'assets/player-sprite.png')
  assert.equal(suggestPath('playerSprite_2.png'), 'player-sprite_2.png')
  assert.equal(suggestPath('Fonts/My Font (bold).woff2'), 'fonts/my-font-bold.woff2')
  const { errors } = await staticChecks(new Map([['assets/Player Sprite.PNG', Buffer.from('x')], ['ok-file.png', Buffer.from('x')]]))
  assert.equal(errors.length, 1)
  assert.match(errors[0], /^assets\/Player Sprite\.PNG: file names may only use lower-case/)
  assert.match(errors[0], /rename it to "assets\/player-sprite\.png"/)

  const dir = temp('names')
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'My Image.png'), 'x')
  const { problems } = await listFiles(join(dir, 'dist'))
  assert.match(problems[0], /rename it to "my-image\.png"/)
})

test('clean removes build output and the Godot cache, keeps sources and packages, and refuses a source folder as dist', async () => {
  const dir = join(temp('clean'), 'g')
  await createProject({ dir })
  for (const sub of ['dist', '.mpstudio/check']) mkdirSync(join(dir, sub), { recursive: true })
  writeFileSync(join(dir, 'dist', 'index.html'), 'x')
  writeFileSync(join(dir, 'dist', STAMP), '')
  writeFileSync(join(dir, 'g.mpsg'), 'keep')
  const { removed } = await cleanProject(dir)
  assert.deepEqual(removed.sort(), ['.mpstudio', 'dist'])
  assert.ok(existsSync(join(dir, 'g.mpsg')) && existsSync(join(dir, 'src', 'main.js')) && existsSync(join(dir, 'game.json')))
  assert.deepEqual((await cleanProject(dir)).removed, [])

  const godot = join(temp('clean'), 'gd')
  await createProject({ dir: godot, kit: 'godot' })
  mkdirSync(join(godot, 'project', '.godot'), { recursive: true })
  assert.deepEqual((await cleanProject(godot)).removed, ['project/.godot'])
  assert.ok(existsSync(join(godot, 'project', 'project.godot')))

  const config = JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ ...config, dist: 'src' }))
  await assert.rejects(cleanProject(dir), /source folder/)
  assert.ok(existsSync(join(dir, 'src', 'main.js')))
})

test('clean leaves dist alone when the project has no build step (dist is then the game itself)', async () => {
  const dir = fixtureProject()
  mkdirSync(join(dir, '.mpstudio'))
  assert.deepEqual((await cleanProject(dir)).removed, ['.mpstudio'])
  assert.ok(existsSync(join(dir, 'dist', 'index.html')))
})

test('the clean command works from the command line', async () => {
  const dir = join(temp('clean-cli'), 'g')
  await createProject({ dir })
  mkdirSync(join(dir, 'dist'))
  const r = run(['clean', dir])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /removed dist/)
  assert.ok(!existsSync(join(dir, 'dist')))
})

test('a shots file is checked step by step', () => {
  assert.equal(parseShots({ steps: [{ shot: 'a' }, { cell: 5 }, { wait: 10 }, { waitFor: { state: 'play' }, timeoutMs: 100 }] }).length, 4)
  const bad = (steps, re) => assert.throws(() => parseShots({ steps }), re)
  bad([{ shot: 'A' }], /shot name/)
  bad([{ shot: 'a' }, { shot: 'a' }], /used twice/)
  bad([{ cell: 0 }], /cell is 1 to 9/)
  bad([{ cell: 1, wait: 5 }], /exactly one of/)
  bad([{ wait: 999999 }], /wait is 0 to/)
  bad([{ waitFor: {} }], /waitFor is an object/)
  bad([{ shot: 'a', extra: 1 }], /unknown key/)
  bad([], /1 to 200 steps/)
})

test('a wrong shots file gets a correct one to copy, from the command line and over MCP', async () => {
  assert.equal(parseShotsText(SHOTS_EXAMPLE).length, 11)
  const dir = join(temp('shots-wrong'), 'g')
  assert.equal(run(['create', dir]).status, 0)
  const { client, close } = await connectMcp({ args: ['--root', dir], env: { MPSTUDIO_KEY_DIR: temp('shots-key'), MPSTUDIO_STATE_DIR: temp('shots-state') } })
  try {
    for (const [text, says] of [
      ['{ "steps": [ { "cell": [4, 6] } ] }', /step 1: cell is 1 to 9; several tiles at once are \{ "cells": \[4, 6\] \}/],
      ['{ "steps": [ { "press": 4 } ] }', /step 1 needs exactly one of open, cell, cells, down, up, wait, waitFor, shot, reload/],
      ['[ { "cell": 4 } ]', /"steps"/],
      ['{ steps: [] }', /not JSON/],
    ]) {
      writeFileSync(join(dir, 'wrong.json'), text)
      const j = JSON.parse(run(['playtest', dir, '--shots', join(dir, 'wrong.json'), '--json']).stdout)
      const over = await client.callTool({ name: 'playtest', arguments: { projectDir: dir, shots: 'wrong.json' } })
      for (const error of [j.error, over.structuredContent.error]) {
        assert.equal(error.code, 'E_SHOTS_FILE', text)
        assert.match(error.message, says)
        assert.ok(error.next.includes(SHOTS_EXAMPLE), error.next)
        assert.doesNotMatch(error.next, /doctor/)
      }
    }
    const none = JSON.parse(run(['playtest', dir, '--shots', join(dir, 'none.json'), '--json']).stdout).error
    assert.equal(none.code, 'E_SHOTS_FILE')
    assert.match(none.next, /a shots file that exists/)
  } finally {
    await close()
  }
})

test('playtest --shots writes the named screenshots; a bad shots file stops before any browser starts', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const dir = join(temp('shots-cli'), 'g')
  await createProject({ dir })
  assert.equal(run(['build', dir]).status, 0)
  writeFileSync(join(dir, 'shots.json'), JSON.stringify({ steps: [{ shot: 'first' }, { cell: 5 }, { wait: 200 }, { shot: 'second' }] }))
  const r = run(['playtest', dir, '--shots', join(dir, 'shots.json')])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /shot: .*first\.png/)
  assert.ok(existsSync(join(dir, '.mpstudio', 'check', 'shots', 'second.png')))
  writeFileSync(join(dir, 'bad.json'), '{"steps":[{"shot":"Bad"}]}')
  const bad = run(['playtest', dir, '--shots', join(dir, 'bad.json')])
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /shot name/)
})
