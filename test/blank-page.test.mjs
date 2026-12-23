// A page whose script does not run: what the page itself says, what the server can tell about it,
// how long the done page of an export stays reachable, and what the command line and MCP report.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import * as gameServer from '../src/core/server.js'
import { startPreview } from '../src/core/workflow.js'
import { startDashboard } from '../src/dashboard/server.js'
import { followDonePage } from '../src/handoff/flows.js'
import { keyPageFlow } from '../src/handoff/key-flows.js'
import { startHandoff } from '../src/handoff/server.js'
import { answer, blankBrowserEnv, chrome, cleanProject, connectMcp, pageOf, request, spawnCli } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
// A test that waits for something broken code never does fails instead of running on.
const timeout = 300000
// What a test starts is closed whatever happens to the test: a server left open keeps this process from ending.
const started = []
const kept = (it) => { started.push(it); return it }
test.after(() => Promise.all(started.map(async (it) => { try { await it.close() } catch { /* closed already */ } })))
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-blank-${name}-`))
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const until = async (ok, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (ok()) return true; return false }
const text = (r) => r.content.map((c) => c.text).join('\n')

// What a browser sends when a person opens an address, and what its script sends next.
const OPENS = { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
const opens = (page) => request(page, { path: '/', headers: OPENS })
const asks = (page) => request(page, { path: '/api/state', token: true })
const DONE = { kind: 'done', file: 'g.mpsg', sizeBytes: 5, keyActions: ['protect', 'backup'] }

async function launch() {
  const { chromium } = await import('playwright-core')
  return kept(await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' }))
}

/** The page of `url` in a real browser, its script stopped the way something between the page and the server stops it. */
async function pageWithout(browser, url, blocked) {
  const context = await browser.newContext({ locale: 'zh-TW' })
  await context.route(blocked, (route) => route.abort())
  const page = await context.newPage()
  await page.goto(url)
  return page
}

test('every page Studio opens says in its own HTML what it is, that its script has not started, and what to do, in each language it has', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const main = (html) => /<main\b[\s\S]*<\/main>/.exec(html)[0]
  const handoff = main(read('../src/handoff/web/index.html'))
  const [en, zh] = ['en', 'zh-TW'].map((lang) => new RegExp(`<section[^>]* lang="${lang}">([\\s\\S]*?)</section>`).exec(handoff)?.[1])
  for (const part of [en, main(read('../src/dashboard/web/index.html'))]) {
    for (const want of [/Studio/, /script has not started/, /after the #/, /private/, /another browser/, /do not send it to anyone/]) assert.match(part, want)
  }
  for (const want of [/Studio/, /程式還沒有在這個瀏覽器裡啟動/, /# 後面的部分/, /無痕視窗/, /另一個瀏覽器/, /不要傳給別人/, /通行碼/]) assert.match(zh, want)
})

test('in a real browser: with its script stopped the page says so, the address bar still holds the whole address, and it works in another window', { skip, timeout }, async () => {
  const handoff = kept(await startHandoff({ model: DONE, openBrowser: false }))
  const dashboard = kept(await startDashboard({ projectDir: cleanProject(), keyFolder: join(temp('keys'), 'k') }))
  const browser = await launch()
  try {
    for (const [url, words] of [[handoff.url, '.unstarted[lang="zh-TW"]'], [dashboard.url, '.unstarted']]) {
      const page = await pageWithout(browser, url, '**/assets/app.js')
      await page.locator(words).waitFor({ state: 'visible', timeout: 60000 })
      assert.equal(page.url(), url, 'the advice to copy the address from the address bar holds')
    }
    // The person follows the advice.
    const other = await (await browser.newContext({ locale: 'zh-TW' })).newPage()
    await other.goto(handoff.url)
    await other.waitForSelector('#do-backup')
    assert.equal(await other.locator('.unstarted').count(), 0)
  } finally {
    await browser.close()
    await handoff.close()
    await dashboard.close()
  }
})

test('in a real browser: the words are held back for two seconds, so a page that starts as usual never flashes them; one whose text cannot be fetched keeps them', { skip, timeout }, async () => {
  const handoff = kept(await startHandoff({ model: DONE, openBrowser: false }))
  const browser = await launch()
  try {
    const page = await pageWithout(browser, handoff.url, '**/assets/app.js')
    // The animation is started again and its clock moved by hand, so a slow computer sees the same.
    const seen = await page.evaluate(() => {
      const words = document.querySelector('.unstarted')
      words.style.animation = 'none'
      void words.offsetWidth
      words.style.animation = ''
      const [held] = words.getAnimations()
      held.pause()
      return [0, 1000, 1990, 2000].map((ms) => { held.currentTime = ms; return getComputedStyle(words).visibility })
    })
    assert.deepEqual(seen, ['hidden', 'hidden', 'hidden', 'visible'])
    const textless = await pageWithout(browser, handoff.url, '**/assets/lang/*')
    await textless.locator('.unstarted').first().waitFor({ state: 'visible', timeout: 60000 })
  } finally {
    await browser.close()
    await handoff.close()
  }
})

test('the server tells a page that never started from one nobody opened and one that runs', { timeout }, async () => {
  const h = kept(await startHandoff({ model: DONE, openBrowser: false, pageGraceMs: 150 }))
  const dashboard = kept(await startDashboard({ projectDir: cleanProject(), keyFolder: join(temp('keys'), 'k'), pageGraceMs: 150 }))
  try {
    assert.equal(h.page.state, 'not-opened')
    await request(h, { path: '/' })
    assert.equal(h.page.state, 'not-opened', 'a program that looks at the address is not a browser')
    for (const page of [h, dashboard]) {
      await opens(page)
      assert.equal(page.page.state, 'opened')
      await request(page, { path: '/assets/app.js' })
      assert.equal(await page.page.settled(3000), 'no-script', 'a script file that was fetched has not run yet')
      await request(page, { path: '/assets/lang/en.json' })
      assert.equal(page.page.state, 'running')
      await opens(page)
      await wait(250)
      assert.equal(page.page.state, 'running', 'the person has a page that runs')
    }
  } finally {
    await h.close()
    await dashboard.close()
  }
})

test('done page: one that never started is not a closed tab; its address goes on working after each time it is opened', { timeout }, async () => {
  const page = kept(await startHandoff({ model: DONE, openBrowser: false }))
  try {
    let over = false
    const following = followDonePage(page, { done: DONE, shown: true, keyFolder: join(temp('keys'), 'k'), quietMs: 600, lingerMs: 3000 }).then((r) => { over = true; return r })
    await wait(1500)
    assert.equal(over, false, 'closed as if a tab had been closed')
    await opens(page)
    await wait(2000)
    assert.equal(over, false, 'a second try counts from when it was opened')
    // It starts in another browser: from now on it is an open tab with the whole limit ahead of it.
    for (let i = 0; i < 24; i++) { await asks(page); await wait(50) }
    assert.equal(over, false)
    // The tab is closed.
    const began = Date.now()
    assert.equal(await following, null)
    assert.ok(Date.now() - began < 1700, 'a tab that was closed ends the page at once, as before')
  } finally { await page.close() }
})

test('done page: one that never starts ends after the limit, and one no browser ever fetched ends sooner', { timeout }, async () => {
  for (const [open, least, most] of [[true, 2900, 9000], [false, 250, 2800]]) {
    const page = kept(await startHandoff({ model: DONE, openBrowser: false }))
    try {
      const began = Date.now()
      if (open) await opens(page)
      assert.equal(await followDonePage(page, { done: DONE, shown: true, keyFolder: join(temp('keys'), 'k'), quietMs: 50, lingerMs: 3000, unopenedMs: 300 }), null)
      const took = Date.now() - began
      assert.ok(took >= least && took < most, `opened ${open}: ended after ${took} ms`)
    } finally { await page.close() }
  }
})

test('done page: with a short --wait, opening the page once more restarts the whole limit, the page\'s own included', { timeout }, async () => {
  const page = kept(await startHandoff({ model: DONE, openBrowser: false, timeoutMs: 2000 }))
  let over = false
  const following = followDonePage(page, { done: DONE, shown: true, keyFolder: join(temp('keys'), 'k'), timeoutMs: 2000 }).then(() => { over = true })
  await wait(1300)
  await opens(page)
  await wait(1200)
  assert.equal(over, false, 'ended although the page had just been opened')
  assert.equal((await opens(page)).status, 200)
  await following
})

test('a step nobody answered says how far its page came', { timeout }, async () => {
  const folder = join(temp('keys'), 'k')
  await createAuthorKey(folder)
  for (const [act, want] of [[() => {}, /; no browser fetched the page$/], [opens, /; a browser fetched the page, but its script never started there$/], [asks, /nothing was changed$/]]) {
    const flow = await keyPageFlow({ task: 'backup', keyFolder: folder, openBrowser: false, timeoutMs: 600, start: (options) => startHandoff({ ...options, pageGraceMs: 100 }) })
    await act(pageOf(flow.url))
    const r = await flow.done
    assert.equal(r.reason, 'timeout')
    assert.match(r.message, want)
  }
})

test('the command line says once that the page did not start, without its address; MCP says it in handoff_status', { timeout }, async () => {
  const folder = join(temp('keys'), 'k')
  await createAuthorKey(folder)
  const env = { MPSTUDIO_KEY_DIR: folder, MPSTUDIO_STATE_DIR: temp('state') }
  const cli = spawnCli(['key', 'backup'], env)
  kept({ close: () => cli.child.kill() })
  try {
    const line = await cli.waitFor(/^waiting-for-person: key-backup/)
    const page = pageOf(line.slice(line.indexOf('http')))
    await opens(page)
    const said = await cli.waitFor(/^page: a browser fetched the page/, 15000)
    assert.match(said, /its script has not started there.*private window or in another browser/)
    assert.ok(!said.includes('127.0.0.1') && !said.includes(page.token))
    await answer(page, { cancel: true })
    assert.equal(await cli.exited, 3)
  } finally { cli.child.kill() }

  const mcp = kept(await connectMcp({ env }))
  try {
    const started = await mcp.client.callTool({ name: 'key_backup', arguments: {} })
    const page = pageOf(started.structuredContent.url)
    const status = (waitSeconds) => mcp.client.callTool({ name: 'handoff_status', arguments: { handoff: started.structuredContent.handoff, waitSeconds } })
    assert.equal((await status(0)).structuredContent.pageState, 'not-opened')
    await opens(page)
    const blank = await status(7)
    assert.deepEqual([blank.structuredContent.state, blank.structuredContent.pageState], ['waiting-for-person', 'no-script'])
    assert.match(text(blank), /\npage: a browser fetched the page/)
    await asks(page)
    const runs = await status(0)
    assert.equal(runs.structuredContent.pageState, 'running')
    assert.doesNotMatch(text(runs), /\npage:/)
  } finally { await mcp.close() }
})

/** A game folder whose page calls ready() or not. */
function game(ready) {
  const dir = temp('game')
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'blank', title: 'Blank', version: '0.1.0', entry: 'index.html', tags: ['arcade'] }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><html><head><title>g</title></head><body><script src="main.js"></script></body></html>')
  writeFileSync(join(dir, 'dist', 'main.js'), `${ready ? 'MotionPad.ready()' : ''}\nconsole.debug('from the game')`)
  return dir
}

test('in a real browser: the preview knows a game that got ready, one that never does, and one whose scripts do not run', { skip, timeout }, async () => {
  const { gamePageNote, startGameServer, watchPage } = gameServer
  const browser = await launch()
  try {
    const states = async (dir, blocked) => {
      const seen = []
      const page = watchPage({ eachLoad: true, graceMs: 700, onChange: (s) => seen.push(s) })
      const { served } = await startPreview(dir, { page })
      kept(served)
      const lines = []
      const tab = blocked ? await pageWithout(browser, served.url, blocked) : await browser.newPage()
      if (!blocked) { tab.on('console', (m) => lines.push(m.text())); await tab.goto(served.url) }
      const last = await page.settled(3000)
      await served.close()
      return { seen, last, lines }
    }
    const good = await states(game(true))
    assert.deepEqual(good.seen, ['opened', 'running', 'ready'])
    assert.ok(good.lines.includes('from the game'), 'the game\'s own console lines go through')
    const stopped = await states(game(true), '**/__motionpad/runtime.js*')
    assert.deepEqual(stopped.seen, ['opened', 'no-script'])
    assert.match(gamePageNote('no-script'), /did not ask for the MotionPad runtime/)

    const seen = []
    const page = watchPage({ eachLoad: true, onChange: (s) => seen.push(s) })
    const source = async (path) => (path === 'index.html' ? Buffer.from('<html><head></head><body></body></html>') : null)
    const served = kept(await startGameServer({ source, manifest: async () => Buffer.from('{}'), page, readyWaitMs: 300 }))
    await (await browser.newPage()).goto(served.url)
    assert.equal(await page.settled(5000), 'not-ready')
    await served.close()
    assert.match(gamePageNote('not-ready'), /did not call MotionPad\.ready\(\)/)
  } finally { await browser.close() }
})

test('only a preview watches the page: without it the runtime is served as it is, and the page route does not exist', { timeout }, async () => {
  const { RUNTIME_FILE, startGameServer, watchPage } = gameServer
  const source = async () => Buffer.from('<html><head></head></html>')
  const manifest = async () => Buffer.from('{}')
  const post = (served, body, headers = {}) => new Promise((ok, bad) => {
    const url = new URL('/__motionpad/page', served.origin)
    const req = http.request(url, { method: 'POST', headers: { 'content-type': 'application/json', origin: served.origin, ...headers } }, (res) => { res.resume(); ok(res.statusCode) })
    req.on('error', bad)
    req.end(body)
  })
  const plain = kept(await startGameServer({ source, manifest }))
  const page = watchPage({ eachLoad: true })
  const watched = kept(await startGameServer({ source, manifest, page }))
  try {
    const runtime = readFileSync(RUNTIME_FILE, 'utf8')
    assert.ok((await (await fetch(`${plain.origin}/__motionpad/runtime.js`)).text()).endsWith(runtime))
    assert.ok((await (await fetch(`${watched.origin}/__motionpad/runtime.js`)).text()).includes(runtime))
    assert.equal(await post(plain, '{"state":"ready"}'), 405)
    assert.equal(await post(watched, '{"state":"ready"}', { origin: 'http://127.0.0.1:1' }), 403)
    assert.equal(await post(watched, '{"state":"anything"}'), 204)
    assert.equal(page.state, 'running', 'a word that is not one of the page\'s is not a state')
    assert.equal(await post(watched, '{"state":"ready"}'), 204)
    assert.equal(page.state, 'ready')
  } finally {
    await plain.close()
    await watched.close()
  }
})

test('preview on the command line and over MCP says when the game\'s page did not start', { timeout }, async () => {
  const dir = game(true)
  const cli = spawnCli(['preview', dir])
  kept({ close: () => cli.child.kill() })
  try {
    const url = new URL((await cli.waitFor(/^open http/)).slice(5))
    const load = () => request({ port: url.port }, { path: url.pathname, headers: OPENS })
    await load()
    assert.match(await cli.waitFor(/^page: /, 15000), /^page: a browser fetched the game's page.*private window/)
  } finally { cli.child.kill() }

  const mcp = kept(await connectMcp({ env: { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') } }))
  try {
    const start = () => mcp.client.callTool({ name: 'preview', arguments: { projectDir: dir, action: 'start' } })
    const first = await start()
    assert.equal(first.structuredContent.pageState, 'not-opened')
    const url = new URL(first.structuredContent.addresses[0].url)
    await request({ port: url.port }, { path: url.pathname, headers: OPENS })
    let now
    assert.ok(await until(() => { start().then((r) => { now = r }); return now?.structuredContent.pageState === 'no-script' }, 15000))
    assert.match(text(now), /\npage: a browser fetched the game's page/)
  } finally { await mcp.close() }
})

test('over MCP the dashboard and the preview say at once that the page they opened did not start', { skip: process.platform === 'win32' && 'the opener is named by its full path there', timeout }, async () => {
  const mcp = kept(await connectMcp({ env: blankBrowserEnv({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') }) }))
  const dir = game(true)
  try {
    const dashboard = await mcp.client.callTool({ name: 'dashboard', arguments: { projectDir: dir } })
    assert.deepEqual(dashboard.structuredContent, { opened: true, pageState: 'no-script' })
    assert.match(text(dashboard), /\npage: a browser fetched the page/)
    const preview = await mcp.client.callTool({ name: 'preview', arguments: { projectDir: dir, action: 'start', open: true } })
    assert.deepEqual([preview.structuredContent.opened, preview.structuredContent.pageState], [true, 'no-script'])
    assert.match(text(preview), /\npage: a browser fetched the game's page/)
  } finally { await mcp.close() }
})
