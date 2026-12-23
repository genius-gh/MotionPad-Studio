// What the game tells simulated players (`mpstudio playtest . --play`) in window.__probe():
//   next   the steps that would help now, by the rules, whether or not the screen says so
//   shown  the steps the screen asks for now, from what is drawn
// Pure functions of the screen main.js hands in, called only when somebody reads the probe.
import { GOOD_MS, RING_TAIL_MS, eachRing } from './logic.js'

const ANY_TILE = Object.freeze([Object.freeze({ player: 0 })])
const NOTHING = Object.freeze([])

const inPlay = (state) => state === 'countdown' || state === 'play'
const onTitle = (state) => state === 'boot' || state === 'title'

/**
 * The rings on the screen, up to `lateMs` past their moment, when it stands at song time `drawnMs`
 * and the song itself is at `songMs`: 3-2-1 after a pause holds the rings still while the song comes back.
 */
function rings(scorer, drawnMs, songMs, lateMs) {
  const out = []
  eachRing(scorer, drawnMs, (note, ahead) => { if (ahead >= -lateMs) out.push({ cell: note.cell, inMs: Math.round(note.ms - songMs) }) })
  return out
}

/**
 * screen: { state, paused, loaded, loadFailed, startRequested, howtoOpen (the how-to takes a start),
 * scorer, songMs }. A step on the title before the game is loaded is remembered, so it helps too.
 * On the results nothing does: a step there throws the round's numbers away.
 */
export function nextSteps({ state, paused, loaded, loadFailed, startRequested, howtoOpen, scorer, songMs }) {
  if (paused) return NOTHING
  if (onTitle(state)) return loaded || !(loadFailed || startRequested) ? ANY_TILE : NOTHING
  if (state === 'howto') return howtoOpen ? ANY_TILE : NOTHING
  // A step a little after the ring has closed still counts.
  return inPlay(state) ? rings(scorer, songMs, songMs, GOOD_MS) : NOTHING
}

/**
 * screen: { state, paused, startHint, goHint, replayHint (whether "step on any square" is on the
 * title, on the how-to and on the results), scorer, songMs, drawnMs }.
 */
export function shownSteps({ state, paused, startHint, goHint, replayHint, scorer, songMs, drawnMs }) {
  if (paused) return NOTHING
  if (onTitle(state)) return startHint ? ANY_TILE : NOTHING
  if (state === 'howto') return goHint ? ANY_TILE : NOTHING
  // Any square but the one that leaves, which a short step does not do.
  if (state === 'results') return replayHint ? ANY_TILE : NOTHING
  return inPlay(state) ? rings(scorer, drawnMs, songMs, RING_TAIL_MS) : NOTHING
}
