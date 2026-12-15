// `playtest --shots <file.json>`: a scripted session that takes screenshots at chosen game states.
// The file is { "steps": [...] }; each step is exactly one of
//   { "cell": 1-9, "holdMs": 80 }                 press a cell (the keyboard key that stands for it)
//   { "wait": ms }                                 wait on the page's clock
//   { "waitFor": { "<probe key>": value, ... }, "timeoutMs": 10000 }
//                                                  wait until window.__probe() holds those values
//   { "shot": "<name>" }                           screenshot into <out>/shots/<name>.png
import { readFile } from 'node:fs/promises'

export const CELL_KEYS = Object.freeze(['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyC'])
const MAX_STEPS = 200
const MAX_WAIT_MS = 60000
const NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/
const isMs = (v, max) => Number.isInteger(v) && v >= 0 && v <= max

/** Throws a message naming the step that is wrong; returns the steps. */
export function parseShots(value) {
  if (value === null || typeof value !== 'object' || !Array.isArray(value.steps) || value.steps.length < 1 || value.steps.length > MAX_STEPS) {
    throw new Error(`shots file: { "steps": [...] } with 1 to ${MAX_STEPS} steps`)
  }
  const names = new Set()
  value.steps.forEach((step, i) => {
    const where = `shots file: step ${i + 1}`
    if (step === null || typeof step !== 'object' || Array.isArray(step)) throw new Error(`${where} is not an object`)
    const kinds = ['cell', 'wait', 'waitFor', 'shot'].filter(k => k in step)
    if (kinds.length !== 1) throw new Error(`${where} needs exactly one of cell, wait, waitFor, shot`)
    const allowed = { cell: ['cell', 'holdMs'], wait: ['wait'], waitFor: ['waitFor', 'timeoutMs'], shot: ['shot'] }[kinds[0]]
    for (const key of Object.keys(step)) if (!allowed.includes(key)) throw new Error(`${where}: unknown key "${key}"`)
    if (kinds[0] === 'cell' && !(Number.isInteger(step.cell) && step.cell >= 1 && step.cell <= 9)) throw new Error(`${where}: cell is 1 to 9`)
    if (step.holdMs !== undefined && !isMs(step.holdMs, 10000)) throw new Error(`${where}: holdMs is 0 to 10000`)
    if (kinds[0] === 'wait' && !isMs(step.wait, MAX_WAIT_MS)) throw new Error(`${where}: wait is 0 to ${MAX_WAIT_MS} ms`)
    if (kinds[0] === 'waitFor' && (step.waitFor === null || typeof step.waitFor !== 'object' || Array.isArray(step.waitFor) || Object.keys(step.waitFor).length < 1)) throw new Error(`${where}: waitFor is an object of probe values`)
    if (step.timeoutMs !== undefined && !isMs(step.timeoutMs, MAX_WAIT_MS)) throw new Error(`${where}: timeoutMs is 0 to ${MAX_WAIT_MS}`)
    if (kinds[0] === 'shot') {
      if (typeof step.shot !== 'string' || !NAME.test(step.shot)) throw new Error(`${where}: shot name is lower-case letters, digits, - and _ (up to 40)`)
      if (names.has(step.shot)) throw new Error(`${where}: shot name "${step.shot}" is used twice`)
      names.add(step.shot)
    }
  })
  return value.steps
}

export async function readShots(file) {
  let value
  try { value = JSON.parse(await readFile(file, 'utf8')) } catch (error) { throw new Error(`cannot read shots file ${file}: ${error.message}`) }
  return parseShots(value)
}

/** True when every key of `want` equals the same key of `have` (objects compared by their JSON). */
export const probeMatches = (have, want) => have !== null && typeof have === 'object' && Object.entries(want).every(([k, v]) => JSON.stringify(have[k]) === JSON.stringify(v))
