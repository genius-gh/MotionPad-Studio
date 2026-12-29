// The steps an agent starts that need a person (a passphrase typed on a local page, a code scanned
// by a phone). A tool call never waits for the person: it starts the step, reports "waiting" and
// returns a handoff id; the agent asks again with handoff_status once the person says they are done.
// Sessions live in this server process only.
import { randomBytes } from 'node:crypto'
import { StudioError } from '../core/findings.js'

export const MAX_ACTIVE = 4
// A finished session nobody asked about is dropped after this long.
export const KEEP_FINISHED_MS = 10 * 60 * 1000
const FINAL = new Set(['done', 'cancelled', 'timeout', 'stopped'])
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms).unref() })

/**
 * A session is { id, kind, key, close(), peek() }: peek() is the state right now, null while the
 * person is still needed, else { state, result? } with state one of done, cancelled, timeout, stopped.
 * detail() (optional) is a short public word for how far the person's step has come; info.page (optional) is the
 * watchPage of its page, reported as pageState while the step waits, and afterwards when the page never ran. A session whose peek() settles for good (it never goes back to null) is dropped after it was read.
 */
export function createHandoffs({ keepFinishedMs = KEEP_FINISHED_MS } = {}) {
  const sessions = new Map()
  const timers = new Map()

  const forget = (id) => {
    clearTimeout(timers.get(id))
    timers.delete(id)
    sessions.delete(id)
  }
  const isActive = (s) => s.peek() === null

  function room() {
    const active = [...sessions.values()].filter(isActive).length
    if (active >= MAX_ACTIVE) throw new StudioError(`${active} steps are already waiting for a person; let them finish (or have the person close their pages) before starting another`, 'E_ARGS')
  }

  function add(session) {
    room()
    const id = randomBytes(9).toString('base64url')
    const kept = { ...session, id }
    sessions.set(id, kept)
    // Without a read, a finished session is dropped after a while; the check repeats until it has finished.
    const sweep = () => {
      if (!sessions.has(id)) return
      if (kept.peek() === null) { timers.set(id, setTimeout(sweep, keepFinishedMs).unref()); return }
      forget(id)
    }
    timers.set(id, setTimeout(sweep, keepFinishedMs).unref())
    return kept
  }

  return {
    add,
    /** Throws when four steps already wait for a person; call it before starting one. */
    room,
    /** The waiting session with this key (for example the same project's export), if any. */
    waiting: (key) => [...sessions.values()].find((s) => s.key === key && isActive(s)) ?? null,
    forget,
    /** Waits up to waitMs for the person's step to end, then reports it; a finished session is dropped once read. */
    async status(id, waitMs = 0) {
      const s = sessions.get(id)
      const pageState = () => (s.info?.page ? { pageState: s.info.page.state } : {})
      if (!s) throw new StudioError('no such handoff: it was never started here, or it finished and was already read, or it expired', 'E_ARGS', 'If the person has not finished the step, call its own tool again: it opens a new page. The status tool shows the last export, key_show the author key.')
      const until = Date.now() + waitMs
      let now = s.peek()
      while (now === null && Date.now() < until) { await sleep(100); now = s.peek() }
      if (now === null) return { state: 'waiting-for-person', ...(s.detail ? { detail: s.detail() } : {}), ...pageState() }
      forget(id)
      return pageState().pageState === 'running' ? now : { ...now, ...pageState() }
    },
    async closeAll() {
      const all = [...sessions.values()]
      for (const id of [...sessions.keys()]) forget(id)
      await Promise.all(all.map((s) => Promise.resolve(s.close()).catch(() => {})))
    },
    size: () => sessions.size,
  }
}

export const isFinal = (state) => FINAL.has(state)
