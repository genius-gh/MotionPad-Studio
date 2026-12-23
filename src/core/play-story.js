// What became of the game during one simulated run (play.js), kept while it goes on: the states it
// went through, its own numbers, when anything last changed, and how long the screen asked for
// nothing. It says what was seen and judges nothing.
import { ofState, valuesIn } from './progress.js'

/** They change while the game stands where it was. */
export const ASIDE = /(?:^|\/)(?:paused|captain)(?:\/|$)/
// Of a probe with more values than this only the first ones are followed.
const MOST_PATHS = 400
const MOST_STATES = 200
// A step due this soon is one a person would be making now.
const NOW_MS = 300

/** The game's state as one text: its own word, or the JSON of anything else; null without one. */
export function stateOf(value) {
  if (value === null || typeof value !== 'object' || !Object.hasOwn(value, 'state')) return null
  return typeof value.state === 'string' ? value.state : JSON.stringify(value.state) ?? null
}

const asking = (list) => list.steps.some(step => !(step.inMs > NOW_MS))
/** The tiles a read list names, as one text to compare: its moments differ by the time between two calls. Null for a list the game does not report. */
export const tilesOf = (list) => list && JSON.stringify(list.steps.map(step => [step.player, step.cell ?? 'any']))
// Whether the game goes on is read from these alone: of any other value nobody can tell that it is no
// clock, and no counter of what is drawn.
const SCORE = (path) => /^score(?:\/|$)/.test(path)
const PROGRESS = (path) => ofState(path) || SCORE(path)
/** The number that a JSON text is, or null. */
export const numberOf = (text) => (/^-?\d/.test(text ?? '') ? Number(text) : null)

/**
 * add(at, sample): one reading, `at` in ms since the run began (negative before anybody stepped).
 * sample: { value } the probe without its two lists, or nothing when it could not be read; next and
 * shown: what readSteps made of them. told({ clocks, end }): the summary up to `end`; clocks: paths
 * that change without anybody stepping, which are no numbers to tell, the score apart. Another
 * round begins when a state comes again and sets `score` to what it was when that state came first.
 */
export function createStory() {
  const states = []
  // Every round as { at, numbers }, `at` being when it began, and the states of the present one.
  const rounds = [{ at: 0, numbers: new Map() }]
  let seen = new Set()
  // When each path changed first, and every moment at which the score or the state did.
  const changed = new Map()
  const moves = []
  let scored = false
  const helpedIn = new Set()
  // The state now. A reading without one says nothing about it.
  let current = null
  // The score each state began with when it came first.
  const cameWith = new Map()
  // The time spent in the present state: how often the score moved in it, and the values that did not change.
  let visit = null
  // Of the first round, the visit with the most points made: that is the play.
  let play = null
  let before = null
  let last = null
  let alike = 0
  let unlike = 0
  let silence = null
  let silent = null

  const follow = (at, value) => {
    const values = new Map([...valuesIn(value)].slice(0, MOST_PATHS))
    const state = stateOf(value)
    const entered = state !== null && state !== current
    if (entered) current = state
    if (entered || !before) visit = { points: 0, steady: new Map(values) }
    if (before) {
      for (const path of new Set([...before.keys(), ...values.keys()])) {
        if (before.get(path) === values.get(path)) continue
        if (!changed.has(path)) changed.set(path, at)
        if (!entered) visit.steady.delete(path)
        if (PROGRESS(path) && at > 0 && moves.at(-1) !== at) moves.push(at)
      }
    }
    const [was, is] = [numberOf(before?.get('score')), numberOf(values.get('score'))]
    scored ||= [...values].some(([path, text]) => SCORE(path) && numberOf(text) !== null)
    if (was !== null && is !== null && was !== is) {
      if (entered && seen.has(state) && cameWith.get(state) === is) { rounds.push({ at, numbers: new Map() }); seen = new Set() }
      visit.points++
      if (rounds.length === 1 && visit.points > (play?.points ?? 0)) play = visit
    }
    if (entered && !cameWith.has(state)) cameWith.set(state, is)
    seen.add(state)
    const { numbers } = rounds.at(-1)
    for (const [path, text] of values) {
      const n = numberOf(text)
      if (n === null) continue
      const known = numbers.get(path)
      if (!known) numbers.set(path, { from: n, to: n, least: n, most: n, whole: Number.isInteger(n) })
      else Object.assign(known, { to: n, least: Math.min(known.least, n), most: Math.max(known.most, n), whole: known.whole && Number.isInteger(n) })
    }
    before = values
    if (entered && states.length < MOST_STATES) states.push({ state, at: Math.max(0, at) })
  }

  return {
    add(at, { value, next, shown }) {
      if (last && at > 0 && last.next && last.shown && (last.next.steps.length || last.shown.steps.length)) { if (tilesOf(last.next) === tilesOf(last.shown)) alike++; else unlike++ }
      last = { next, shown }
      if (value !== undefined) follow(at, value)
      if (next?.steps.length) helpedIn.add(current)
      if (at < 0 || !shown) return
      if (asking(shown)) { silence = null; return }
      silence ??= { from: at, ms: 0, helped: false }
      silence.ms = at - silence.from
      silence.helped ||= Boolean(next && asking(next))
      if (silence.helped && silence.ms > (silent?.ms ?? 0)) silent = { from: silence.from, ms: silence.ms }
    },
    /** The paths that changed up to `at`, the state aside. */
    movedBy: (at) => [...changed].filter(([path, first]) => !ofState(path) && first <= at).map(([path]) => path),
    /** Whether the game ever reported a number as its score. */
    scored: () => scored,
    /** The states so far, each as { state, at }. */
    states: () => states,
    /** The states in which `next` named a step. */
    helpedIn: () => [...helpedIn],
    /** Every value, as JSON text, that did not change while the most points were made: it was settled before. Null when none were. */
    setting: () => play?.steady ?? null,
    told({ clocks, end }) {
      const times = moves.filter(at => at <= end)
      let still = { from: 0, ms: 0 }
      let from = 0
      for (const at of [...times, end]) { if (at - from > still.ms) still = { from, ms: at - from }; from = at }
      const own = [...rounds[0].numbers].filter(([path]) => (path === 'score' || !clocks.has(path)) && !ASIDE.test(path) && !ofState(path))
      const depth = (path) => path.split('/').length
      const rank = ({ path, moved, whole, from: first, to: end }) => (path === 'score' ? 0 : 1 + 4 * !moved + 2 * !whole + (first === end))
      return {
        states,
        // Of the first round: added up over several, or cut off in the last, they would say nothing.
        // The first ones say the most: the score, what moved, counts, what did not end where it began (a countdown does).
        numbers: own.map(([path, n]) => ({ path, ...n, moved: n.least !== n.most })).sort((a, b) => rank(a) - rank(b) || depth(a.path) - depth(b.path)),
        laterRounds: rounds.slice(1).map(({ at, numbers }) => ({ at, score: numbers.get('score').to, most: numbers.get('score').most })),
        // Of the score and the state: the last change, and the longest time without one.
        lastChange: times.at(-1) ?? null,
        still,
        // The longest time the screen asked for nothing while the rules knew a step that would help.
        silent,
        // How often the two lists were the same and how often not, while one of them named a step.
        alike: { same: alike, other: unlike },
      }
    },
  }
}
