// The sessions a compatible phone app would run: the runtime in host mode, steps delivered as host
// messages, no pointer or keyboard input (the app's game view takes no touches); then the game at
// a phone and a tablet screen size.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { browserLabel, closeBrowser, holdings, launchBrowser, waitFor, watchPage } from './check.js'
import { foldEchoes, makeFinding, tagLayout } from './findings.js'
import { startBlockedNote } from './hint.js'
import { bootConfig } from './pad.js'

// An Android web view's user agent, without a device name: games that sniff for a phone see one.
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36'
export const SCREENS = Object.freeze([
  Object.freeze({ name: 'phone 20:9', width: 915, height: 412 }),
  Object.freeze({ name: 'tablet 4:3', width: 1024, height: 768 }),
])
const STEP_CELLS = [1, 2, 3, 4, 6, 7, 8, 9]
// Share of pixels that may change between two screenshots of a paused game (a blinking label).
const PAUSE_MOVED = 0.02
// Share of the screen the largest canvas must cover, and share of it that may lie off screen.
const FIT_COVER = 0.9
const FIT_CUT = 0.02
// A compatible app sends its own display language; the playtest plays as an English one.
const HOST_LANGUAGE = 'en'

// Installed before the runtime. With window.__mpHost present the runtime is hosted: it posts to
// it and takes the host's messages on its onmessage, as in an Android web view. Pointer listeners
// the page adds are listed for the tap-wait check; this runs after the watch script, whose own
// click listener is not the game's.
const HOST_SCRIPT = `(() => {
  window.__mpHost = { postMessage(text) { try { window.__mpsgHost(String(text)) } catch {} }, onmessage: null }
  const POINTER = /^(?:pointer(?:down|up)|touch(?:start|end)|mouse(?:down|up)|click)$/
  const seen = []
  Object.defineProperty(window, '__mpsgPointer', { value: seen })
  const add = EventTarget.prototype.addEventListener
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (POINTER.test(String(type)) && seen.length < 50) {
      const where = this === window ? 'window' : this === document ? 'document' : this === document.body ? 'body' : this && this.tagName ? String(this.tagName).toLowerCase() : 'other'
      const entry = type + ' on ' + where
      if (!seen.includes(entry)) seen.push(entry)
    }
    return add.call(this, type, ...rest)
  }
})()`

const FIT_PROBE = () => {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const root = document.documentElement
  const scrolls = root.scrollWidth > vw + 1 || root.scrollHeight > vh + 1
  let best = null
  for (const c of document.querySelectorAll('canvas')) {
    const r = c.getBoundingClientRect()
    if (!best || r.width * r.height > best.width * best.height) best = r
  }
  if (!best || best.width * best.height === 0) return { vw, vh, scrolls, canvas: false }
  const visible = Math.max(0, Math.min(best.right, vw) - Math.max(best.left, 0)) * Math.max(0, Math.min(best.bottom, vh) - Math.max(best.top, 0))
  return { vw, vh, scrolls, canvas: true, cover: visible / (vw * vh), cut: 1 - visible / (best.width * best.height), w: Math.round(best.width), h: Math.round(best.height) }
}

// Runs in a blank page: the share of pixels that differ between two PNG screenshots.
const PIXEL_DIFF = async ([a, b]) => {
  const pixels = async (b64) => {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')
    g.drawImage(bitmap, 0, 0)
    return g.getImageData(0, 0, bitmap.width, bitmap.height).data
  }
  const x = await pixels(a)
  const y = await pixels(b)
  if (x.length !== y.length) return 1
  let changed = 0
  for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 48) changed++
  return changed / (x.length / 4)
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const nowUs = () => Number(process.hrtime.bigint() / 1000n)

/** Whether a session's probe samples changed: true, false, or null when there were none to compare. */
export function probesAdvanced(probes) {
  const values = probes.filter(p => p.value !== undefined).map(p => JSON.stringify(p.value))
  if (values.length < 2) return null
  return values.some(v => v !== values[0])
}

const idOf = (f) => `${f.code}|${f.key ?? f.message}`

/** What the host-mode passes need from a keyboard session: whether its probe changed, and what it found. */
export const keyboardSummary = (session) => ({ advanced: probesAdvanced(session.probes), ids: session.findings.map(idOf) })

/**
 * A page in host mode. The host side follows a compatible app's order: its first message from
 * the runtime is answered with `config` (layout, seats and display language) and `status`; every `sync` gets a
 * `clock` reply in microseconds of the host's own clock. Returns { page, received, deliver }.
 */
async function openHosted(browser, served, { viewport, layout, seats, add, addEcho }) {
  const context = await browser.newContext({ viewport, userAgent: PHONE_UA, hasTouch: true, serviceWorkers: 'block', permissions: [] })
  const received = []
  let page = null
  let queue = Promise.resolve()
  const deliver = (message) => {
    const text = JSON.stringify(message)
    queue = queue.then(() => page.evaluate((t) => { const h = window.__mpHost; if (h && typeof h.onmessage === 'function') h.onmessage({ data: t }) }, text)).catch(() => {})
    return queue
  }
  let connected = false
  const clock = { replies: 0 }
  const onMessage = (text) => {
    if (received.length < 400) received.push(text)
    let m
    try { m = JSON.parse(text) } catch { return }
    if (!connected) {
      connected = true
      deliver({ t: 'config', source: 'mat', host: 'mpstudio host-mode playtest', layout, seats, language: HOST_LANGUAGE })
      deliver({ t: 'status', state: 'listening' })
    }
    if (m && m.t === 'sync') { clock.replies++; deliver({ t: 'clock', n: m.n, hostTimeUs: nowUs() }) }
  }
  page = await watchPage(context, served, {
    add,
    addEcho,
    before: async (c) => {
      await c.exposeBinding('__mpsgHost', (_source, text) => onMessage(String(text)))
      await c.addInitScript(HOST_SCRIPT)
    },
  })
  const query = `?layout=${encodeURIComponent(layout.id)}&seats=${seats.join(',')}`
  await page.goto(`${served.url}${query}`, { waitUntil: 'load', timeout: 30000 })
  return { context, page, received, deliver, clock }
}

function collector() {
  const findings = []
  const echoes = new Map()
  const add = (code, message, extra) => { const f = makeFinding(code, message, extra); findings.push(f); return f }
  const addEcho = (code, message, echo, extra) => echoes.set(add(code, message, extra), echo)
  return { add, addEcho, done: () => foldEchoes(findings, echoes) }
}

const probeValue = (page) => page.evaluate(() => {
  if (typeof window.__probe !== 'function') return { absent: true }
  try { return { value: JSON.parse(JSON.stringify(window.__probe())) } } catch (e) { return { threw: String(e && e.message || e) } }
})

/** One host-mode session on one layout. Raw findings come back untagged, as the page reported them. */
async function hostSession(browser, served, { layout, seats, outDir, keyboardAdvanced, scratch }) {
  const c = collector()
  const out = { layout: layout.id, probes: [], received: [], pointer: [], notes: [], extra: [], screenshot: null }
  const { context, page, received, deliver, clock } = await openHosted(browser, served, { viewport: { width: 1280, height: 720 }, layout, seats, add: c.add, addEcho: c.addEcho })
  try {
    return await hostSteps({ page, received, deliver, clock, layout, seats, outDir, keyboardAdvanced, scratch, c, out })
  } finally {
    await context.close().catch(() => {})
  }
}

async function hostSteps({ page, received, deliver, clock, layout, seats, outDir, keyboardAdvanced, scratch, c, out }) {
  out.received = received
  out.clock = clock
  const ready = await waitFor(() => received.includes('{"t":"ready"}'), 10000)
  const sample = async (at) => { const r = await probeValue(page); if (r.value !== undefined) out.probes.push({ at, value: r.value }) }
  if (!ready) {
    out.extra.push(makeFinding('E_HOST_READY_TIMEOUT', 'host mode: MotionPad.ready() was not called within 10 s of load', { key: 'host-ready' }))
  } else {
    // The app delivers steps only once the game said ready and input is live.
    const step = async (cell) => {
      await deliver({ t: 'edge', kind: 'down', cell, strength: 0.8, hostTimeUs: nowUs() })
      await sleep(80)
      await deliver({ t: 'edge', kind: 'up', cell, strength: 0, hostTimeUs: nowUs() })
      await sleep(170)
    }
    await sample('host ready')
    await sleep(500)
    for (const cell of STEP_CELLS) await step(cell)
    // A seat of two cells confirms a menu by stepping both together, as a player would.
    for (const g of seats) {
      const cells = Object.values(layout.groups[g]?.cells ?? {})
      if (cells.length !== 2) continue
      for (const cell of cells) {
        await deliver({ t: 'edge', kind: 'down', cell, strength: 0.8, hostTimeUs: nowUs() })
        await sleep(30)
      }
      await sleep(80)
      for (const cell of cells) await deliver({ t: 'edge', kind: 'up', cell, strength: 0, hostTimeUs: nowUs() })
      await sleep(400)
    }
    await sample('host steps')
    // Input stops while a cell is held: `up` for every held cell, then `pause`, then the status.
    await deliver({ t: 'edge', kind: 'down', cell: STEP_CELLS[0], strength: 0.8, hostTimeUs: nowUs() })
    await sleep(150)
    await deliver({ t: 'edge', kind: 'up', cell: STEP_CELLS[0], strength: 0, hostTimeUs: nowUs() })
    await deliver({ t: 'pause' })
    await deliver({ t: 'status', state: 'off' })
    await sleep(300)
    const a = (await page.screenshot()).toString('base64')
    await sleep(700)
    const b = (await page.screenshot()).toString('base64')
    await sample('host paused')
    const moved = await scratch.evaluate(PIXEL_DIFF, [a, b]).catch(() => 0)
    if (moved > PAUSE_MOVED) out.extra.push(makeFinding('W_HOST_PAUSE_IGNORED', `host mode: ${Math.round(moved * 100)}% of the screen changed during 0.7 s after "pause"`, { key: 'host-pause' }))
    await deliver({ t: 'status', state: 'listening' })
    await deliver({ t: 'resume' })
    await sleep(500)
    for (const cell of STEP_CELLS.slice(0, 2)) await step(cell)
    await sample('host resumed')
    out.pointer = await page.evaluate(() => window.__mpsgPointer ?? []).catch(() => [])
    const advanced = probesAdvanced(out.probes)
    if (advanced === false && keyboardAdvanced === true) {
      if (out.pointer.length) out.extra.push(makeFinding('W_HOST_WAITS_FOR_TAP', `host mode: the steps did not change window.__probe() (they did with the keyboard), and the game listens for ${out.pointer.slice(0, 4).join(', ')}: it may be waiting for a tap, which a compatible app never delivers`, { key: 'host-tap' }))
      else out.extra.push(makeFinding('W_HOST_NO_PROGRESS', 'host mode: the steps did not change window.__probe(), though the same steps did with the keyboard', { key: 'host-progress' }))
    }
    if (advanced === null) out.notes.push('host mode: no window.__probe() samples; whether steps advance the game was not compared')
  }
  if (received.includes('{"t":"exit"}')) out.notes.push('host mode: the game called MotionPad.exit() during the session')
  await mkdir(outDir, { recursive: true })
  out.screenshot = join(outDir, `screenshot-host-${layout.id}.png`)
  await page.screenshot({ path: out.screenshot })
  return { ...out, raw: c.done() }
}

/** The game at one screen size in host mode: load, ready, a short settle, then how the canvas fits. */
async function screenPass(browser, served, { screen, layout, seats, outDir, readyMs }) {
  const c = collector()
  const viewport = { width: screen.width, height: screen.height }
  const { context, page, received } = await openHosted(browser, served, { viewport, layout, seats, add: c.add, addEcho: c.addEcho })
  try {
    return await screenSteps({ page, received, screen, outDir, readyMs, c })
  } finally {
    await context.close().catch(() => {})
  }
}

async function screenSteps({ page, received, screen, outDir, readyMs, c }) {
  const size = `${screen.width}x${screen.height}`
  const extra = []
  const ready = await waitFor(() => received.includes('{"t":"ready"}'), readyMs)
  if (!ready) extra.push(makeFinding('W_VIEWPORT_ERROR', `${size} (${screen.name}): MotionPad.ready() was not called within 10 s of load`, { key: 'screen-ready' }))
  await sleep(800)
  const fit = await page.evaluate(FIT_PROBE).catch(() => null)
  if (fit) {
    const problems = []
    if (fit.canvas && fit.cover < FIT_COVER) problems.push(`the largest canvas (${fit.w}x${fit.h}) covers ${Math.round(fit.cover * 100)}% of the screen`)
    if (fit.canvas && fit.cut > FIT_CUT) problems.push(`${Math.round(fit.cut * 100)}% of the largest canvas (${fit.w}x${fit.h}) is off screen`)
    if (fit.scrolls) problems.push('the page scrolls')
    if (problems.length) extra.push(makeFinding('W_VIEWPORT_FIT', `${size} (${screen.name}): ${problems.join('; ')}`, { key: `fit:${size}` }))
  }
  await mkdir(outDir, { recursive: true })
  const screenshot = join(outDir, `screenshot-${size}.png`)
  await page.screenshot({ path: screenshot })
  return { name: screen.name, width: screen.width, height: screen.height, fit, screenshot, extra, raw: c.done() }
}


/**
 * The host-mode sessions (one per layout id) and the two screen-size passes (first layout), in
 * one browser. pad: the manifest's pad. keyboard: Map of layout id to { advanced, ids } from the
 * keyboard session (whether its probe changed; the finding ids it reported). Returns
 * { findings, notes, host, screens }: errors the keyboard session already reported fold into
 * its findings (same code and key); an error seen only at a screen size becomes W_VIEWPORT_ERROR.
 */
export async function devicePasses(served, { pad, layoutIds, outDir, keyboard = new Map(), timeoutMs = 60000 + 20000 * layoutIds.length }) {
  const { chromium } = await import('playwright-core')
  const findings = []
  const notes = []
  const host = []
  const screens = []
  let browser
  try {
    browser = await launchBrowser(chromium)
  } catch (error) {
    findings.push(makeFinding('E_BROWSER_MISSING', `cannot start Chrome (${browserLabel()}): ${error.message.split('\n')[0]}${startBlockedNote(error)}`, { key: 'browser' }))
    return { findings, notes, host, screens }
  }
  const held = await holdings(browser)
  const timer = setTimeout(() => { findings.push(makeFinding('E_PLAYTEST_TIMEOUT', `host-mode and screen-size passes took longer than ${timeoutMs} ms`, { key: 'host-timeout' })); closeBrowser(browser, held) }, timeoutMs)
  const seen = new Set()
  for (const k of keyboard.values()) for (const id of k.ids ?? []) seen.add(id)
  try {
    const scratch = await (await browser.newContext()).newPage()
    for (const id of layoutIds) {
      const { layout, seats } = bootConfig(pad, { layoutId: id })
      const s = await hostSession(browser, served, { layout, seats, outDir, keyboardAdvanced: keyboard.get(id)?.advanced ?? null, scratch })
      for (const f of s.raw) {
        seen.add(idOf(f))
        findings.push(tagLayout([makeFinding(f.code, `host mode: ${f.message}`, { file: f.file, line: f.line, key: f.key ?? f.message })], id)[0])
      }
      findings.push(...tagLayout(s.extra.filter(f => !(f.code === 'E_HOST_READY_TIMEOUT' && seen.has('E_READY_TIMEOUT|ready'))), id))
      notes.push(...s.notes.map(n => (layoutIds.length > 1 ? `[${id}] ${n}` : n)))
      host.push({ layout: id, seats, probes: s.probes, received: s.received.filter(t => !t.startsWith('{"t":"sync"')), clockReplies: s.clock.replies, pointerListeners: s.pointer, screenshot: s.screenshot })
    }
    const { layout, seats } = bootConfig(pad, { layoutId: layoutIds[0] })
    // After a host session that never got ready, a short wait is enough to see errors and the fit.
    const readyMs = host[0] && !host[0].received.includes('{"t":"ready"}') ? 2000 : 10000
    const passes = []
    for (const screen of SCREENS) passes.push(await screenPass(browser, served, { screen, layout, seats, outDir, readyMs }))
    for (const p of passes) {
      // A game that never says ready in host mode is reported once, by the host session.
      if (seen.has('E_READY_TIMEOUT|ready') || findings.some(f => f.code === 'E_HOST_READY_TIMEOUT')) p.extra = p.extra.filter(f => f.key !== 'screen-ready')
      for (const f of p.raw) {
        if (seen.has(idOf(f))) continue
        findings.push(makeFinding('W_VIEWPORT_ERROR', `${p.width}x${p.height} (${p.name}): ${f.message}`, { file: f.file, line: f.line, key: idOf(f) }))
      }
      findings.push(...p.extra)
      screens.push({ name: p.name, width: p.width, height: p.height, fit: p.fit, screenshot: p.screenshot })
    }
  } catch (error) {
    findings.push(makeFinding('E_PLAYTEST_STOPPED', `host-mode pass stopped: ${error.message.split('\n')[0]}`, { key: 'host-stopped' }))
  } finally {
    clearTimeout(timer)
    await closeBrowser(browser, held)
  }
  return { findings, notes, host, screens }
}
