// The runs of simulated players (play.js) in words: a small table, and what stood in the way. No
// score, no verdict: it says what was seen, and every form of it says who played.
import { shortProbe } from './evidence.js'
import { SECONDS } from './play.js'
import { ASIDE, numberOf } from './play-story.js'
import { PLAYERS } from './players.js'
import { ofState } from './progress.js'
import { safeLine } from './terminal.js'

export const NOT_PEOPLE = 'Simulated players, not people: how fast they react, how often they step and how often they miss are guesses. This shows what happened to the game under them. It is no score, and it replaces no real person on a mat.'
export const HOW_TO_ADD = '`mpstudio skill playtest-and-check simulated-players.md` says how'
const MOST_NUMBERS = 4
const MOST_STATES = 6
// The follower standing for less than this is a pause of the game.
const SILENT_MS = 10000
// A name or a state in the table: the game's own word when it is a plain one, else quoted and cut.
const PLAIN = /^[\w./:-]{1,24}$/
const word = (text) => (PLAIN.test(text) ? text : shortProbe(String(text), { max: 26 }))
const seconds = (ms) => (ms / 1000).toFixed(1)
const round = (n) => (Number.isInteger(n) ? n : Number(n.toFixed(Math.abs(n) < 10 ? 2 : 0)))

const statesText = (states) => {
  if (!states.length) return 'no `state` reported'
  const text = states.map(({ state, at }, i) => `${word(state)}${i ? ` ${seconds(at)}` : ''}`)
  return (text.length <= MOST_STATES ? text : [...text.slice(0, MOST_STATES - 1), `(${text.length - MOST_STATES} more)`, text.at(-1)]).join(' > ')
}

const numberText = ({ path, from, to, least, most, whole }) => {
  const [a, b, low, high] = [from, to, least, most].map(round)
  // Between the start and the end a count may have been higher; of a place or a speed that says nothing.
  const beyond = !whole ? [] : [...(high > Math.max(a, b) ? [`most ${high}`] : []), ...(low < Math.min(a, b) ? [`least ${low}`] : [])]
  return `${word(path)} ${a === b ? a : `${a} -> ${b}`}${beyond.length ? ` (${beyond.join(', ')})` : ''}`
}
/** The score as it stands, and the other numbers that changed; when nothing did, the first two. */
function numbersText({ numbers, laterRounds: later }) {
  // What is no count (a time, a speed) says something once points were made, and nothing where it is back at its start.
  const played = numbers.some(n => n.path === 'score' && n.moved)
  const counts = numbers.filter(n => n.path === 'score' || n.whole || (played && round(n.from) !== round(n.to)))
  if (!counts.length) return 'none reported'
  const moved = counts.filter(n => n.path === 'score' || n.moved)
  const text = moved.some(n => n.moved)
    ? moved.slice(0, MOST_NUMBERS).map(numberText).join(', ') + (moved.length > MOST_NUMBERS ? `, ${moved.length - MOST_NUMBERS} more` : '')
    : counts.slice(0, 2).map(numberText).join(', ')
  if (!later.length) return text
  const from = `from ${seconds(later[0].at)} s`
  return `${text}; then ${later.length === 1 ? `a new round ${from}: score ${round(later[0].score)}` : `${later.length} more rounds ${from}: score ${round(Math.max(...later.map(r => r.most)))} at most`}`
}

const ENDED = {
  left: 'the game called MotionPad.exit(); an app closes it there, so the run ends',
  crashed: 'the page crashed',
  silent: 'the page stopped answering',
  stopped: 'the browser session stopped',
}

/** Everything about one run that is plain data. clocks: as told() takes them; ending(state): whether nothing helps in it; scored: whether the game reports a score. */
function rowOf(run, { clocks, ending, scored, scoreMoves }) {
  const final = run.story.states().at(-1)
  // Whoever plays by a list stands still where a round is over: that is no standstill of the game.
  const over = PLAYERS[run.player].reads && final && ending(final.state)
  const { silent, still, lastChange, ...told } = run.story.told({ clocks, end: over ? Math.min(run.ms, final.at) : run.ms })
  return {
    player: run.player,
    what: PLAYERS[run.player].what,
    ms: run.ms,
    ended: run.ended,
    steps: run.steps,
    ...(run.stepsBySeat.length > 1 ? { stepsBySeat: run.stepsBySeat } : {}),
    ...told,
    // From states alone a race or a long round would read as a standstill, so without a score neither is told.
    // Where the score moves while nobody steps, its changes do not tell whether the game answered.
    ...(scored ? { lastChange, still: scoreMoves ? null : still } : {}),
    ...(run.player === 'follower' ? { silent } : {}),
    ...(run.offNext !== undefined ? { offNext: run.offNext } : {}),
    errors: run.errors,
    notes: run.notes,
    unread: run.unread,
    problems: run.problems,
    blank: run.blank ?? false,
    pictureLostAt: run.lostAt ?? null,
    framesPerSecond: run.framesPerSecond ?? null,
  }
}

/**
 * What the game reports that stood still while the points were made, and not at the same value
 * for every player: a course, a difficulty. Of several that part the players in the same way only
 * the first. Returns [{ name, values: { player: value } }].
 */
function settingsIn(runs) {
  const played = runs.map(run => ({ player: run.player, setting: run.story.setting() })).filter(run => run.setting)
  const parted = new Map()
  for (const name of played[0]?.setting.keys() ?? []) {
    if (name.includes('/') || name === 'score' || ofState(name) || ASIDE.test(name)) continue
    const values = played.map(run => run.setting.get(name))
    if (values.some(text => text === undefined || (numberOf(text) !== null && !Number.isInteger(numberOf(text))))) continue
    const parts = values.map(text => values.indexOf(text)).join()
    if (new Set(values).size > 1 && !parted.has(parts)) parted.set(parts, { name, values: Object.fromEntries(played.map((run, i) => [run.player, JSON.parse(values[i])])) })
  }
  return [...parted.values()].slice(0, 2)
}

const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])

/** What a row needs said beside it, each one line. */
function remarks(row) {
  const out = []
  const say = (text) => out.push(`${row.player}: ${text}`)
  if (ENDED[row.ended]) say(`${ENDED[row.ended]} (at ${seconds(row.ms)} s)`)
  for (const error of row.errors) say(`${seconds(error.at)} s, ${safeLine(error.message)}${error.count > 1 ? ` (${error.count} times)` : ''}`)
  for (const note of [...row.notes, ...row.unread]) say(safeLine(note))
  if (row.offNext) say(`${row.offNext} of its ${row.steps} steps were on a tile the screen named while \`next\` named another of that player`)
  if (row.silent?.ms >= SILENT_MS) say(`the screen asked it for nothing from ${seconds(row.silent.from)} to ${seconds(row.silent.from + row.silent.ms)} s, and it stood still: it remembers nothing that a prompt taught before. Where a game teaches a step once and then leaves it to the player that is no fault, and this row says nothing about that time`)
  return out
}

const alternatives = (values) => Object.entries(Object.groupBy(Object.keys(values), player => String(values[player]))).map(([text, names]) => `${word(text)} for ${list(names)}`).join(', ')

/**
 * runs: from playRuns. Returns { rows, leftOut, settings, scored, lines }: the data of each run, the players
 * that could not play and why, what they did not play alike, whether the game reports a score, and all of it for reading.
 */
export function reportOf(runs, { title, layoutId, seats, seconds: length, seed }) {
  const played = runs.filter(run => run.story)
  const clocks = new Set(played.flatMap(run => run.story.movedBy(0)))
  const idle = played.find(run => run.player === 'idle')?.story
  const scoreMoves = clocks.has('score') || Boolean(idle?.movedBy(Infinity).includes('score'))
  // For somebody who never steps and never gets anywhere, whatever moves is a clock or a counter of what is drawn.
  if (idle && !scoreMoves && idle.states().length < 2) for (const path of idle.movedBy(Infinity)) clocks.add(path)
  const helped = new Set(played.flatMap(run => run.story.helpedIn()))
  const scored = played.some(run => run.story.scored())
  const rows = played.map(run => rowOf(run, { clocks, scored, scoreMoves, ending: (state) => helped.size > 0 && !helped.has(state) }))
  const settings = settingsIn(played)
  const leftOut = runs.filter(run => run.ended === 'left out').map(run => ({ player: run.player, needs: run.reads }))
  const table = [['player', 'steps', ...(scored ? ['no new score or state for'] : []), 'states (seconds)', `the game's numbers, start -> end${rows.some(row => row.laterRounds.length) ? ' of the first round' : ''}`]]
  for (const row of rows) table.push([row.player, `${row.steps}${row.stepsBySeat ? ` (${row.stepsBySeat.join('+')})` : ''}`, ...(scored ? [row.still === null ? 'the score moves by itself' : `${seconds(row.still.ms)} s from ${seconds(row.still.from)}`] : []), statesText(row.states), numbersText(row)])
  const widths = table[0].map((_, i, { length }) => (i < length - 1 ? Math.min(Math.max(...table.map(cells => cells[i].length)), 48) : 0))
  const lines = [
    NOT_PEOPLE,
    `${title}, layout ${layoutId}, ${seats.length} player${seats.length === 1 ? '' : 's'}, ${length} s each, seed ${seed}`,
    ...(rows.length ? table.map(cells => cells.map((cell, i) => cell.padEnd(widths[i])).join(' | ').trimEnd()) : []),
    ...rows.flatMap(remarks),
  ]
  if (rows.length && !scored) lines.push('the game reports no `score` in window.__probe(), so this cannot say how long nothing moved under a player, where another round began, or whether they all played the same course. Report a number named `score` that changes as the players get on, and it can')
  const blank = rows.filter(row => row.blank).map(row => row.player)
  if (blank.length) lines.push(`every picture of ${list(blank)} is one flat colour: the game ran and drew nothing. If that is the design, ignore this`)
  const lost = rows.filter(row => row.pictureLostAt !== null)
  if (lost.length) lines.push(`the browser took the WebGL picture of ${list(lost.map(row => row.player))} away (first at ${seconds(Math.min(...lost.map(row => row.pictureLostAt)))} s) and it never came back: the canvas is empty from there on. A game that handles webglcontextlost and webglcontextrestored can go on after it`)
  for (const { name, values } of settings) lines.push(`they did not all play the same: \`${word(name)}\` was ${alternatives(values)}; compare the numbers only where it is the same`)
  const going = rows.filter(row => PLAYERS[row.player].reads === 'next' && row.ended === 'time' && row.states.length > 1 && row.states.at(-1).state !== row.states[0].state && helped.has(row.states.at(-1).state)).map(row => row.player)
  if (going.length) {
    const longer = Math.min(SECONDS.max, Math.max(120, length * 3))
    lines.push(`${list(going)} ${going.length > 1 ? 'were' : 'was'} still being told what to step on when the ${length} s were over: how a round ends for ${going.length > 1 ? 'them' : 'it'} was not seen${longer > length ? `. Play longer: --seconds ${longer} (over MCP seconds: ${longer}); ${SECONDS.max} is the most` : ''}`)
  }
  if (rows.length) lines.push('one run each, and chance has a large part in it, above all for random and masher: before you call a difference real, play again with other seeds (the same seed makes the same choices, on a clock that never runs quite the same)')
  for (const needs of ['next', 'shown']) {
    const names = leftOut.filter(out => out.needs === needs).map(out => out.player)
    if (names.length) lines.push(`left out: ${list(names)}. The game does not report ${needs === 'next' ? 'the steps that would help right now (`next`' : 'the steps its screen asks for right now (`shown`'} in window.__probe(), on its first screen); ${HOW_TO_ADD}`)
    const problems = [...new Set(runs.flatMap(run => run.problems?.[needs] ?? []))]
    for (const problem of problems.slice(0, 4)) lines.push(`\`${needs}\` was not all readable, and what was not is left out: ${problem}`)
  }
  if (rows.some(row => row.player === 'follower')) {
    const sum = (what) => rows.reduce((n, row) => n + row.alike[what], 0)
    // Two calls a moment apart may disagree once in a while.
    const alike = sum('same') > 50 * sum('other')
    lines.push(`\`shown\` is the game's own word; nothing compared it with the screen${alike ? '. It was the same as `next` all the time: if it is only a copy of it, the follower says nothing' : ''}. Look whether the follower's pictures show what they ask`)
  }
  const slow = rows.filter(row => row.framesPerSecond !== null && row.framesPerSecond < 30)
  if (slow.length) lines.push(`this computer drew only ${Math.min(...slow.map(row => row.framesPerSecond))} to ${Math.max(...slow.map(row => row.framesPerSecond))} frames a second for ${list(slow.map(row => row.player))}: steps land later than they were meant to`)
  return { rows, leftOut, settings, scored, lines }
}

/** What stands above one picture: who, when, the state, and for the follower the cells the screen is said to ask for. unsure: what was not the same, or not read, all the while it was taken (play.js). */
export const labelOf = (player, { at, state, cells, unsure = [] }) => safeLine(`${player} ${Math.round(at / 1000)} s${unsure.includes('state') ? ' (unsure)' : state === null ? '' : `: ${word(state)}`}${player === 'follower' && cells !== undefined ? `, asks ${cells}` : ''}`)
