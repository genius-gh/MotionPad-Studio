// The simulated players of `playtest --play`: when each one steps, and where. How fast they are, how
// often they miss and how far off they land are guesses, made to compare one game's runs with each
// other; nobody was measured. Every choice is drawn from the seed and from what it is for, never
// from how often the page was read, so a slow page does not change what a player decides next.

/** The players in the order they are told. reads: the list of the probe a player steps by. */
export const PLAYERS = Object.freeze({
  idle: { what: 'never steps' },
  random: { what: 'steps on any of its own tiles, about 1.4 times a second', gapMs: 700, holdMs: [250, 750] },
  masher: { what: 'steps on its own tiles as fast as it can, 5 times a second', gapMs: 200, holdMs: [70, 70] },
  typical: { what: 'does what `next` says, about half a second after it sees it; lands up to 0.2 s off and misses 1 in 10', reads: 'next' },
  sharp: { what: 'does what `next` says, quickly, exactly and without a miss', reads: 'next' },
  follower: { what: 'the same as typical, but steps only while the screen asks for it (`shown`), and remembers nothing it was taught', reads: 'shown' },
})

// reactMs: from seeing to stepping; flowMs: the same while already stepping; gapMs: between two steps
// of one's own; quickMs: between two that were seen coming; lateMs and offMs: how far a timed step
// lands from its moment, the middle and the spread; apartMs: between two feet that step together;
// miss: the share of steps left out; overMs: how much longer than asked a foot stays.
const TYPICAL = Object.freeze({ reactMs: 550, flowMs: 150, gapMs: 430, quickMs: 280, lateMs: 40, offMs: 80, apartMs: 40, miss: 0.1, overMs: 250 })
const SHARP = Object.freeze({ reactMs: 300, flowMs: 80, gapMs: 270, quickMs: 180, lateMs: 5, offMs: 30, apartMs: 15, miss: 0, overMs: 120 })
export const SKILL = Object.freeze({ typical: TYPICAL, sharp: SHARP, follower: TYPICAL })

const STEP_MS = 120
// Two entries due this close together are one move of both feet.
const TOGETHER_MS = 60
// The same step reported again: its moment moves by less than this between two readings.
const SAME_MS = 120
// A step this near is no longer changed by a later reading.
const COMMIT_MS = 250
// Somebody who stepped this recently is in the middle of it and does not have to notice first.
const FLOW_MS = 1200

/** A number in [0, 1) that depends on nothing but the seed and the words given. */
export function draw(seed, ...what) {
  let h = 2166136261 ^ (seed >>> 0)
  for (const c of what.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** The same as a draw around 0 with spread 1. */
const spreadOf = (seed, ...what) => Math.sqrt(-2 * Math.log(1 - draw(seed, ...what, 'a'))) * Math.cos(2 * Math.PI * draw(seed, ...what, 'b'))

/** The feet of one player: at most two tiles at a time, and never the same one twice. */
function feet() {
  let down = []
  return {
    free(cell, at) { down = down.filter(foot => foot.until > at); return down.length < 2 && !down.some(foot => foot.cell === cell) },
    held: (cell, at) => down.some(foot => foot.cell === cell && foot.until > at),
    put(cell, at, holdMs) { down.push({ cell, until: at + holdMs + 40 }) },
    /** When a foot is free again. */
    next: (at) => (down.length < 2 ? at : Math.min(...down.map(foot => foot.until))),
  }
}

/**
 * Every step of a player that looks at nothing, for the whole run: [{ at, player, cell, holdMs }] in
 * order, `at` in ms from the start. seats: each player's tiles by name.
 */
export function scheduleOf(kind, { seed, seats, ms }) {
  const { gapMs, holdMs } = PLAYERS[kind]
  if (!gapMs) return []
  const all = []
  seats.forEach((tiles, player) => {
    const own = Object.values(tiles)
    const foot = feet()
    for (let n = 0, at = 0; ; n++) {
      at = Math.max(at + gapMs * (0.6 + 0.8 * draw(seed, kind, player, n, 'gap')), foot.next(at))
      if (at >= ms) break
      const open = own.filter(cell => foot.free(cell, at))
      if (!open.length) continue
      const cell = open[Math.floor(draw(seed, kind, player, n, 'tile') * open.length)]
      const hold = Math.round(holdMs[0] + (holdMs[1] - holdMs[0]) * draw(seed, kind, player, n, 'hold'))
      foot.put(cell, at, hold)
      all.push({ at: Math.round(at), player, cell, holdMs: hold })
    }
  })
  return all.sort((a, b) => a.at - b.at)
}

/**
 * A player that steps by what the game reports. see(steps, now) takes the list just read (readSteps)
 * and the moment it was read, and returns the steps decided by it: [{ at, player, cell, holdMs }] on
 * the same clock. A step is returned once, a little before it is due.
 */
export function createReader(kind, { seed, seats }) {
  const skill = SKILL[kind]
  // Players of one skill make the same choices, so what sets them apart is only what they were told.
  const same = Object.keys(SKILL).find(name => SKILL[name] === skill)
  const people = seats.map(() => ({ foot: feet(), count: 0, last: -Infinity, lastCell: null, asked: null, since: 0, coming: [] }))

  const chosen = (entry, person, at, words) => {
    const open = entry.cells.filter(cell => person.foot.free(cell, at))
    const other = open.filter(cell => cell !== person.lastCell)
    const from = other.length ? other : open
    return from[Math.floor(draw(seed, ...words, 'tile') * from.length)]
  }
  /** Both feet, or one: the entries of one move, each a little apart. */
  const move = (player, entries, at, words) => {
    const person = people[player]
    const out = []
    entries.slice(0, 2).forEach((entry, i) => {
      const when = at + (i ? skill.apartMs * draw(seed, ...words, 'apart') : 0)
      const cell = chosen(entry, person, when, [...words, i])
      if (cell === undefined) return
      const holdMs = entry.holdMs ? entry.holdMs + skill.overMs : STEP_MS
      person.foot.put(cell, when, holdMs)
      person.lastCell = cell
      out.push({ at: when, player, cell, holdMs })
    })
    return out
  }

  /** What helps as soon as possible: noticed first, then stepped on again and again while it is still asked for. */
  function now(player, entries, at) {
    const person = people[player]
    const open = entries.filter(entry => entry.cells.length > 1 || !person.foot.held(entry.cells[0], at))
    if (!open.length) { if (!entries.length) person.asked = null; return [] }
    // The tiles alone: how long to stand may be told as what is left, another number at every reading.
    const asked = JSON.stringify(open.map(entry => entry.cell ?? 'any'))
    if (person.asked !== asked) Object.assign(person, { asked, since: at })
    const words = [same, player, person.count]
    const pace = 0.85 + 0.4 * draw(seed, ...words, 'pace')
    const noticed = person.since + (at - person.last < FLOW_MS ? skill.flowMs : skill.reactMs) * pace
    const when = Math.max(at, noticed, person.last + skill.gapMs * pace)
    if (when - at > COMMIT_MS / 4) return []
    person.count++
    person.last = when
    return draw(seed, ...words, 'miss') < skill.miss ? [] : move(player, open, when, words)
  }

  /** What is seen coming: aimed at its moment, and left alone when there is no time for it. */
  function timed(player, entries, at) {
    const person = people[player]
    for (const entry of entries) {
      const due = at + entry.inMs
      const id = entry.cell ?? 'any'
      const known = person.coming.find(c => c.id === id && Math.abs(c.due - due) < SAME_MS)
      if (known) { if (!known.done) Object.assign(known, { due, entry }); continue }
      const mate = person.coming.find(c => !c.done && c.id !== id && Math.abs(c.due - due) <= TOGETHER_MS)
      person.coming.push({ id, due, entry, seen: at, n: mate ? mate.n : `t${person.count++}`, done: false })
    }
    person.coming = person.coming.filter(c => c.due > at - 3000)
    const out = []
    for (const first of person.coming) {
      if (first.done) continue
      const words = [same, player, first.n]
      const when = Math.max(first.due + skill.lateMs + skill.offMs * spreadOf(seed, ...words, 'off'), first.seen + skill.reactMs, at)
      if (when - at > COMMIT_MS) continue
      const together = person.coming.filter(c => !c.done && c.n === first.n)
      for (const c of together) c.done = true
      if (when - person.last < skill.quickMs || draw(seed, ...words, 'miss') < skill.miss) continue
      person.last = when
      out.push(...move(player, together.map(c => c.entry), when, words))
    }
    return out
  }

  return {
    see(steps, at) {
      return people.flatMap((_, player) => {
        const own = steps.filter(step => step.player === player)
        return [...timed(player, own.filter(step => step.inMs !== undefined), at), ...now(player, own.filter(step => step.inMs === undefined), at)]
      })
    },
    /** Every foot was taken off the mat from outside: the page lost the keys, or the game was paused. */
    lifted() { for (const person of people) person.foot = feet() },
  }
}
