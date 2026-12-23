// Whether the steps of a session moved the game on, judged from what window.__probe() returned.

// They change while the game stands where it was: the pause flag, and who runs the menu.
const ASIDE = new Set(['paused', 'captain'])
// The steps a game names for simulated players (play-steps.js), at the top of what it reports.
const NAMED_STEPS = new Set(['next', 'shown'])

/** Every leaf of a probe value: Map of path to its JSON text. all: with the ones that are not progress. */
function leaves(value, all = false, path = [], out = new Map()) {
  if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) if (all || !(ASIDE.has(key) || (path.length === 0 && NAMED_STEPS.has(key)))) leaves(inner, all, [...path, key], out)
  } else {
    out.set(path.join('/'), JSON.stringify(value))
  }
  return out
}

/** Every value in a probe value, by its path ("menu/focus"), as JSON text. */
export const valuesIn = (value) => leaves(value, true)

function differing(a, b) {
  const x = leaves(a)
  const y = leaves(b)
  return [...new Set([...x.keys(), ...y.keys()])].filter(path => x.get(path) !== y.get(path))
}

/** What differs between two probe values, the state first and then the shortest paths, so a deep list hides nothing: [path, JSON text before, JSON text after], undefined where there was or is none. */
export function differences(a, b) {
  const x = valuesIn(a)
  const y = valuesIn(b)
  const paths = [...new Set([...x.keys(), ...y.keys()])].filter(path => x.get(path) !== y.get(path))
  const rank = (path) => (ofState(path) ? 0 : path.split('/').length)
  return paths.sort((p, q) => rank(p) - rank(q)).map(path => [path, x.get(path), y.get(path)])
}

/** The paths that changed between values read one after another while nobody stepped; one that moves more slowly than the reading lasted is missed. */
export function movesAlone(values) {
  return new Set(values.slice(1).flatMap((value, i) => differing(values[i], value)))
}

export const ofState = (path) => path === 'state' || path.startsWith('state/')
const hasState = (value) => value !== null && typeof value === 'object' && Object.hasOwn(value, 'state')

/**
 * probes: the samples of one session in order, { value, paused? }; alone: movesAlone of the same
 * session. A sample taken while the host had the game paused is left out, and so is every value
 * that moves alone (a clock, a frame time): neither says that a step did something. Returns
 *   moved  whether anything else changed; null when there is nothing to compare, or when the
 *          state itself moves alone, so a step cannot be told from the clock
 *   left   whether the game left its first state: its `state`, or `moved` for a probe without one
 */
export function progressOf(probes, alone = new Set()) {
  const values = probes.filter(p => p.value !== undefined && !p.paused).map(p => p.value)
  if (values.length < 2 || [...alone].some(ofState)) return { moved: null, left: null }
  const changed = values.slice(1).flatMap(value => differing(values[0], value)).filter(path => !alone.has(path))
  const moved = changed.length > 0
  return { moved, left: hasState(values[0]) ? changed.some(ofState) : moved }
}
