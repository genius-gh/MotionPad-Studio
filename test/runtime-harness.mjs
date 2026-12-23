// Loads runtime/motionpad.js into a vm context with a fake clock, fake timers and a fake
// transport, so event vectors run in Node.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

export const RUNTIME_SOURCE = readFileSync(new URL('../contracts/motionpad-web/motionpad.js', import.meta.url), 'utf8')

/** mode: 'android' | 'ios' | 'keyboard'. startMs: the page clock at injection. source: another runtime, or the script a server answered. */
export function loadRuntime({ mode = 'keyboard', startMs = 1000, fetch, boot, timeOrigin, source = RUNTIME_SOURCE } = {}) {
  let clock = startMs
  let timerId = 0
  const timers = new Map()
  const sent = []
  const reported = []
  const debug = []
  const windowListeners = {}

  const w = {
    performance: { now: () => clock, timeOrigin },
    setTimeout: (fn, ms) => { timers.set(++timerId, { at: clock + ms, fn }); return timerId },
    clearTimeout: (id) => { timers.delete(id) },
    setInterval: (fn, ms) => { timers.set(++timerId, { at: clock + ms, fn, every: ms }); return timerId },
    clearInterval: (id) => { timers.delete(id) },
    addEventListener: (type, fn) => { (windowListeners[type] ??= []).push(fn) },
    reportError: (e) => { reported.push(e) },
    console: { debug: (line) => debug.push(line) },
    location: { href: 'http://127.0.0.1:5000/index.html' },
    URL,
    fetch,
  }
  const eventSources = []
  w.EventSource = function (url) { this.url = url; eventSources.push(this) }
  w.window = w
  if (boot) w.__mpBoot = boot
  if (mode === 'android') w.__mpHost = { postMessage: (s) => sent.push(JSON.parse(s)) }
  if (mode === 'ios') w.webkit = { messageHandlers: { __mpHost: { postMessage: (s) => sent.push(JSON.parse(s)) } } }

  const context = vm.createContext(w)
  vm.runInContext(source, context, { filename: 'motionpad.js' })

  function advance(ms) {
    const until = clock + ms
    for (;;) {
      let next = null
      for (const [id, t] of timers) if (t.at <= until && (next === null || t.at < next[1].at)) next = [id, t]
      if (!next) break
      const [id, t] = next
      clock = t.at
      if (t.every) t.at += t.every
      else timers.delete(id)
      t.fn()
    }
    clock = until
  }

  function deliver(message) {
    const text = typeof message === 'string' ? message : JSON.stringify(message)
    if (mode === 'android') w.__mpHost.onmessage({ data: text })
    else w.__mpDeliver(text)
  }

  function key(type, code, extra = {}) {
    for (const fn of windowListeners[type] ?? []) fn({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra })
  }

  function blur() {
    for (const fn of windowListeners.blur ?? []) fn({})
  }

  return { eventSources, window: w, MotionPad: w.MotionPad, sent, reported, debug, advance, deliver, key, blur, now: () => clock }
}
