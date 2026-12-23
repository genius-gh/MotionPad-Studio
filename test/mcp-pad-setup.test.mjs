// A project with pad-setup.json through the MCP tools an agent uses: check judges the file as the
// package reader will, and preview gives the page that plays its steps.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { SETUP_DATA_ROUTE } from '../src/core/server.js'
import { chrome, connectMcp } from './helpers.mjs'

const VECTORS = JSON.parse(readFileSync(new URL('./fixtures/pad-setup/vectors.json', import.meta.url), 'utf8')).vectors
const { gameLayouts: [DIAG2], padSetup: SETUP } = VECTORS.find(v => v.name.startsWith('diag2: two crosses'))

function project() {
  const dir = temp('game')
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><meta charset="utf-8"><title>s</title><h1>Step</h1><script src="game.js"></script>')
  writeFileSync(join(dir, 'dist', 'game.js'), "let n = 0\nMotionPad.on('down', () => { document.querySelector('h1').textContent = ++n })\nwindow.__probe = () => ({ state: 'play', n })\nMotionPad.ready()\n")
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'setup', title: 'Set-up', version: '1.0.0', entry: 'index.html', players: [1, 2], tags: ['rhythm'], languages: ['en'], pad: { layouts: ['cross2', DIAG2], players: { min: 1, max: 2 } }, padSetup: 'pad-setup.json' }))
  writeFileSync(join(dir, 'pad-setup.json'), JSON.stringify(SETUP))
  return dir
}
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-mcp-setup-${name}-`))
const connect = (dir) => connectMcp({ args: ['--root', dir], env: { MPSTUDIO_KEY_DIR: temp('key'), MPSTUDIO_STATE_DIR: temp('state') } })
const text = (r) => r.content.map(c => c.text).join('\n')
const codes = (r) => r.structuredContent.findings.map(f => f.code).filter(c => /PAD|PLAY/.test(c))

test('MCP check takes a good pad-setup.json, and refuses a broken one with the reason and what to do', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const dir = project()
  const { client, close } = await connect(dir)
  const check = () => client.callTool({ name: 'check', arguments: { projectDir: dir } }, undefined, { timeout: 180000 })
  try {
    const good = await check()
    assert.ok(!good.isError, text(good))
    assert.deepEqual(codes(good), ['W_MIN_PLAY'])
    assert.match(text(good), /MotionPad Play 1\.1\.0 or newer because it carries pad-setup\.json/)

    writeFileSync(join(dir, 'pad-setup.json'), JSON.stringify({ ...SETUP, layouts: { diag2: { steps: [] } } }))
    const broken = await check()
    assert.equal(broken.isError, true)
    assert.deepEqual(codes(broken), ['E_PAD_SETUP'])
    const [finding] = broken.structuredContent.findings.filter(f => f.code === 'E_PAD_SETUP')
    assert.match(finding.message, /diag2/)
    assert.match(finding.next, /pad-setup\.json/)
    assert.ok(!text(broken).includes(dir), 'no path of the project folder')
  } finally { await close() }
})

test('MCP preview gives a set-up address for the layout the file has steps for, and the page follows the file', async () => {
  const dir = project()
  const { client, close } = await connect(dir)
  const preview = (action) => client.callTool({ name: 'preview', arguments: { projectDir: dir, action } })
  try {
    const started = await preview('start')
    assert.ok(!started.isError, text(started))
    const { addresses } = started.structuredContent
    assert.deepEqual(addresses.map(a => [a.layout, a.setup !== undefined]), [['cross2', false], ['diag2', true]])
    const setup = new URL(addresses[1].setup)
    assert.equal(setup.hostname, '127.0.0.1')
    const page = await fetch(setup)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type'), /html/)

    const steps = async () => (await fetch(new URL(SETUP_DATA_ROUTE, setup))).json()
    const given = await steps()
    assert.equal(given.ok, true)
    assert.deepEqual(given.layouts.diag2.steps, SETUP.layouts.diag2.steps)
    assert.deepEqual(await (await fetch(new URL('/pad-setup.json', setup))).json(), SETUP, 'the game reads the same file')
    writeFileSync(join(dir, 'pad-setup.json'), '{')
    const after = await steps()
    assert.equal(after.ok, false)
    assert.match(after.reason, /pad-setup\.json/)
    assert.equal((await preview('stop')).structuredContent.running, false)
  } finally { await close() }
})
