// Samples window.__probe() around the steps of a session. A sample is asked for and collected at the
// end, so a foot after a wait moves when it would without evidence; a foot that follows another step
// with no wait between lets the sample answer first, which takes a slow page one frame.
import { evidenceOf, READ_CHARS } from './evidence.js'

// Runs in the page: after `skip` frames, one sample a frame, `count` of them.
const SAMPLE = async ({ skip, count, most }) => {
  const frame = () => new Promise(done => requestAnimationFrame(done))
  const read = () => {
    if (typeof window.__probe !== 'function') return { absent: true }
    try {
      const text = JSON.stringify(window.__probe()) ?? 'null'
      return text.length > most ? { chars: text.length } : { value: JSON.parse(text) }
    } catch { return { threw: true } }
  }
  for (let i = 0; i < skip; i++) await frame()
  const out = [read()]
  while (out.length < count) { await frame(); out.push(read()) }
  return out
}
// A page that draws no more frames never answers; the session goes on without that sample.
const ANSWER_MS = 2000
// How much of a wait's end is watched for what runs on its own, and the shortest wait that has room for it.
const REST_MS = 100
const REST_FRAMES = 4
// A page busy drawing answers only between two frames, and a foot sent after the answer waits for the
// next gap. So the sample at the end of a wait is asked for this much early at most, by how long the page takes.
// What the game's own clock changes after that is told with the next step. A second sample right before
// the foot would tell the two apart, and would make every foot after a wait a frame late.
const EARLY_MOST_MS = 200

/** stage: { page }, the page in play; it may be another one later in the session. */
export function createTrail(stage) {
  const entries = []
  const rests = []
  let start = Promise.resolve([null])
  let told = null
  let stepped = false
  let slow = 0 // how long the page takes for a frame or an answer: the slowest of late
  const sample = (skip, count = 1) => {
    let timer
    const from = Date.now()
    const late = new Promise((ok) => { timer = setTimeout(ok, ANSWER_MS, []) })
    const asked = stage.page.evaluate(SAMPLE, { skip, count, most: READ_CHARS }).catch(() => [])
    return Promise.race([asked, late]).finally(() => { clearTimeout(timer); slow = Math.max((Date.now() - from) / (skip + count), slow * 0.8) })
  }
  const add = ({ from, did, judged }, step, asked) => {
    told = null
    entries.push({ step: from === step ? `${step}` : `${from}-${step}`, did, judged, early: !stepped, asked })
  }
  /** A step with what is told together with it. */
  const joined = (step, did, judged) => (told ? { ...told, did: `${told.did}, then ${did}` } : { from: step, did, judged })

  return {
    /** Nobody has stepped yet: the first value, and what changes on its own. seen: values read just before. */
    async begin(seen = []) {
      start = sample(0, REST_FRAMES)
      rests.push({ asked: start.then(now => [...seen.map(value => ({ value })), ...now]) })
      await start
    },
    /**
     * A foot is about to move. Input can overtake a sample that is still asked for, and an earlier
     * one can answer after a later one, so all of them are awaited; a quiet moment that is still
     * being watched is over, and is not counted.
     */
    async foot() {
      stepped = true
      for (const rest of rests) if (rest.watching) rest.disturbed = true
      await Promise.all(entries.map(e => e.asked))
    },
    /**
     * A step is done. next 'wait': the wait that follows is told with it, since that is when the
     * game answers; next 'same': so is the next step, which is to come at once; next 'press': the
     * sample is asked for now; otherwise two frames later. judged: false for what no player did.
     */
    did(step, did, { next, judged = true } = {}) {
      const one = joined(step, did, judged)
      if (next === 'wait' || next === 'same') told = one
      else add(one, step, sample(next === 'press' ? 0 : 2))
    },
    /** Waits; resting: no foot is down, so what changes at the end of the wait runs on its own. */
    async wait(step, ms, { resting = true } = {}) {
      if (resting && ms >= REST_MS * 1.5) {
        const rest = { watching: true }
        rest.asked = stage.page.waitForTimeout(ms - REST_MS).then(() => sample(0, REST_FRAMES), () => []).finally(() => { rest.watching = false })
        rests.push(rest)
      }
      const end = Date.now() + ms
      const early = Math.min(slow * 1.5 + 10, EARLY_MOST_MS, ms / 2)
      await stage.page.waitForTimeout(ms - early)
      const asked = sample(0)
      await stage.page.waitForTimeout(Math.max(0, end - Date.now()))
      add(told ? joined(step, `${ms} ms`) : { from: step, did: `wait ${ms} ms`, judged: true }, step, asked)
    },
    /** Every sample asked for is in; before the page goes away. */
    async settled() {
      await Promise.all([...entries, ...rests].map(e => e.asked))
    },
    async end() {
      const taken = []
      for (const { asked, ...entry } of entries) taken.push({ ...entry, sample: (await asked)[0] ?? null })
      const quiet = await Promise.all(rests.map(async (rest) => { const got = await rest.asked; return rest.disturbed ? [] : got }))
      return evidenceOf({ start: (await start)[0] ?? null, entries: taken, rests: quiet })
    },
  }
}

/** The same for a session nobody asks evidence of: it waits, and leaves the page alone. */
export const noTrail = (stage) => ({
  async begin() {},
  async foot() {},
  did() {},
  wait: (_step, ms) => stage.page.waitForTimeout(ms),
  async settled() {},
  end: async () => null,
})
