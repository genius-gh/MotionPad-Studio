// The sessions a compatible phone app would run: the runtime in host mode, steps delivered as host
// messages, no pointer or keyboard input (the app's game view takes no touches); then the game at
// a phone and a tablet screen size.
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { closeBrowser, holdings, launchBrowser, launchFinding, stoppedFinding, waitFor, watchPage } from './check.js'
import { foldEchoes, makeFinding, tagLayout } from './findings.js'
import { bootConfig } from './pad.js'
import { movesAlone, progressOf } from './progress.js'
import { writeWhole } from './whole-file.js'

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

// These run in a blank page: the pixels of a PNG screenshot, the share of them that differ
// between two, and whether every one of a picture has the same colour.
const PIXELS = () => {
  window.pixelsOf = async (b64) => {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')
    g.drawImage(bitmap, 0, 0)
    return g.getImageData(0, 0, bitmap.width, bitmap.height).data
  }
}
const PIXEL_DIFF = async ([a, b]) => {
  const x = await window.pixelsOf(a)
  const y = await window.pixelsOf(b)
  if (x.length !== y.length) return 1
  let changed = 0
  for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 48) changed++
  return changed / (x.length / 4)
}
const ONE_COLOUR = async (b64) => new Uint32Array((await window.pixelsOf(b64)).buffer).every((pixel, _i, all) => pixel === all[0])

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const nowUs = () => Number(process.hrtime.bigint() / 1000n)

const idOf = (f) => `${f.code}|${f.key ?? f.message}`

/** What the host-mode passes need from a keyboard session: whether its steps moved the game, what it found, and its last picture. */
export const keyboardSummary = (session) => ({ advanced: progressOf(session.probes, movesAlone(session.idle ?? [])).moved, ids: session.findings.map(idOf), picture: session.picture ?? null })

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
  return { add, addEcho, clean: () => findings.length === 0, done: () => foldEchoes(findings, echoes) }
}

const probeValue = (page) => page.evaluate(() => {
  if (typeof window.__probe !== 'function') return { absent: true }
  try { return { value: JSON.parse(JSON.stringify(window.__probe())) } } catch (e) { return { threw: String(e && e.message || e) } }
})

/** One host-mode session on one layout. Raw findings come back untagged, as the page reported them. keyboard: keyboardSummary of the same layout. */
async function hostSession(browser, served, { layout, seats, outDir, keyboard, scratch }) {
  const c = collector()
  const out = { layout: layout.id, probes: [], received: [], pointer: [], notes: [], extra: [], screenshot: null }
  const { context, page, received, deliver, clock } = await openHosted(browser, served, { viewport: { width: 1280, height: 720 }, layout, seats, add: c.add, addEcho: c.addEcho })
  try {
    const stood = (alone) => standingMoves(browser, served, { layout, seats, alone, scratch })
    return await hostSteps({ page, received, deliver, clock, layout, seats, outDir, keyboard, scratch, stood, c, out })
  } finally {
    await context.close().catch(() => {})
  }
}

async function hostSteps({ page, received, deliver, clock, layout, seats, outDir, keyboard, scratch, stood, c, out }) {
  out.received = received
  out.clock = clock
  const ready = await waitFor(() => received.includes('{"t":"ready"}'), 10000)
  const read = async () => (await probeValue(page)).value
  const sample = async (at, extra) => { const value = await read(); if (value !== undefined) out.probes.push({ at, value, ...extra }) }
  const picture = async () => (await page.screenshot()).toString('base64')
  if (!ready) {
    out.extra.push(makeFinding('E_HOST_READY_TIMEOUT', 'host mode: MotionPad.ready() was not called within 10 s of load', { key: 'host-ready' }))
  } else {
    // The app delivers steps only once the game said ready and input is live.
    const step = async (cell, whileDown = async () => {}) => {
      await deliver({ t: 'edge', kind: 'down', cell, strength: 0.8, hostTimeUs: nowUs() })
      await sleep(80)
      await whileDown()
      await deliver({ t: 'edge', kind: 'up', cell, strength: 0, hostTimeUs: nowUs() })
      await sleep(170)
    }
    const everyCell = async (whileDown) => {
      for (const cell of STEP_CELLS) await step(cell, whileDown)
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
    }
    await sample('host ready')
    const reports = out.probes.length > 0
    const idle = [out.probes[0]?.value]
    for (let i = 0; i < 4; i++) { await sleep(125); idle.push(await read()) }
    const alone = reports ? movesAlone(idle) : new Set()
    // Without a probe the picture is all there is: does any step change it while the foot is down?
    // Null is not known: Chrome cannot always capture a page, and advice must not stop the session.
    const glance = () => picture().catch(() => null)
    const still = reports ? null : await glance()
    let pictureMoved = still === null ? null : false
    await everyCell(async () => {
      if (pictureMoved !== false) return
      const now = await glance()
      pictureMoved = now === null ? null : await scratch.evaluate(PIXEL_DIFF, [still, now]).then(share => share > 0, () => null)
    })
    await sample('host steps')
    // Input stops while a cell is held: `up` for every held cell, then `pause`, then the status.
    await deliver({ t: 'edge', kind: 'down', cell: STEP_CELLS[0], strength: 0.8, hostTimeUs: nowUs() })
    await sleep(150)
    await deliver({ t: 'edge', kind: 'up', cell: STEP_CELLS[0], strength: 0, hostTimeUs: nowUs() })
    await deliver({ t: 'pause' })
    await deliver({ t: 'status', state: 'off' })
    await sleep(300)
    const a = await picture()
    await sleep(700)
    const b = await picture()
    await sample('host paused', { paused: true })
    const moved = await scratch.evaluate(PIXEL_DIFF, [a, b]).catch(() => 0)
    if (moved > PAUSE_MOVED) out.extra.push(makeFinding('W_HOST_PAUSE_IGNORED', `host mode: ${Math.round(moved * 100)}% of the screen changed during 0.7 s after "pause"`, { key: 'host-pause' }))
    await deliver({ t: 'status', state: 'listening' })
    await deliver({ t: 'resume' })
    await sleep(500)
    for (const cell of STEP_CELLS.slice(0, 2)) await step(cell)
    await sample('host resumed')
    let progress = progressOf(out.probes, alone)
    if (progress.left === false) {
      // The first step of a round may only have claimed the menu, so a game still in its first
      // state gets a second round before anything is said about it.
      await everyCell()
      await sample('host second round')
      progress = progressOf(out.probes, alone)
    }
    out.pointer = await page.evaluate(() => window.__mpsgPointer ?? []).catch(() => [])
    out.screenshot = await hostScreenshot(page, outDir, layout)
    // An error explains a game that stands still better than a guess about its design does.
    const clean = c.clean() && !keyboard.ids?.length
    if (progress.left === false && clean && await centreMoves({ read, step, alone, last: out.probes.at(-1).value })) {
      out.extra.push(makeFinding('W_HOST_CENTRE_ONLY', 'host mode: two rounds of steps on the eight outer tiles left the game in its first state, and one step on the centre tile took it on; the real mat has no sensor in the centre', { key: 'host-centre' }))
    } else if (progress.moved === false && keyboard.advanced === true) {
      if (out.pointer.length) out.extra.push(makeFinding('W_HOST_WAITS_FOR_TAP', `host mode: the steps did not change window.__probe() (they did with the keyboard), and the game listens for ${out.pointer.slice(0, 4).join(', ')}: it may be waiting for a tap, which a compatible app never delivers`, { key: 'host-tap' }))
      else out.extra.push(makeFinding('W_HOST_NO_PROGRESS', 'host mode: the steps did not change window.__probe(), though the same steps did with the keyboard', { key: 'host-progress' }))
    } else if (clean) {
      const pictures = [keyboard.picture, a, b, await readPicture(out.screenshot)].filter(Boolean)
      const blank = (await Promise.all(pictures.map(p => scratch.evaluate(ONE_COLOUR, p).catch(() => false)))).every(Boolean)
      const inert = !blank && ((progress.moved === false && keyboard.advanced === false) || pictureMoved === false)
      const held = inert ? await stood(alone) : null
      const nor = held === 'leaves' ? 'and two tiles held for 2 s only left the game' : 'nor did two tiles held for 2 s'
      if (blank) out.extra.push(makeFinding('W_PAGE_BLANK', 'every picture taken while the game ran is one flat colour, with the keyboard and in host mode: nothing was drawn', { key: 'blank' }))
      else if (held === 'starts') out.notes.push('host mode: single steps changed nothing, two tiles held for 2 s did; what comes after such a start was not played')
      else if (inert && reports) out.extra.push(makeFinding('W_STEPS_CHANGE_NOTHING', `no step changed what window.__probe() reports, with the keyboard or in host mode, ${nor} (the pause flag, the menu captain and values that keep changing on their own are not counted)`, { key: 'no-reaction' }))
      else if (inert) out.extra.push(makeFinding('W_STEPS_CHANGE_NOTHING', `no step changed the picture in host mode, ${nor}, and the game has no window.__probe() that would say more`, { key: 'no-reaction' }))
    }
    if (progress.moved === null) out.notes.push(reports ? 'host mode: the state window.__probe() reports changes on its own; whether steps advance the game was not judged' : 'host mode: no window.__probe() samples; whether steps advance the game was not compared')
  }
  if (received.includes('{"t":"exit"}')) out.notes.push('host mode: the game called MotionPad.exit() during the session')
  out.screenshot ??= await hostScreenshot(page, outDir, layout)
  return { ...out, raw: c.done() }
}

async function hostScreenshot(page, outDir, layout) {
  await mkdir(outDir, { recursive: true })
  const path = join(outDir, `screenshot-host-${layout.id}.png`)
  await writeWhole(path, await page.screenshot())
  return path
}

const readPicture = (path) => readFile(path).then(data => data.toString('base64'), () => null)

/**
 * Whether one step on the centre tile takes on a game the eight outer tiles left in its first
 * state. The same stretch of time without a step comes first, so a change the clock made is not
 * put down to the step. read() gives the probe value, step(cell) one step, last the newest sample.
 */
async function centreMoves({ read, step, alone, last }) {
  const SETTLE_MS = 300
  await sleep(250 + SETTLE_MS)
  const waited = await read()
  await step(5)
  await sleep(SETTLE_MS)
  return progressOf([{ value: waited }, { value: await read() }], new Set([...alone, ...movesAlone([last, waited])])).left === true
}

// Where a player stands with both feet: the seat's left and right, on a whole mat the cells beside the middle.
const BOTH_FEET = [['left', 'right'], ['4', '6']]

/**
 * What standing on two tiles for a while does to a game no step changed: 'starts' it, 'leaves' it (a
 * way out is no start, whatever is shown for it), or null. On a page of its own and at the age the
 * first session made its first round of steps: nothing changed by itself there, so what changes here
 * is the feet's doing.
 */
async function standingMoves(browser, served, { layout, seats, alone, scratch }) {
  const c = collector()
  const { context, page, received, deliver } = await openHosted(browser, served, { viewport: { width: 1280, height: 720 }, layout, seats, add: c.add, addEcho: c.addEcho })
  try {
    if (!(await waitFor(() => received.includes('{"t":"ready"}'), 10000))) return null
    const look = async () => {
      const value = (await probeValue(page)).value
      return { value, picture: value === undefined ? (await page.screenshot()).toString('base64') : null }
    }
    const own = layout.groups[seats[0]].cells
    const names = BOTH_FEET.find(pair => pair.every(name => Object.hasOwn(own, name)))
    const feet = names ? names.map(name => own[name]) : seats.flatMap(g => Object.values(layout.groups[g].cells)).slice(0, 2)
    await sleep(500) // the first session began to watch the picture then: what settles before is not a change
    const before = await look()
    for (const cell of feet) await deliver({ t: 'edge', kind: 'down', cell, strength: 0.8, hostTimeUs: nowUs() })
    await sleep(2000)
    for (const cell of feet) await deliver({ t: 'edge', kind: 'up', cell, strength: 0, hostTimeUs: nowUs() })
    await sleep(300) // a game that reports the tiles stood on sees them free only in a later frame
    if (received.includes('{"t":"exit"}')) return 'leaves'
    const after = await look()
    const moved = after.picture !== null && before.picture !== null ? await scratch.evaluate(PIXEL_DIFF, [before.picture, after.picture]) > 0 : progressOf([before, after], alone).moved === true
    return moved ? 'starts' : null
  } catch {
    return null // Chrome cannot always capture a page; the warning then says what the steps showed.
  } finally {
    await context.close().catch(() => {})
  }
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
  await writeWhole(screenshot, await page.screenshot())
  return { name: screen.name, width: screen.width, height: screen.height, fit, screenshot, extra, raw: c.done() }
}


/**
 * The host-mode sessions (one per layout id) and the two screen-size passes (first layout), in
 * one browser. pad: the manifest's pad. keyboard: Map of layout id to keyboardSummary of that
 * layout's keyboard session. Returns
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
    findings.push(launchFinding(error))
    return { findings, notes, host, screens }
  }
  const held = await holdings(browser)
  const timer = setTimeout(() => { findings.push(makeFinding('E_PLAYTEST_TIMEOUT', `host-mode and screen-size passes took longer than ${timeoutMs} ms`, { key: 'host-timeout' })); closeBrowser(browser, held) }, timeoutMs)
  const seen = new Set()
  for (const k of keyboard.values()) for (const id of k.ids ?? []) seen.add(id)
  try {
    const scratch = await (await browser.newContext()).newPage()
    await scratch.evaluate(PIXELS)
    for (const id of layoutIds) {
      const { layout, seats } = bootConfig(pad, { layoutId: id })
      const s = await hostSession(browser, served, { layout, seats, outDir, keyboard: keyboard.get(id) ?? {}, scratch })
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
    findings.push(stoppedFinding(browser, 'host-mode pass stopped', { error, key: 'host-stopped' }))
  } finally {
    clearTimeout(timer)
    await closeBrowser(browser, held)
  }
  return { findings, notes, host, screens }
}
