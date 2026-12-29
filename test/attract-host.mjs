// A web site that shows a game in a frame, as a game site does: the site's page and the game are of
// two sites, the frame is sandboxed, may not start sound on its own and never gets the focus, and the
// game's answers carry the package rules' headers and name the one site that may frame them.
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { bootConfig, normalizePad } from '../src/core/pad.js'
import { ATTRACT_FILE, injectRuntime, RUNTIME_FILE, RUNTIME_ROUTE } from '../src/core/server.js'
import { CSP, extensionOf, MIME, SECURITY_HEADERS } from '../src/core/spec.js'

const SCRIPTS = [RUNTIME_FILE, ATTRACT_FILE].map(file => readFileSync(file, 'utf8'))

const SITE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>site</title><style>body{margin:0;background:#222}iframe{border:0;width:960px;height:540px}</style></head><body><script>
window.heard = []
let frame
addEventListener('message', (e) => heard.push({ data: e.data, origin: e.origin, ours: e.source === frame.contentWindow, at: performance.now() }))
window.show = (url) => {
  frame?.remove()
  frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin')
  frame.setAttribute('allow', 'fullscreen')
  frame.setAttribute('referrerpolicy', 'no-referrer')
  frame.src = url
  document.body.append(frame)
}
</script></body></html>`

async function listen(host, answer) {
  const server = http.createServer((req, res) => {
    answer(new URL(req.url, 'http://x').pathname).then(({ status = 200, headers = {}, body = '' }) => { res.writeHead(status, headers); res.end(body) }, () => { res.writeHead(500); res.end() })
  })
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok) })
  return { origin: `http://${host}:${server.address().port}`, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok) }) }
}

/**
 * source(path): the game's files (folderSource, mapSource); manifest: what its package says of it.
 * Returns { site, game (the two origins), entry, close(), and what the tests change before a load:
 * shown (whether the boot says attract), told (its attractOrigin) }.
 */
export async function startSite({ source, manifest = {}, entry = 'index.html' }) {
  const site = await listen('127.0.0.1', async () => ({ headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: SITE_PAGE }))
  const headers = { ...SECURITY_HEADERS, 'Content-Security-Policy': `${CSP}; frame-ancestors ${site.origin}` }
  const out = { site: site.origin, shown: true, told: site.origin }
  const game = await listen('localhost', async (path) => {
    if (path === RUNTIME_ROUTE) {
      const boot = { ...bootConfig(manifest.pad, { players: normalizePad(manifest.pad).players.min }), ...(out.shown ? { attract: true, attractOrigin: out.told } : {}) }
      return { headers: { ...headers, 'Content-Type': MIME['.js'] }, body: `window.__mpBoot=${JSON.stringify(boot)};\n${SCRIPTS.join('')}` }
    }
    const name = decodeURIComponent(path.slice(1))
    const type = MIME[extensionOf(name)]
    const body = name === 'manifest.json' ? Buffer.from(JSON.stringify(manifest)) : type ? await source(name) : null
    if (!body) return { status: 404, headers }
    return { headers: { ...headers, 'Content-Type': type }, body: extensionOf(name) === '.html' ? injectRuntime(body.toString('utf8')) : body }
  })
  return Object.assign(out, { game: game.origin, entry, close: () => Promise.all([site.close(), game.close()]) })
}

// Every AudioContext the game makes, to read what became of it.
const HEAR = `for (const name of ['AudioContext', 'webkitAudioContext']) {
  const Real = window[name]
  if (Real) window[name] = class extends Real { constructor(...how) { super(...how); (window.__contexts ??= []).push(this) } }
}`

/** Headless Chrome with the browser's own rules about sound: launchBrowser (check.js) lifts them. */
export async function startChrome() {
  const { chromium } = await import('playwright-core')
  const executablePath = process.env.MPSTUDIO_BROWSER
  return chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'], ...(executablePath ? { executablePath } : { channel: 'chrome' }) })
}

/**
 * The site's page with nothing in its frame yet. Playwright's own evaluate counts as a person's touch
 * and would unlock the sound, and it tells every page that it has the focus: here neither happens.
 */
export async function visit(browser, served) {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' })
  await context.addInitScript(HEAR)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error.message)))
  page.on('console', (line) => { if (line.type() === 'error') errors.push(line.text()) })
  const outer = await context.newCDPSession(page)
  await outer.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await page.goto(served.site)
  const evaluateIn = async (session, expression) => {
    const { result, exceptionDetails } = await session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  let inner = null
  const visitor = {
    page, errors,
    site: (expression) => evaluateIn(outer, expression),
    game: (expression) => evaluateIn(inner, expression),
    /** Puts the game in the frame, afresh; its page is loaded then. */
    async show() {
      const url = `${served.game}/${served.entry}`
      const there = page.waitForEvent('framenavigated', (frame) => frame.url() === url)
      await visitor.site(`heard.length = 0; show(${JSON.stringify(url)})`)
      inner = await context.newCDPSession(await there)
      while (await visitor.game('document.readyState') !== 'complete') await new Promise((ok) => setTimeout(ok, 20))
    },
    /** What the site has heard once `done(states)` holds, or after `ms`: [{ data, origin, ours, at }]. */
    async hears(done, ms) {
      const until = Date.now() + ms
      for (;;) {
        const heard = await visitor.site('heard')
        if (done(heard.map(({ data }) => data?.state)) || Date.now() > until) return heard
        await new Promise((ok) => setTimeout(ok, 50))
      }
    },
    close: () => context.close(),
  }
  return visitor
}
