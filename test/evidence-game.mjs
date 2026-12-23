// A game for the playtest evidence tests: it draws what it feels and reports it.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-evidence-${name}-`))

/** A game that draws what it feels and reports it: who holds what, for how long, and what it saved. busyMs: how long each of its frames keeps the page. */
export function feeling({ probe = '', busyMs = 0, pad = { layouts: ['pairs4'], players: { min: 1, max: 4 } } } = {}) {
  const dir = temp('game')
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'feeling', title: 'Feeling', version: '0.1.0', entry: 'index.html', languages: ['en', 'ja'], tags: ['arcade'], pad }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>f</title><style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style></head><body><canvas></canvas><script src="main.js"></script></body></html>')
  writeFileSync(join(dir, 'dist', 'main.js'), `const g = document.querySelector('canvas').getContext('2d')
let state = 'title', most = 0, last = '', saved = Number(localStorage.getItem('saved') ?? 0)
const since = new Map(), held = {}
const draw = () => { g.fillStyle = state === 'title' ? '#246' : '#264'; g.fillRect(0, 0, 300, 150); g.fillStyle = '#fff'; g.fillText(state + ' ' + [...since.keys()], 20, 40) }
MotionPad.on('down', (e) => {
  since.set(e.cell, e.t); most = Math.max(most, since.size); last = e.player + ' ' + e.key
  if (since.size === 2) { state = 'play'; localStorage.setItem('saved', saved = saved + 1) }
  draw()
})
MotionPad.on('up', (e) => { held[e.cell] = Math.round(e.t - since.get(e.cell)); since.delete(e.cell); draw() })
window.__probe = () => (${probe || "{ state, most, last, down: [...since.keys()], held, saved, clock: Math.round(performance.now()), lang: String(MotionPad.language), browser: navigator.language, size: innerWidth + 'x' + innerHeight, players: MotionPad.players.length }"})
draw()
${busyMs ? `const work = () => { const from = performance.now(); while (performance.now() - from < ${busyMs}); requestAnimationFrame(work) }; work()` : ''}
MotionPad.ready()
`)
  return dir
}
