// The work of a long tool does not belong to the call that asked for it: a host gives up on a call
// after a while (60 s in most, unless its settings say otherwise). It is a run. The call waits for
// it until shortly before that and then answers with the run's id; a call that names the id waits
// again. Runs live in this server process only.
import { StudioError } from '../core/findings.js'

export const ANSWER_MS = 45000
const KEPT = 4

/** Options: answerMs, how long one call waits. */
export function createRuns({ answerMs = ANSWER_MS } = {}) {
  const runs = new Map()
  let count = 0

  function working(run) {
    const seconds = Math.round((Date.now() - run.began) / 1000)
    const tell = `still working${run.step ? ` (${run.step})` : ''}, ${seconds} s so far: call ${run.tool} again with the same ${run.names} and run: "${run.id}" to wait for the result; until then leave build, check, clean and export of this project alone, and its files as they are`
    return { structured: { state: 'working', run: run.id, seconds, ...(run.step ? { step: run.step } : {}), tell }, text: tell }
  }

  return {
    /**
     * A run to wait for instead of starting the same one twice: one that goes on, or with `once` (a
     * second one would make a second thing) one whose end nobody has read.
     */
    same: ({ tool, asked, once }) => [...runs.values()].find(r => r.tool === tool && r.asked === asked && (!r.over || (once && !r.read))),
    find: (test) => [...runs.values()].find(test),
    get(id, { tool, about }) {
      const run = runs.get(id)
      if (run?.tool !== tool || run.about !== about) throw new StudioError(`there is no such run of ${tool} for this project: it was never started here, or it ended long ago`, 'E_ARGS', `Call ${tool} again without run: that starts a new one.`)
      return run
    },
    /**
     * work(progress) resolves to the reply and never rejects. kind: the first part of the id; about
     * and names: what the run belongs to and the argument that says it; asked: the arguments, to
     * know the same call again; step: what it does until it reports something.
     */
    start({ tool, kind = tool, about, names, asked, step }, work) {
      for (const [id, { over }] of runs) if (runs.size >= KEPT && over) runs.delete(id)
      count += 1
      const run = { id: `${kind}-${count}`, tool, kind, about, names, asked, step, began: Date.now(), over: false, read: false, hear: null }
      runs.set(run.id, run)
      run.done = work((message) => { run.step = message; run.hear?.(message) }).then((reply) => { run.reply = reply; run.over = true })
      return run
    },
    /** Waits for the run, counted from `since` (when the call came in), and answers it. */
    async answer(run, { progress = () => {}, signal, since = Date.now() } = {}) {
      run.hear = progress
      let timer
      await Promise.race([run.done, new Promise((ok) => { timer = setTimeout(ok, answerMs - (Date.now() - since)) })])
      clearTimeout(timer)
      if (run.hear === progress) run.hear = null
      if (!run.over) return working(run)
      // A host that has given up never sees this answer.
      if (!signal?.aborted) run.read = true
      return run.reply
    },
  }
}
