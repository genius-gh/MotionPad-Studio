// Stand-ins for what the renderer and src/main.js need from a browser. Nothing is drawn: a test asks
// what was asked of them.
import { readFileSync } from 'node:fs'
import { CELLS } from './bot.mjs'

/**
 * A canvas whose WebGL context counts what is made and how often a picture is begun. fire(type)
 * loses the context or gives it back as a browser does; with { again: true } it is lost once more
 * before the page hears that it is back. What a listener throws is kept in `errors`: a browser
 * reports it and goes on.
 */
export function fakeCanvas() {
  const made = { program: 0, buffer: 0, texture: 0 }
  const drawn = { pictures: 0 }
  const on = {}
  const bound = []
  const errors = []
  let lost = false
  const context = new Proxy({}, {
    get(_, name) {
      if (name === 'createProgram') return () => ({ program: ++made.program })
      if (name === 'createBuffer') return () => ({ buffer: ++made.buffer })
      if (name === 'createTexture') return () => ({ texture: ++made.texture })
      if (name === 'bindTexture') return (_target, tex) => bound.push(tex)
      if (name === 'clear') return () => { drawn.pictures++ }
      if (name === 'getUniformLocation') return (program, uniform) => ({ program, uniform })
      if (name === 'isContextLost') return () => lost
      // A lost context makes nothing, and has no reason to give for it.
      if (/^(getShaderParameter|getProgramParameter)$/.test(name)) return () => !lost
      if (/^get(Shader|Program)InfoLog$/.test(name)) return () => (lost ? null : '')
      return /^[A-Z_0-9]+$/.test(name) ? name : () => 0
    },
  })
  const fire = (type, { again = false } = {}) => {
    lost = type === 'webglcontextlost' || again
    try { on[type]?.({ preventDefault() { drawn.kept = true } }) } catch (error) { errors.push(error) }
  }
  return { made, bound, drawn, errors, getContext: () => context, addEventListener: (type, listener) => { on[type] = listener }, fire }
}

/** Stands for any element or event target: every property is another one, every call does nothing. */
const anything = () => new Proxy(function () {}, {
  get(target, name) {
    if (name === Symbol.iterator) return function* () {}
    if (name === Symbol.toPrimitive) return () => ''
    return (target[name] ??= anything())
  },
  apply: () => anything(),
})

/**
 * Just enough of a page for src/main.js: the canvas above, the game's own files from public/, and
 * animation frames that come when the test says so. attract: the host lets the game show itself. Returns { canvas, probe(), feed(type, event), frames(n) }.
 */
export async function openPage({ players = 1, attract } = {}) {
  const canvas = fakeCanvas()
  const listeners = {}
  let queue = []
  let now = 0
  const seats = Array.from({ length: players }, (_, player) => ({ player, group: player, cells: Object.values(CELLS[player]) }))
  globalThis.window = globalThis
  globalThis.location = { search: '' }
  globalThis.document = { documentElement: {}, fonts: { ready: Promise.resolve() }, createElement: anything, getElementById: (id) => (id === 'stage' ? canvas : anything()) }
  globalThis.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(`../public/${url}`, import.meta.url), 'utf8')), blob: async () => url })
  globalThis.createImageBitmap = async () => ({ width: 64, height: 64 })
  globalThis.requestAnimationFrame = (callback) => { queue.push(callback) }
  const ready = new Promise((resolve) => {
    globalThis.MotionPad = { attract, layout: 'cross2', players: seats, language: 'en', captain: null, assets: { url: (path) => path }, on: (type, listener) => { listeners[type] = listener }, ready: resolve, setRoute() {}, exit() {} }
  })
  await import('../src/main.js')
  await ready
  now = performance.now()
  const settle = async () => { for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve)) }
  await settle()
  return {
    canvas, settle, probe: () => window.__probe(), feed: (type, event) => listeners[type]({ type, ...event }),
    /** n animation frames, 1/60 s apart, as a browser runs them: everything asked for before each one. */
    frames(n) { for (let i = 0; i < n; i++) { const due = queue; queue = []; now += 1000 / 60; for (const callback of due) callback(now) } },
  }
}
