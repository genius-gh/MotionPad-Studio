// Records some seconds of play as a preview video, in the headless browser. Who plays is a simulated
// player (play.js, players.js), the steps of a shots file (shots.js) or the game itself (attract.js); the picture is what the
// browser shows, whatever the game draws it with, and the sound is a copy of what the game plays (video-tap.js).
// Encoding and judging are apart from this (video-encode.js, video-check.js), for pictures and sounds from elsewhere.
import { createFollower } from './attract.js'
import { attractFinding, launchBrowser, closeBrowser, holdings, launchFinding } from './check.js'
import { makeFinding } from './findings.js'
import { notRun, runOne } from './play.js'
import { followShots } from './shots-run.js'
import { noTrail } from './trail.js'
import { fetchBytes, openVideoPage } from './video-check.js'
import { VIDEO_RULES } from './video-mp4.js'
import { stretchesOf, tapScript } from './video-tap.js'

const SCREEN = Object.freeze({ width: 1280, height: 720 })
/** The step of a shots file at which the recording begins. */
export const BEGIN_SHOT = 'video'
/** The simulated player for whom a game has to report nothing. */
export const ANYWHERE = 'random'
export const BETTER_PLAY = 'For play that is worth showing, report the steps that would help as `next` in window.__probe() (`mpstudio skill playtest-and-check simulated-players.md`), or play the moment with a shots file (`--shots <file.json>`).'
// The longest way from the first screen to the moment to record.
const LEAD_MS = 120000
// The first picture and the first sound need a moment to arrive, and the last ones to come after the end.
const WARM_MS = 150
const TAIL_MS = 250
// The browser stamps a picture this long after the game changed the page, and the tap a sound at once
// (measured on macOS, Windows and Linux: 20 to 54 ms, and 1 to 5).
const PICTURE_LAG_MS = 35
const JPEG_QUALITY = 92
// A game that draws fewer pictures than this looks as if it stumbled.
const SMOOTH_FRAMES = 20
const PART = 6 * 1024 * 1024
// A clip is not to be shown but to be cut (video-cut.js): enlarged by half it is still as sharp as the
// video, at half its speed it still has a picture for each one of the video, and it is encoded twice, so it gets many more bits.
// The game gets a window of that size: the browser gives no picture larger than the window, whatever its scale.
const CLIP = Object.freeze({ screen: Object.freeze({ width: 1920, height: 1080 }), encoding: Object.freeze({ width: 1920, height: 1080, framesPerSecond: 60, bitrate: 20e6, soundBitrate: 192000, keySeconds: 0.5, maxBytes: Infinity, aimBytes: Infinity }) })

/**
 * What playing for a video needs of runPage (play.js), and what it leaves: `film.done` is null, or
 * { takes: [{ origin (ms), frames: [{ at, data (JPEG) }], played, framesPerSecond }], sounds: [{ rate, pieces, pcm: [Buffer] }], soundMissing (why) }.
 * from: the state to wait for; after: ms more to wait, once for each take; steps: from seatShots, or
 * none; clips: every BEGIN_SHOT among them begins a take, not only the first one. attract: the game shows
 * itself, and without a state to wait for the recording waits until its play is under way.
 */
function createFilm({ seconds, sound, from, after, steps, language, clips, attract }) {
  const states = []
  const follower = attract ? createFollower() : null
  const begins = steps?.filter(step => step.shot === BEGIN_SHOT).length ?? 0
  const most = begins ? (clips ? begins : 1) : after.length
  const { framesPerSecond } = clips ? CLIP.encoding : VIDEO_RULES
  const screen = clips ? CLIP.screen : SCREEN
  const takes = []
  let latest = null
  let page
  let cdp
  let read
  let ended = false

  const finish = async () => {
    ended = true
    await cdp.send('Page.stopScreencast').catch(() => {})
    const sounds = new Map()
    const why = new Set()
    if (sound) {
      const texts = await page.evaluate(() => (window.__mpsgTap ? window.__mpsgTap.stop() : -1))
      if (texts < 0) why.add('this browser does not let it be taken')
      for (let i = 0; i < texts; i++) {
        const { context, rate, error, pieces, pcm } = await page.evaluate((i) => window.__mpsgTap.take(i), i)
        if (error) why.add(error)
        if (!sounds.has(context)) sounds.set(context, { rate, pieces: [], pcm: [] })
        const all = sounds.get(context)
        all.pieces.push(...pieces)
        all.pcm.push(Buffer.from(pcm, 'base64'))
      }
    }
    film.done = {
      takes: takes.map(({ origin, slots, steps, changed, screen, first, last }) => ({
        origin,
        frames: [...slots.entries()].sort((a, b) => a[0] - b[0]).map(([, frame]) => ({ at: (frame.at - origin) / 1000, data: frame.data })),
        played: { steps, changed, firstScreen: !attract && screen === 1 && states.length > 1 },
        framesPerSecond: first && last && last.at > first.at ? Math.round((1000 * (last.frames - first.frames)) / (last.at - first.at)) : null,
      })),
      sounds: [...sounds.values()],
      soundMissing: [...why].join('; ').slice(0, 200) || null,
    }
    film.over = true
  }

  const start = (wait) => {
    if (takes.length === most) return
    const origin = Date.now() + Math.max(wait, WARM_MS)
    takes.push({ origin, end: origin + seconds * 1000, slots: new Map(latest ? [[0, latest]] : []), steps: 0, seen: null, changed: false, screen: 0, first: null, last: null })
    const failed = (error) => { film.failed ??= error.message.split('\n')[0]; film.over = true }
    if (takes.length === most) setTimeout(() => { finish().catch(failed) }, Math.max(...takes.map(take => take.end)) - Date.now() + TAIL_MS)
    if (takes.length > 1) return
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      if (ended) return
      const at = metadata.timestamp * 1000 - PICTURE_LAG_MS
      latest = { at, data: Buffer.from(data, 'base64') }
      // Of the pictures that come for one picture of the video only the last one is shown (framesShown).
      for (const { origin, end, slots } of takes) if (at < end) slots.set(Math.max(0, Math.ceil(((at - origin) / 1000) * framesPerSecond - 0.25)), latest)
    })
    cdp.send('Page.startScreencast', { format: 'jpeg', quality: JPEG_QUALITY, maxWidth: screen.width, maxHeight: screen.height, everyNthFrame: 1 }).catch(failed)
    if (sound) page.evaluate(() => window.__mpsgTap?.start()).catch(failed)
  }

  const running = () => takes.filter(({ origin, end }) => !ended && Date.now() >= origin && Date.now() < end)
  /** Follows the steps of the file; the recording goes on without them once they are over. */
  const follow = async () => {
    const stage = { page }
    await followShots(steps, {
      stage,
      read: () => read(),
      shot: async (name) => { if (name === BEGIN_SHOT) start(0) },
      missed: (n, want, last) => { throw Object.assign(new Error(`shots step ${n}: window.__probe() never held ${JSON.stringify(want)} (last: ${JSON.stringify(last)})`), { code: 'E_SHOTS_STEP' }) },
      reached: () => {},
      trail: { ...noTrail(stage), foot: async () => { for (const take of running()) take.steps++ } },
    })
  }

  const film = {
    screen,
    language,
    attract,
    // What a follower saw of the game showing itself.
    facts: follower?.facts ?? null,
    busy: Boolean(steps),
    // The page can be recorded, and the steps, if any, are done.
    ready: false,
    over: false,
    done: null,
    failed: null,
    states,
    get started() { return takes.length > 0 },
    before: async (context) => { if (sound) await context.addInitScript(tapScript) },
    begin(gamePage, reader) {
      page = gamePage
      read = reader
      page.context().newCDPSession(page).then(async (session) => {
        cdp = session
        if (steps) await follow()
        film.busy = false
        film.ready = true
      }).catch((error) => {
        // The page is gone when the game or the browser is: that is told by how the run ended.
        film.failed ??= error.message.split('\n')[0]
        film.code = error.code
        film.over = true
      })
    },
    sample({ at, frames, value, state, steps, attract: seen }) {
      const made = seen?.steps ?? steps
      if (follower && follower.look(at, { seen, value }).stuck !== null && !ended) { film.over = true; return }
      if (state !== null && states.at(-1)?.state !== state) states.push({ state, at })
      const now = running().length ? JSON.stringify(value) ?? null : null
      for (const take of running()) {
        if (take.seen !== null && now !== null && take.seen !== now) take.changed = true
        take.seen = now
        take.screen ||= states.length
        take.first ??= { at, frames, made }
        take.last = { at, frames, made }
        if (made > take.first.made) { take.steps += made - take.first.made; take.first.made = made }
      }
      if (takes.length || !film.ready) return
      if (from === undefined ? !follower || follower.facts.underWay !== null : state === from) for (const wait of after) start(wait)
    },
  }
  return film
}

/** What of the film's sounds belongs to a take, as the page of the encoder gets it: [{ at (s), rate, pcm (base64, 16 bit, two channels in turns) }]. */
function placed(sounds, { origin, seconds }) {
  return sounds.flatMap(({ rate, pieces, pcm }) => {
    const all = Buffer.concat(pcm)
    const starts = [0]
    for (const [, , length] of pieces) starts.push(starts.at(-1) + length * 4)
    return stretchesOf(pieces, rate).flatMap(({ from, to, at }) => {
      const first = (at - origin) / 1000
      const [a, b] = [-first, seconds - first].map(s => Math.max(0, Math.min(starts[to] - starts[from], Math.round(s * rate) * 4)))
      return b > a ? [{ at: first + a / 4 / rate, rate, pcm: all.subarray(starts[from] + a, starts[from] + b).toString('base64') }] : []
    })
  })
}

/** Hands frames and sounds to Studio's page and has the video made there: encodeVideo's answer, with the file as `mp4`. */
async function encode(page, { frames, sounds, options }) {
  await page.evaluate(() => { window.frames_ = []; window.sounds_ = [] })
  for (let i = 0; i < frames.length;) {
    const part = []
    for (let size = 0; i < frames.length && (size === 0 || size < PART); i++) { const data = frames[i].data.toString('base64'); part.push({ at: frames[i].at, data }); size += data.length }
    await page.evaluate((part) => { for (const { at, data } of part) window.frames_.push({ at, picture: new Blob([window.bytesOf(data)], { type: 'image/jpeg' }) }) }, part)
  }
  for (const sound of sounds) {
    await page.evaluate(({ at, rate, pcm }) => {
      const all = new Int16Array(window.bytesOf(pcm).buffer)
      const channels = [0, 1].map(c => Float32Array.from({ length: all.length / 2 }, (_, i) => all[i * 2 + c] / 32767))
      window.sounds_.push({ at, rate, channels })
    }, sound)
  }
  const made = await page.evaluate(async (options) => {
    const { mp4, ...rest } = await window.video.encodeVideo({ frames: window.frames_, sounds: window.sounds_, ...options })
    window.mp4 = mp4
    return rest
  }, options)
  return made.noEncoder || made.tooBig ? made : { ...made, mp4: await fetchBytes(page, 'mp4') }
}

/** `n` of the frames that were on the screen at evenly spread moments. */
const stillsOf = (frames, n, seconds) => Array.from({ length: n }, (_, i) => {
  const at = ((i + 0.5) * seconds) / n
  return { at, data: (frames.findLast(frame => frame.at <= at) ?? frames[0]).data }
})

const ENDS = { crashed: 'its page crashed', left: 'the game called MotionPad.exit()', silent: 'its page stopped answering' }

/**
 * Plays and records. who: a simulated player (players.js), or null when only `steps` play; seats,
 * layoutId, players, seed: as playPlan gives them. seconds: how long the video is; from, after (s), steps:
 * where it begins; attract: nobody plays, the game shows itself, and from may be left out; sound: whether to take the sound; encoding: maxBytes, aimBytes or soundCodecs for encodeVideo;
 * leadMs: the longest way to the beginning. clips: material for a cut in place of the video, larger and with more
 * pictures and bits; `after` is then a list, and each of them, or each BEGIN_SHOT of the steps, gives one.
 * use(browser, made): what is done with the video before the browser is closed.
 * Returns { findings, notes, states, began (of a game that shows itself: when the video begins, in ms as the states have it), made: { mp4, sound, bitrate, tries, played, framesPerSecond } | null, used,
 * clips: [{ mp4, sound, framesPerSecond, stills(n): [{ at, data (JPEG) }] }], lacks? (the list of the probe that `who` steps by, when the game does not report it) }.
 */
export async function recordVideo(served, { who, seats, layoutId, players, seed, seconds, from, after = 0, steps, language, attract = false, sound = true, encoding = {}, leadMs = LEAD_MS, clips = false }, use = async () => null) {
  const { chromium } = await import('playwright-core')
  let browser
  try {
    // Without it the music of the game would be heard on this computer; what the tap takes stays the same.
    browser = await launchBrowser(chromium, { args: ['--mute-audio'] })
  } catch (error) {
    return { findings: [launchFinding(error)], notes: [], states: [], made: null, used: null, clips: [] }
  }
  const held = await holdings(browser)
  const waits = [after].flat()
  const ms = leadMs + (Math.max(...waits) + seconds) * 1000
  const limit = setTimeout(() => closeBrowser(browser, held).catch(() => {}), ms + (clips ? 900000 : 180000))
  const findings = []
  const notes = []
  try {
    const film = createFilm({ seconds, sound, from, after: waits.map(s => s * 1000), steps, language, clips, attract })
    const run = await runOne(browser, served, { kind: who ?? 'idle', seats, layoutId, players, seed, ms, film })
    findings.push(...notRun([run], browser))
    notes.push(...run.notes, ...run.errors.map(({ message, count }) => `the game's page reported: ${message}${count > 1 ? ` (${count} times)` : ''}`))
    const began = film.states[0]?.at ?? 0
    const states = film.states.map(({ state, at }) => ({ state, at: Math.round(at - began) }))
    const answer = { findings, notes, states, made: null, used: null, clips: [] }
    const taken = film.done
    if (!taken) {
      if (findings.length) return answer
      const stopped = film.facts && (film.facts.stuck !== null || film.facts.playing === null) && !ENDS[run.ended] && !film.failed && attractFinding(film.facts)
      if (stopped) { findings.push(stopped); return answer }
      // The names of its states are the game's own text: the answer lists them, a finding does not say them.
      const seen = states.length ? 'this answer lists the states it was in' : 'window.__probe() reported no state'
      if (film.code === 'E_SHOTS_STEP') findings.push(makeFinding('E_SHOTS_STEP', film.failed))
      else if (run.ended === 'left out') {
        answer.lacks = run.reads
        findings.push(makeFinding('E_VIDEO_PLAY', `the simulated player ${who} cannot play this game: window.__probe() does not report \`${run.reads}\` on the first screen (every screen has to, an empty list where nothing would help)`, { next: `Let another one play, who steps on any tile, with the rest as before: \`mpstudio video . --who ${ANYWHERE}\`. ${BETTER_PLAY}` }))
      }
      else findings.push(makeFinding('E_VIDEO_PLAY', `${film.started ? 'the recording was not finished' : `the recording never began${from === undefined ? '' : `: the game was never in the state ${JSON.stringify(from)}`}`}${ENDS[run.ended] ? `, because ${ENDS[run.ended]}` : film.failed ? ` (${film.failed})` : ''}; ${seen}`))
      return answer
    }
    if (attract) answer.began = Math.round(taken.takes[0].origin - began)
    const slowest = Math.min(...taken.takes.map(take => take.framesPerSecond ?? Infinity))
    if (slowest < SMOOTH_FRAMES) findings.push(makeFinding('W_VIDEO_CHOPPY', `the game drew only about ${slowest} pictures a second while it was recorded`))
    if (taken.soundMissing) notes.push(`not all of the game's sound could be taken: ${taken.soundMissing}`)
    if (taken.takes.some(take => !take.frames.length)) { findings.push(makeFinding('E_VIDEO_PLAY', 'the browser gave no picture of the game while it was recorded')); return answer }
    const page = await openVideoPage(browser)
    const mades = []
    for (const { frames, origin } of taken.takes) {
      const made = await encode(page, { frames, sounds: sound ? placed(taken.sounds, { origin, seconds }) : [], options: { seconds, ...(clips ? CLIP.encoding : {}), ...encoding } })
      if (made.noEncoder) { findings.push(makeFinding('E_VIDEO_BROWSER', 'this browser cannot make an H.264 video')); return answer }
      if (made.tooBig) { findings.push(makeFinding('E_VIDEO_TOO_BIG', `the video is still ${made.tooBig} bytes with the fewest bits that were tried, over the ${VIDEO_RULES.bytes} a preview may be; it was not kept`, { next: 'Record fewer seconds (`--seconds 6`), or a moment in which less of the picture changes at once.' })); return answer }
      mades.push(made)
    }
    await page.context().close().catch(() => {})
    if (sound && mades.every(made => !made.sound)) findings.push(makeFinding('W_VIDEO_SILENT', `the game played no sound while it was recorded, so the ${clips ? 'clips have' : 'video has'} none`))
    if (clips) {
      answer.clips = mades.map((made, i) => ({ mp4: made.mp4, sound: made.sound, framesPerSecond: taken.takes[i].framesPerSecond, stills: (n) => stillsOf(taken.takes[i].frames, n, seconds) }))
      return answer
    }
    const [{ played, framesPerSecond }] = taken.takes
    answer.made = { ...mades[0], played, framesPerSecond }
    answer.used = await use(browser, answer.made)
    return answer
  } finally {
    clearTimeout(limit)
    await closeBrowser(browser, held)
  }
}
