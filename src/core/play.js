// `playtest --play`: simulated players on the built game, in the headless browser, through the
// keyboard keys that stand for the tiles. Each player gets a page of its own. What comes back is what
// was seen (play-story.js) with pictures; nothing in it says whether the game is good, and `check`
// has no part in it.
import { randomInt } from 'node:crypto'
import { closeBrowser, contextOptions, gameAddress, holdings, launchBrowser, launchFinding, stoppedFinding, waitFor, watchPage } from './check.js'
import { READ_CHARS } from './evidence.js'
import { makeFinding } from './findings.js'
import { createStory, stateOf, tilesOf } from './play-story.js'
import { cellsOf, LIST_CHARS, readSteps, stepsText } from './play-steps.js'
import { createReader, PLAYERS, scheduleOf } from './players.js'
import { CELL_KEYS } from './shots.js'

export const SECONDS = Object.freeze({ min: 5, max: 300, usual: 40 })
const SCREEN = Object.freeze({ width: 960, height: 540 })
const READY_MS = 30000
// How long the page is watched before anybody steps: what changes then changes on its own.
const QUIET_MS = 1200
const EVERY_MS = 40
// A page that has not answered for this long is not going to.
const SILENT_MS = 6000
// A new screen is pictured once it stands.
const SETTLE_MS = 350
const MOST_PICTURES = 14
// How long one picture may take, with what is read around it and a second try.
const PICTURE_MS = 8000
const MOST_ERRORS = 5
// How long a browser may take to answer when its page does not.
const BROWSER_MS = 5000

const clock = () => performance.timeOrigin + performance.now()
const pause = (ms) => new Promise(done => setTimeout(done, ms))
/** What `work` comes to, or an error when it takes longer than `ms`. */
const within = (ms, work) => {
  let timer
  return Promise.race([work, new Promise((_, no) => { timer = setTimeout(no, ms, new Error('it took too long')) })]).finally(() => clearTimeout(timer))
}

/** Whether the browser still answers, whatever its pages do. */
const answers = (browser) => within(BROWSER_MS, browser.newBrowserCDPSession().then(session => session.send('Browser.getVersion'))).then(() => true, () => false)

export const newSeed = () => randomInt(1, 1000000)

// Runs before the game: counts the frames the page draws, and knows the canvases whose WebGL
// picture the browser took away (it may, when the graphics memory is short).
const WATCH = `(() => {
  const lost = new Set()
  addEventListener('webglcontextlost', (e) => lost.add(e.target), true)
  addEventListener('webglcontextrestored', (e) => lost.delete(e.target), true)
  Object.defineProperty(window, '__mpsgLost', { get: () => [...lost].some((canvas) => canvas.isConnected) })
  const next = window.requestAnimationFrame.bind(window)
  let n = 0
  Object.defineProperty(window, '__mpsgFrames', { get: () => n })
  const count = () => { n++; next(count) }
  next(count)
})()`

// Runs in the page: the probe once, its two lists apart from the rest, on the page's own clock.
const READ = ({ most, listMost }) => {
  const out = { page: performance.timeOrigin, at: performance.timeOrigin + performance.now(), frames: window.__mpsgFrames, lost: window.__mpsgLost }
  if (window.__mpAttract) out.attract = window.__mpAttract
  if (typeof window.__probe !== 'function') return { ...out, absent: true }
  try {
    const value = window.__probe()
    let rest = value
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const { next, shown, ...others } = value
      rest = others
      for (const [name, list] of Object.entries({ next, shown })) {
        if (list === undefined || list === null) continue
        const text = JSON.stringify(list) ?? 'null'
        out[name] = text.length > listMost ? '"too long to read"' : text
      }
    }
    const text = JSON.stringify(rest) ?? 'null'
    return text.length > most ? { ...out, chars: text.length } : { ...out, text }
  } catch (error) {
    let why = ''
    try { why = String(error && error.message || error).slice(0, 200) } catch {}
    return { ...out, threw: why }
  }
}

// Runs in a page of its own: whether a picture is one flat colour, the rule W_PAGE_BLANK of `check` has (host-session.js).
const ONE_COLOUR = async (b64) => {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob())
  const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
  g.drawImage(bitmap, 0, 0)
  return new Uint32Array(g.getImageData(0, 0, bitmap.width, bitmap.height).data.buffer).every((pixel, _i, all) => pixel === all[0])
}

/** Marks the runs of which every picture is one flat colour. An error explains an empty page better, so a run that has one is left alone. */
async function markBlank(browser, runs) {
  const page = await (await browser.newContext()).newPage()
  for (const run of runs) {
    if (!run.pictures?.length || run.errors.length) continue
    let blank = true
    for (const { data } of run.pictures) if (!(await page.evaluate(ONE_COLOUR, data.toString('base64')))) { blank = false; break }
    run.blank = blank
  }
}

/**
 * `most` of the pictures taken: the first, the last, the newest screens for half of the rest, then the
 * widest gaps. roundAt: when a second round began; what is of the first one goes before it.
 */
export function pickPictures(taken, most, roundAt = Infinity) {
  const first = taken.filter(picture => picture.at < roundAt)
  if (first.length >= most) taken = first
  if (taken.length <= most) return taken
  const chosen = new Set([taken[0], taken.at(-1)])
  const fresh = taken.filter(picture => picture.fresh && !chosen.has(picture))
  for (const picture of fresh.slice(-Math.ceil((most - 2) / 2))) chosen.add(picture)
  while (chosen.size < most) {
    const far = (picture) => Math.min(...[...chosen].map(c => Math.abs(c.at - picture.at)))
    chosen.add(taken.filter(picture => !chosen.has(picture)).reduce((a, b) => (far(b) > far(a) ? b : a)))
  }
  return taken.filter(picture => chosen.has(picture))
}

/** The follower's pictures for pickPictures: whether the screen says what `shown` says can only be seen in those with a prompt. */
export const promptsFirst = (taken) => taken.map(picture => ({ ...picture, fresh: picture.cells !== undefined && picture.cells !== 'nothing' }))

/**
 * One player on a page of its own, from the load to the end. film: for a video of the play
 * (video-record.js) and in place of the pictures: { screen, language, attract (the game shows itself), before(context), begin(page, read),
 * sample({ at, frames, value, state, steps, attract (readAttract's answer) }), busy (somebody else steps, the player waits), over (all is recorded) }.
 */
async function runPage(browser, served, { kind, seats, layoutId, players, seed, ms, film }) {
  const errors = []
  const run = { player: kind, steps: 0, stepsBySeat: seats.map(() => 0), errors, problems: { next: [], shown: [] }, pictures: [], notes: [], ended: 'time', lostAt: null }
  const context = await browser.newContext(contextOptions({ screen: SCREEN, ...film && { screen: film.screen, language: film.language } }))
  let began = null
  const since = () => (began === null ? 0 : Math.round(clock() - began))
  const saw = (_code, message) => {
    const known = errors.find(e => e.message === message)
    if (known) known.count++
    else if (errors.length < MOST_ERRORS) errors.push({ at: since(), message, count: 1 })
    return {}
  }
  let left = false
  let readies = 0
  const page = await watchPage(context, served, {
    add: saw,
    addEcho: saw,
    onHostLine: (text) => { if (text === '{"t":"ready"}') readies++; if (text === '{"t":"exit"}') left = true },
    before: async (c) => { await c.addInitScript(WATCH); await film?.before(c) },
  })
  let crashed = false
  page.on('crash', () => { crashed = true })
  // Set when the page went for another one, and null again once that one was read. Nobody steps in
  // between: a step meant for the old page would end the first screen of the new one before it was read.
  let gone = null
  // Another place on the same page (location.hash) is told as a navigation too, but nothing is asked for.
  let going = false
  page.on('request', (request) => { if (request.isNavigationRequest()) going = true })
  page.on('framenavigated', (frame) => {
    if (!going || frame !== page.mainFrame()) return
    going = false
    gone = { at: clock(), readies, page: document }
  })
  const story = createStory()
  const lists = { next: null, shown: null }
  const reported = { next: false, shown: false }
  const unread = new Set()

  let asked = null
  let offset = Infinity
  let document = null
  let answered = null
  /** One reading, or null while the page does not answer; a reading that is still out is waited for, not asked again. */
  const read = async () => {
    asked ??= { gone, answer: page.evaluate(READ, { most: READ_CHARS, listMost: LIST_CHARS }).then(value => ({ value }), () => ({ lost: true })) }
    const { gone: goneThen, answer } = asked
    const got = await Promise.race([answer, pause(500)])
    if (!got) return null
    asked = null
    if (got.lost) { await pause(50); return null }
    const now = clock()
    answered = now
    const sample = got.value
    if (document !== null && sample.page !== document) { run.notes.push(`the page was loaded again, or left for another one, at ${(since() / 1000).toFixed(1)} s`); offset = Infinity }
    document = sample.page
    // What a new page lacks while it still loads is no news of the game.
    if (gone && sample.page !== gone.page && sample.absent && readies === gone.readies && now - gone.at < READY_MS) return null
    // A reading that was asked for before the page went may be of the old one.
    if (goneThen === gone) gone = null
    // The quickest answer so far says best how the page's clock stands to this one.
    offset = Math.min(offset, now - sample.at)
    for (const name of ['next', 'shown']) {
      lists[name] = readSteps(sample[name] === undefined ? undefined : JSON.parse(sample[name]), seats)
      if (lists[name]) reported[name] = true
      for (const problem of lists[name]?.problems ?? []) if (run.problems[name].length < 4 && !run.problems[name].includes(problem)) run.problems[name].push(problem)
    }
    if (sample.absent) unread.add('there is no window.__probe()')
    if (sample.threw !== undefined) unread.add('window.__probe() threw')
    if (sample.chars) unread.add(`window.__probe() returned ${sample.chars} characters, too many to read`)
    if (!sample.lost) run.lostAt = null
    else run.lostAt ??= since()
    return { at: sample.at + offset, page: sample.page, frames: sample.frames, failed: sample.threw !== undefined, attract: sample.attract ?? null, value: sample.text === undefined ? undefined : JSON.parse(sample.text) }
  }

  let taking = false
  let state = null
  /** What the game says now. Read apart from the loop, which does not run around the first and the last picture. */
  const says = async (ms) => {
    const { text, shown } = await within(ms, page.evaluate(READ, { most: READ_CHARS, listMost: LIST_CHARS }))
    return { state: text === undefined ? null : stateOf(JSON.parse(text)), shown: readSteps(shown === undefined ? undefined : JSON.parse(shown), seats) }
  }
  /**
   * On a busy computer a picture comes a second late and shows the next screen. So only what the game
   * said at every reading from before the picture until after it is told with it; when that leaves
   * something out, the picture is taken once more.
   */
  const picture = async (fresh = false) => {
    if (film || taking || run.pictures.length >= MOST_PICTURES) return
    taking = true
    const until = clock() + PICTURE_MS
    const left = () => Math.max(1, until - clock())
    const reading = () => says(left()).catch(() => null) // the page is loading again, or hangs
    let taken = null
    try {
      let now = await reading()
      for (let tries = 0; tries < 2 && (!taken || taken.unsure); tries++) {
        const { state, shown } = now ?? {}
        let stateSame = now !== null
        let shownSame = stateSame
        const at = since()
        let there = false
        const shot = page.screenshot({ type: 'jpeg', quality: 85, timeout: left() }).finally(() => { there = true })
        shot.catch(() => {})
        for (let after = false; !after;) {
          await pause(EVERY_MS)
          after = there
          now = await reading()
          stateSame &&= now?.state === state
          shownSame &&= stateSame && tilesOf(now.shown) === tilesOf(shown)
        }
        taken = {
          at, fresh, data: await shot,
          state: stateSame ? state : null,
          ...(shownSame && shown ? { says: stepsText(shown, seats), cells: cellsOf(shown) } : {}),
          ...(shownSame ? {} : { unsure: stateSame ? ['shown'] : ['state', 'shown'] }),
        }
      }
    } catch { /* the run goes on without it, or with the first one */ }
    if (taken) run.pictures.push(taken)
    taking = false
  }

  const down = new Set()
  const waiting = new Set()
  let over = false
  const step = ({ at, player, cell, holdMs }, offNext = false) => {
    const timer = setTimeout(async () => {
      waiting.delete(timer)
      if (over || gone || down.has(cell)) return
      down.add(cell)
      run.steps++
      run.stepsBySeat[player]++
      if (offNext) run.offNext = (run.offNext ?? 0) + 1
      try {
        const sent = page.keyboard.down(CELL_KEYS[cell - 1])
        // Refused while the foot stands (the browser is gone), it would end the whole command before the line below hears of it.
        sent.catch(() => {})
        await pause(holdMs)
        await sent
        await page.keyboard.up(CELL_KEYS[cell - 1])
      } catch { /* the page is gone */ }
      down.delete(cell)
    }, Math.max(0, at - clock()))
    waiting.add(timer)
  }

  try {
    await page.goto(gameAddress(served, { layoutId, players, language: film?.language, attract: film?.attract }), { waitUntil: 'load', timeout: READY_MS })
    if (!(await waitFor(() => readies > 0, READY_MS))) return { ...run, ended: 'never ready' }
    const ready = clock()
    // The quiet time begins with the first answer. A slow computer may take seconds to give it, and before it nothing is known of what the game reports.
    let quietUntil = null
    while (!crashed && !left && !page.isClosed() && clock() < (quietUntil ?? ready + READY_MS)) {
      const sample = await read()
      if (sample) { quietUntil ??= clock() + QUIET_MS; story.add(sample.at - quietUntil, { value: sample.value, ...lists }); state = sample.value === undefined ? state : stateOf(sample.value) }
      await pause(EVERY_MS)
    }
    const { reads } = PLAYERS[kind]
    // A page that crashed or closed the game by now is told as that below.
    if (!crashed && !left) {
      if (quietUntil === null) {
        run.ended = (await answers(browser)) ? 'no answer' : 'stopped'
        return run
      }
      if (reads && !reported[reads]) return { ...run, ended: 'left out', reads }
    }
    await picture(true)
    const reader = reads ? createReader(kind, { seed, seats }) : null
    const schedule = scheduleOf(kind, { seed, seats, ms })
    began = clock()
    // How long the page took to load, or to be pictured, is no silence in the play.
    answered = began
    const framesAt = { first: null, last: null }
    // The two contradict each other only where both name a tile: on a results page `next` is empty, and "leave this place" names none.
    const unnamed = ({ player, cell }) => {
      if (reads !== 'shown' || !lists.next || !lists.shown?.steps.some(s => s.player === player && s.cell === cell)) return false
      const own = lists.next.steps.filter(s => s.player === player)
      return own.length > 0 && !own.some(s => s.cells.includes(cell))
    }
    let shots = 1
    let freshAt = null
    let fresh = 0
    let reloads = readies
    film?.begin(page, async () => { const { text } = await page.evaluate(READ, { most: READ_CHARS, listMost: LIST_CHARS }); return text === undefined ? {} : { value: JSON.parse(text) } })
    // When the player began to step: the choices of one that looks at nothing are counted from here.
    let free = film?.busy ? null : 0
    for (;;) {
      const tick = clock()
      const at = tick - began
      if (at >= ms || film?.over) break
      if (crashed) { run.ended = 'crashed'; break }
      if (page.isClosed()) { run.ended = 'stopped'; break }
      if (left) { run.ended = 'left'; break }
      if (tick - answered > SILENT_MS) { run.ended = 'silent'; break }
      if (free === null && !film.busy) free = at
      while (free !== null && schedule.length && schedule[0].at < at - free + 200) { const next = schedule.shift(); step({ ...next, at: began + free + next.at }) }
      const sample = await read()
      if (sample) {
        if (framesAt.last?.page !== sample.page) framesAt.first = sample
        framesAt.last = sample
        if (readies !== reloads) { reloads = readies; for (const key of CELL_KEYS) await page.keyboard.up(key).catch(() => {}) }
        story.add(sample.at - began, { value: sample.value, ...lists })
        if (sample.value !== undefined && stateOf(sample.value) !== state) { state = stateOf(sample.value); freshAt = clock() + SETTLE_MS }
        film?.sample({ at: sample.at, frames: sample.frames, value: sample.value, state, steps: run.steps, attract: sample.attract })
        // A reading that failed is no news; an empty list is.
        if (reader && free !== null && !sample.failed) for (const decided of reader.see(lists[reads]?.steps ?? [], sample.at)) step(decided, unnamed(decided))
      }
      if (freshAt !== null && !taking && clock() >= freshAt) { freshAt = null; if (fresh++ < MOST_PICTURES / 2) void picture(true) }
      else if (since() >= (ms * shots) / 7) { shots++; void picture() }
      await pause(Math.max(0, EVERY_MS - (clock() - tick)))
    }
    over = true
    run.ms = Math.min(ms, since())
    // A busy Windows takes up to 24 s to end a killed browser, and says so only then: until that its page looks like a game that hangs.
    if (['time', 'silent'].includes(run.ended) && clock() - answered > 1000 && !(await answers(browser))) run.ended = 'stopped'
    if (framesAt.last && framesAt.last.at > framesAt.first.at) run.framesPerSecond = Math.round((1000 * (framesAt.last.frames - framesAt.first.frames)) / (framesAt.last.at - framesAt.first.at))
    await waitFor(() => !taking, PICTURE_MS)
    // A page that does not answer gives no picture either.
    if (run.ended !== 'silent' && run.ended !== 'stopped') await picture()
  } catch (error) {
    run.ended = began === null ? 'never ready' : 'stopped'
    run.notes.push(String(error.message).split('\n')[0])
    run.ms ??= since()
  } finally {
    over = true
    for (const timer of waiting) clearTimeout(timer)
    const closed = context.close().catch(() => {})
    // A browser that does not answer does not answer this either; playRuns ends it.
    if (run.ended !== 'stopped') await closed
  }
  return { ...run, story, reported, unread: [...unread] }
}

/**
 * One player. Six pages of a big game that load at once can be too much for the browser (seen with
 * a 40 MB engine: one page got a broken download), so a page that never gets ready is tried once more.
 */
export async function runOne(...how) {
  const run = await runPage(...how)
  if (run.ended !== 'never ready') return run
  const again = await runPage(...how)
  again.notes.unshift('its first page did not get ready; this is the second')
  return again
}

/**
 * Every player of `who` for `seconds` on the served game. seats: each player's tiles by name.
 * Returns { runs, findings }; a finding means that a run could not be made, not that a game is bad.
 */
export async function playRuns(served, { who, seats, layoutId, players, seconds, seed }) {
  const { chromium } = await import('playwright-core')
  let browser
  try {
    browser = await launchBrowser(chromium)
  } catch (error) {
    return { runs: [], findings: [launchFinding(error)] }
  }
  const held = await holdings(browser)
  const ms = seconds * 1000
  const limit = setTimeout(() => closeBrowser(browser, held).catch(() => {}), READY_MS * 5 + QUIET_MS + ms + 20000)
  let runs
  try {
    runs = await Promise.all(who.map(kind => runOne(browser, served, { kind, seats, layoutId, players, seed, ms }).catch(error => ({ player: kind, ended: 'stopped', errors: [], notes: [error.message.split('\n')[0]] }))))
    if (await answers(browser)) await markBlank(browser, runs).catch(() => { /* the browser is gone */ })
  } finally {
    clearTimeout(limit)
    await closeBrowser(browser, held)
  }
  return { runs, findings: notRun(runs, browser) }
}

/** The findings for runs that could not be made in `browser`. */
export function notRun(runs, browser) {
  const of = (ended) => runs.filter(run => run.ended === ended)
  const names = (list) => list.map(run => run.player).join(', ')
  const [never, mute, stopped] = [of('never ready'), of('no answer'), of('stopped')]
  const first = never.flatMap(run => run.errors)[0]
  return [
    ...(never.length ? [makeFinding('E_READY_TIMEOUT', `the game never called MotionPad.ready() for ${names(never)}${first ? `; the first error was: ${first.message}` : ''}`, { key: 'ready' })] : []),
    ...(mute.length ? [makeFinding('E_PLAYTEST_TIMEOUT', `the page said that it was ready and then did not answer for ${READY_MS / 1000} s, on this computer at this time, for ${names(mute)}: nothing is known of how the game went for them`, { key: 'mute', next: 'Run it again with fewer players at a time (`--who`, over MCP `who`), or when this computer has less to do. When one player alone gets no answer either, look for an endless loop right after MotionPad.ready() or in window.__probe().' })] : []),
    ...(stopped.length ? [stoppedFinding(browser, `the browser session of ${names(stopped)} stopped early`, { key: 'stopped' })] : []),
  ]
}
