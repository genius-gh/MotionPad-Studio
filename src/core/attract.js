// A game that shows itself (`"attract"`): nobody is on the mat, and the page's own player
// (attract-page.js, which becomes contracts/motionpad-web/motionpad-attract.js) steps by what the game
// reports as `next`. This is the one place that says when such a demonstration goes on and when it
// has come to a stop: check, recording and the web site all run the file that is made from it.
import { stateOf } from './play-story.js'

/** Nothing moved for this long: the demonstration has stopped. */
export const STILL_MS = 8000
/** A game that has not reported `next` this long after the page's load event is not going to. */
export const NO_NEXT_MS = 20000

/** What says whether a game goes on, as one text to compare: the score and the state of what its probe returned. */
export const standingOf = (value) => JSON.stringify([stateOf(value), value?.score ?? null])

/**
 * Judges the readings of one page load. All moments are ms of one clock, which stands still while
 * the game cannot run. loaded(at): the page's load event; stepped(): a tile was stepped on; look(at,
 * { reading, ready, menu }): one look at the game, `reading` being { standing, listed } (standingOf,
 * and whether there was a `next` list, an empty one too) or null when it could not be read, ready
 * whether the game called MotionPad.ready(), menu whether its route is the menu. look returns what is
 * news, in order: 'playing' and 'stuck', each at most once, and nothing after 'stuck'.
 */
export function createJudge() {
  let loadedAt = null
  // From here on the time without a change counts: the first list, then every change.
  let from = null
  let before = null
  let byStep = false
  let moved = false
  const seen = { playing: null, stuck: null, why: null }
  return {
    /** { playing, stuck: the moment of each or null, why: 'no-next' or 'no-change' once stuck }. */
    seen,
    loaded(at) { loadedAt ??= at },
    stepped() { byStep = true },
    look(at, { reading, ready, menu }) {
      const news = []
      if (seen.stuck !== null) return news
      if (reading) {
        const changed = before !== null && reading.standing !== before
        before = reading.standing
        if (from === null ? reading.listed : changed) from = at
        moved ||= changed && byStep
      }
      if (seen.playing === null && moved && ready && !menu) {
        seen.playing = at
        news.push('playing')
      }
      const why = from !== null ? at - from >= STILL_MS && 'no-change' : loadedAt !== null && at - loadedAt >= NO_NEXT_MS && 'no-next'
      if (why) {
        Object.assign(seen, { stuck: at, why })
        news.push('stuck')
      }
      return news
    },
  }
}

/** Every number in a `score`, by its place: a score may be one number, or one for each player. */
function pointsIn(score, place = '', out = new Map()) {
  if (typeof score === 'number' && Number.isFinite(score)) out.set(place, score)
  else if (score !== null && typeof score === 'object') for (const [name, inner] of Object.entries(score)) pointsIn(inner, `${place}/${name}`, out)
  return out
}

/** No round is over sooner than this. */
export const ROUND_MS = 5000

/**
 * Follows a demonstration from outside its page, for a check and for a recording. look(at, { seen, value }):
 * one look at the moment `at`, `seen` being readAttract's answer and `value` what window.__probe() returned,
 * each null when it could not be read. facts, the moments or null:
 *   playing   the page's player said so. That may be in a countdown already, whose state came by a step
 *   underWay  the play itself runs: a number in `score` has risen, or STILL_MS went by in which none did,
 *             since no countdown is longer in a game that has not stopped
 *   again     a round began again: the whole score, after at least ROUND_MS above where the play began, fell
 *             back there all at once; in a game without points the state in which the play began came back
 *             after at least as long; or the page was loaded once more. A game that is back there sooner, or
 *             bit by bit, gets there within a round (a penalty, two states that take turns): from then on
 *             being back there says nothing in it
 *   goesOn    after that the game moved on
 *   stuck     the page's player said so, with its `why`
 */
export function createFollower() {
  const facts = { playing: null, underWay: null, again: null, goesOn: null, stuck: null, why: null }
  let steps = 0
  let state = null
  let points = new Map()
  let scored = false
  // Whether a number of the score has gone up from the first one that was seen of it.
  let risen = false
  // Where the play began: each number of the score and the state at the first look at it. Until then, the first numbers seen.
  let start = new Map()
  let startState = null
  // How far the game is from there now, how far it has been since it was last there, and when that was.
  let away = 0
  let most = 0
  let there = null
  let withinRound = false

  const moved = (at, far) => {
    if (far === 0 && away > 0) {
      if (at - there < ROUND_MS || away < most / 2) withinRound = true
      else if (!withinRound) facts.again ??= at
    }
    if (far === 0) there = at
    most = far === 0 ? 0 : Math.max(most, far)
    away = far
  }
  const follow = (at, value) => {
    const now = pointsIn(value?.score)
    const next = stateOf(value)
    const rose = [...now].some(([place, n]) => n > (points.get(place) ?? Infinity))
    const entered = next !== null && next !== state
    for (const [place, n] of now) if (!start.has(place)) start.set(place, n)
    if (!scored && now.size > 0) {
      // Whatever its states did before, the play is measured by the score from here on.
      scored = true
      there = null
      away = most = 0
      withinRound = false
    }
    const above = [...now].reduce((sum, [place, n]) => sum + Math.max(0, n - start.get(place)), 0)
    risen = risen ? now.size === 0 || above > 0 : rose
    if (facts.playing !== null) {
      if (risen) facts.underWay ??= at
      if (facts.again !== null && (scored ? rose : entered)) facts.goesOn ??= at
      if (there === null) {
        start = now
        startState = next
        there = at
      } else if (scored ? now.size > 0 : next !== null) moved(at, scored ? above : Number(next !== startState))
    }
    if (entered) state = next
    points = now
  }
  return {
    facts,
    look(at, { seen, value }) {
      if (seen) {
        if (facts.playing !== null && seen.steps < steps) facts.again ??= at
        steps = seen.steps
        if (seen.playing !== null) facts.playing ??= at
        if (seen.stuck !== null && facts.stuck === null) Object.assign(facts, { stuck: at, why: seen.why })
      }
      if (value !== null && value !== undefined) follow(at, value)
      if (facts.playing !== null && at - facts.playing >= STILL_MS) facts.underWay ??= at
      return facts
    },
  }
}

/**
 * What the player in a page has seen so far, or null in a page that is no demonstration:
 * { playing, stuck, why, steps }, the first three as in createJudge, in ms since the page began.
 * page: a Playwright page or frame whose address carries `attract=1` (server.js).
 */
export const readAttract = (page) => page.evaluate(() => window.__mpAttract ?? null)
