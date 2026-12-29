// Pure game logic shared by the game, the offline synth (tools/synth.mjs) and the rule tests:
// the tempo map, the chart, judgement and score. No DOM, no three.js, no time source.

/** Grid cells 1..9, numbered left to right, top (far) row first. */
export function cellRow(cell) { return Math.floor((cell - 1) / 3) }
export function cellCol(cell) { return (cell - 1) % 3 }

/** Steps between two cells when diagonal moves count as one step. */
export function cellDistance(a, b) {
  return Math.max(Math.abs(cellRow(a) - cellRow(b)), Math.abs(cellCol(a) - cellCol(b)))
}

/** The centre cell has no sensor on the real mat: it is the player's home spot, never a target. */
export const HOME_CELL = 5
export const TARGET_CELLS = Object.freeze([1, 2, 3, 4, 6, 7, 8, 9])

/** The cell straight across the home spot. */
export function oppositeCell(cell) { return 10 - cell }

/**
 * Whether `next` can follow `prev` at a fast tempo. From home the player steps out to any cell, so a
 * quick move is either a short step along the ring (diagonals count) or a swap to the opposite
 * cell, which one step through home reaches.
 */
export function isQuickMove(prev, next) {
  return cellDistance(prev, next) <= 1 || next === oppositeCell(prev)
}

/** Side-by-side (same row) or front-back (same column) neighbours. */
export function isPairCells(a, b) {
  return (cellRow(a) === cellRow(b) && Math.abs(cellCol(a) - cellCol(b)) === 1) ||
    (cellCol(a) === cellCol(b) && Math.abs(cellRow(a) - cellRow(b)) === 1)
}

// Song time 0 is the start of the count-in. The count-in is two bars at the first tempo with the
// counts 3, 2, 1, GO on every second beat; play is the three sections that follow.
export const BEATS_PER_BAR = 4
export const COUNT_IN = { bpm: 100, bars: 2 }
// `id` names the section in src/strings.js.
export const SECTIONS = Object.freeze([
  { id: 'warmup', bpm: 100, bars: 8 },
  { id: 'faster', bpm: 120, bars: 10 },
  { id: 'full', bpm: 140, bars: 12 },
])
export const OUTRO_BARS = 1

export function beatSeconds(bpm) { return 60 / bpm }

/** Start and end (seconds of song time) of the count-in, each section and the outro. */
export function tempoMap() {
  let t = 0
  const countIn = { start: t, bpm: COUNT_IN.bpm, bars: COUNT_IN.bars }
  t += COUNT_IN.bars * BEATS_PER_BAR * beatSeconds(COUNT_IN.bpm)
  countIn.end = t
  const sections = SECTIONS.map((s, index) => {
    const start = t
    t += s.bars * BEATS_PER_BAR * beatSeconds(s.bpm)
    return { index, id: s.id, bpm: s.bpm, bars: s.bars, start, end: t }
  })
  const last = SECTIONS.at(-1)
  const outro = { start: t, bpm: last.bpm, bars: OUTRO_BARS }
  t += OUTRO_BARS * BEATS_PER_BAR * beatSeconds(last.bpm)
  outro.end = t
  return { countIn, sections, outro, playStart: countIn.end, playEnd: outro.start, end: t }
}

/** Song times (s) of the four count-in calls: 3, 2, 1, GO. */
export function countInCalls() {
  const b = beatSeconds(COUNT_IN.bpm)
  return [0, 2, 4, 6].map(beat => beat * b)
}

// Seeded generator so every run plays the same chart.
export const CHART_SEED = 0x9e1d2026
export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The visual approach of a note: its ring starts closing this long before the target. */
export const APPROACH_MS = 1200
/** A ring trail stays drawn this long after the target while it fades out. */
export const RING_TAIL_MS = 200
/** Below this gap the next note must be at most one step from the previous one. */
export const TIGHT_GAP_MS = 750

// Beats within a bar on which notes fall, per section. Doubles fall on beat 0 of the listed bars.
const PATTERNS = [
  { early: [[0, 2]], late: [[0, 2], [0, 2, 3], [0, 1, 2], [0, 1, 2, 3]], earlyBars: 4, doubleBars: [] },
  { early: [[0, 1, 2], [0, 2, 3]], late: [[0, 1, 2, 3], [0, 1, 2], [0, 2, 3]], earlyBars: 2, doubleBars: [3, 5, 7, 9] },
  { early: [[0, 1, 2, 3]], late: [[0, 1, 2, 3], [0, 1, 2], [0, 2, 3]], earlyBars: 2, doubleBars: [2, 4, 6, 8, 10, 11] },
]

/**
 * Doubles: side-by-side or front-back neighbours on the ring, plus the two straddles across home
 * (4 + 6 left-right, 2 + 8 front-back), which are the most natural two-foot stance of all.
 */
export function isDoublePair(a, b) {
  if (a === HOME_CELL || b === HOME_CELL) return false
  return isPairCells(a, b) || (a + b === 10 && (a === 4 || a === 6 || a === 2 || a === 8))
}
const PAIRS = []
for (const a of TARGET_CELLS) for (const b of TARGET_CELLS) if (a < b && isDoublePair(a, b)) PAIRS.push([a, b])

function pickWeighted(rng, items, weight) {
  let total = 0
  for (const item of items) total += weight(item)
  let r = rng() * total
  for (const item of items) {
    r -= weight(item)
    if (r <= 0) return item
  }
  return items[items.length - 1]
}

/**
 * The chart: notes sorted by time. Each note is { id, ms, cell, group, section, double }, where ms
 * is song time in milliseconds and notes of one double share a group. Deterministic for a seed.
 */
export function generateChart(seed = CHART_SEED) {
  const rng = mulberry32(seed)
  const map = tempoMap()
  const used = new Array(10).fill(0)
  const notes = []
  let prev = [HOME_CELL]
  let prevMs = -Infinity
  const recent = []
  let group = 0

  const reachable = (cell, gapMs) => gapMs >= TIGHT_GAP_MS || prev.some(p => p === HOME_CELL || isQuickMove(p, cell))
  // A cell whose ring would still be closing must not get a second ring.
  const ringFree = (cell, ms) => !recent.some(n => n.cell === cell && ms - n.ms < APPROACH_MS)
  // Rarely used cells are favoured so every cell gets its share.
  const balance = (cell) => 1 / ((1 + used[cell]) ** 2)

  for (const section of map.sections) {
    const pattern = PATTERNS[section.index]
    const beat = beatSeconds(section.bpm) * 1000
    for (let bar = 0; bar < section.bars; bar++) {
      const pool = bar < pattern.earlyBars ? pattern.early : pattern.late
      const beats = pool[Math.floor(rng() * pool.length)]
      for (const b of beats) {
        const ms = Math.round((section.start * 1000) + (bar * BEATS_PER_BAR + b) * beat)
        const gap = ms - prevMs
        const isDouble = b === 0 && pattern.doubleBars.includes(bar)
        let cells
        const fresh = (c) => reachable(c, gap) && ringFree(c, ms) && !prev.includes(c)
        // A double that cannot be placed cleanly becomes a single.
        const pairs = isDouble ? PAIRS.filter(([x, y]) => fresh(x) && fresh(y)) : []
        if (pairs.length) {
          cells = pickWeighted(rng, pairs, ([x, y]) => balance(x) * balance(y))
        } else {
          let options = TARGET_CELLS.filter(c => reachable(c, gap) && ringFree(c, ms) && !prev.includes(c))
          if (options.length === 0) options = TARGET_CELLS.filter(c => reachable(c, gap) && !prev.includes(c))
          // In the slow opening, a full stride across the mat is welcome; later, short moves.
          const stride = (c) => gap >= TIGHT_GAP_MS ? 1 : (cellDistance(prev[0], c) === 1 ? 1.4 : 1)
          cells = [pickWeighted(rng, options, c => balance(c) * stride(c))]
        }
        group++
        for (const cell of cells) {
          const note = { id: notes.length, ms, cell, group, section: section.index, double: cells.length > 1 }
          notes.push(note)
          recent.push(note)
          used[cell]++
        }
        while (recent.length && ms - recent[0].ms >= APPROACH_MS) recent.shift()
        prev = cells
        prevMs = ms
      }
    }
  }
  return notes
}

export const PERFECT_MS = 60
export const GOOD_MS = 130
/**
 * Steps reach the game up to this long after they happened (detection plus transport). A note is
 * only given up as missed once a step judged on its own `t` could no longer arrive for it.
 */
export const LATE_DELIVERY_MS = 150
export const MISS_AFTER_MS = GOOD_MS + LATE_DELIVERY_MS

/** 'perfect', 'good' or 'miss' for the difference between the step and the target. */
export function judge(deltaMs) {
  const d = Math.abs(deltaMs)
  if (d <= PERFECT_MS) return 'perfect'
  if (d <= GOOD_MS) return 'good'
  return 'miss'
}

export const BASE_POINTS = { perfect: 1000, good: 500, miss: 0 }
export const MAX_MULTIPLIER = 4
/** Multiplier for a hit that brings the combo to `combo`: ×2 from 10, ×3 from 20, ×4 from 30. */
export function multiplier(combo) {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(combo / 10))
}

/**
 * Score keeping and note matching for one run. Steps outside every note's window cost nothing.
 * onDown and update return or report results; nothing here allocates per frame.
 */
export class Scorer {
  constructor(notes) {
    this.notes = notes
    this.state = new Uint8Array(notes.length) // 0 pending, 1 perfect, 2 good, 3 miss
    this.first = 0
    this.score = 0
    this.combo = 0
    this.maxCombo = 0
    this.counts = { perfect: 0, good: 0, miss: 0, early: 0, late: 0 }
  }

  /** The run begins at song time `ms`: the notes before it are neither judged nor counted. */
  beginAt(ms) {
    for (let i = 0; i < this.notes.length && this.notes[i].ms < ms; i++) this.state[i] = 3
    this.advance()
  }

  /** A step on `cell` at song time `ms`. Returns { note, grade, delta, points } or null. */
  onDown(cell, ms) {
    const notes = this.notes
    for (let i = this.first; i < notes.length; i++) {
      const n = notes[i]
      if (n.ms - ms > GOOD_MS) break
      if (this.state[i] !== 0 || n.cell !== cell) continue
      const delta = ms - n.ms
      if (Math.abs(delta) > GOOD_MS) continue
      const grade = judge(delta)
      this.state[i] = grade === 'perfect' ? 1 : 2
      this.combo++
      if (this.combo > this.maxCombo) this.maxCombo = this.combo
      const points = BASE_POINTS[grade] * multiplier(this.combo)
      this.score += points
      this.counts[grade]++
      if (grade === 'good') this.counts[delta < 0 ? 'early' : 'late']++
      this.advance()
      return { note: n, grade, delta, points }
    }
    return null
  }

  /**
   * Marks every note that no late-delivered step can still reach by song time `ms` as missed;
   * calls onMiss(note).
   */
  update(ms, onMiss) {
    const notes = this.notes
    for (let i = this.first; i < notes.length; i++) {
      const n = notes[i]
      if (ms - n.ms <= MISS_AFTER_MS) break
      if (this.state[i] !== 0) continue
      this.state[i] = 3
      this.combo = 0
      this.counts.miss++
      if (onMiss) onMiss(n)
    }
    this.advance()
  }

  advance() {
    while (this.first < this.notes.length && this.state[this.first] !== 0) this.first++
  }

  get done() { return this.first >= this.notes.length }

  get judged() { return this.counts.perfect + this.counts.good + this.counts.miss }

  /** Share of the full mark: Perfect counts 1, Good 0.5, over every note in the chart. */
  get accuracy() {
    return this.notes.length ? (this.counts.perfect + 0.5 * this.counts.good) / this.notes.length : 0
  }
}

/** Calls visit(note, aheadMs) for every note whose ring is on the screen at song time `ms`. */
export function eachRing(scorer, ms, visit) {
  for (let i = scorer.first; i < scorer.notes.length; i++) {
    const ahead = scorer.notes[i].ms - ms
    if (ahead > APPROACH_MS) break
    if (scorer.state[i] === 0 && ahead >= -RING_TAIL_MS) visit(scorer.notes[i], ahead)
  }
}

export const RANKS = Object.freeze([['S', 0.95], ['A', 0.85], ['B', 0.7], ['C', 0.5], ['D', 0]])

export function rank(accuracy) {
  for (const [name, min] of RANKS) if (accuracy >= min) return name
  return 'D'
}

/** 'early' or 'late' for a Good step, null when the step was Perfect. */
export function timingSide(deltaMs) {
  if (Math.abs(deltaMs) <= PERFECT_MS) return null
  return deltaMs < 0 ? 'early' : 'late'
}

/**
 * The next rank up and how many more Perfects (each turning a Miss into a Perfect) reach it, or
 * null at S. counts: { perfect, good }, total: notes in the chart.
 */
export function nextRank(counts, total) {
  const have = counts.perfect + 0.5 * counts.good
  for (let i = RANKS.length - 1; i > 0; i--) {
    const [name, min] = RANKS[i - 1]
    if (have / total >= min) continue
    return { rank: name, perfects: Math.max(1, Math.ceil(min * total - have - 1e-9)) }
  }
  return null
}

/**
 * What the results screen says under the rank: { next, tip }. `next` is nextRank (null at S: the
 * top-rank line); `tip` is one of 'early', 'late', 'home', 'beat' or null, worded in src/strings.js.
 */
export function coachLines(counts, total) {
  const next = nextRank(counts, total)
  let tip = null
  if (counts.early + counts.late >= 4 && counts.early >= 2 * counts.late) tip = 'early'
  else if (counts.early + counts.late >= 4 && counts.late >= 2 * counts.early) tip = 'late'
  else if (counts.miss > total * 0.2) tip = 'home'
  else if (next) tip = 'beat'
  return { next, tip }
}

/** The coach's line comes up this long into the results, after the numbers and the rank. */
export const COACH_MS = 1900
/** Before this no step, hold or touch on the results counts: feet still in the song would clear the score unread. */
export const RESULTS_LOCK_MS = 3000

/**
 * The exit gesture on the results screen: arms only on a fresh press of the exit cell after the
 * lockout, so a foot already resting there never leaves the game by itself.
 */
export class ExitHold {
  constructor(cell, lockMs, holdMs) {
    this.cell = cell
    this.lockMs = lockMs
    this.holdMs = holdMs
    this.reset()
  }

  reset() {
    this.armed = false
    this.heldMs = 0
    this.fired = false
  }

  /** A press; screenMs is the time since the results screen appeared. */
  down(cell, screenMs) {
    if (cell !== this.cell || this.fired || screenMs < this.lockMs) return
    this.armed = true
    this.heldMs = 0
  }

  up(cell) {
    if (cell !== this.cell || this.fired) return
    this.armed = false
    this.heldMs = 0
  }

  /** Advances the hold; returns true once, on the frame it completes. */
  update(dtMs) {
    if (!this.armed || this.fired) return false
    this.heldMs += dtMs
    if (this.heldMs < this.holdMs) return false
    this.fired = true
    return true
  }

  get progress() { return this.fired ? 1 : Math.min(1, this.heldMs / this.holdMs) }
}
