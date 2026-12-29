// A 3x3 board that lights the cell under each step, with a title menu and a results menu run by the
// captain. Replace the drawing and the rules; keep the shape: read the mat only through
// window.MotionPad, call MotionPad.ready() once the first screen is drawn, and expose
// window.__probe so `mpstudio check` can see that the game reacts.
import * as game from '../game.json'
import { createMenu, followHostCaptain, pickLang, presetSeats, seatGroups } from './menu.js'
import { createMenuView } from './menu-ui.js'

const canvas = document.getElementById('stage')
const W = canvas.width
const H = canvas.height

const gl = canvas.getContext('webgl2')
const ctx2d = gl ? null : canvas.getContext('2d')

function createRenderer() {
  if (!gl) return { clear: () => { ctx2d.fillStyle = '#101418'; ctx2d.fillRect(0, 0, W, H) }, rect: (x, y, w, h, c) => { ctx2d.fillStyle = `rgb(${c[0] * 255},${c[1] * 255},${c[2] * 255})`; ctx2d.fillRect(x, y, w, h) } }
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; uniform vec4 r; uniform vec2 s; void main(){ vec2 px = r.xy + p * r.zw; gl_Position = vec4(px.x / s.x * 2.0 - 1.0, 1.0 - px.y / s.y * 2.0, 0.0, 1.0); }'],
    [gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; uniform vec3 c; out vec4 o; void main(){ o = vec4(c, 1.0); }'],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  gl.uniform2f(gl.getUniformLocation(program, 's'), W, H)
  const rectLocation = gl.getUniformLocation(program, 'r')
  const colorLocation = gl.getUniformLocation(program, 'c')
  gl.viewport(0, 0, W, H)
  return {
    clear() { gl.clearColor(0.063, 0.078, 0.094, 1); gl.clear(gl.COLOR_BUFFER_BIT) },
    rect(x, y, w, h, c) { gl.uniform4f(rectLocation, x, y, w, h); gl.uniform3f(colorLocation, c[0], c[1], c[2]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) },
  }
}

const draw = createRenderer()
const lit = new Map()
let score = 0
let remainingMs = 0

const HOME = 5 // the centre is the player's home spot: the board draws it dim and never lights it
let paused = false

// Title and results are menus: the captain (the one the app names, else the first player to step)
// runs them with their feet, anyone can also touch an option. Play is not a menu: every player's
// steps count there.
const ROUNDS_MS = { normal: 30000, short: 15000 }
const PAGES = {
  title: { options: ['normal', 'short'], title: document.title, subtitle: 'Step to pick a round', labels: { normal: 'Normal round, 30 s', short: 'Short round, 15 s' } },
  results: { options: ['again', 'title'], title: 'Round over', subtitle: '', labels: { again: 'Play again', title: 'Back to the title' } },
}
let page = 'title'
let lastRoundMs = ROUNDS_MS.normal
const MP = window.MotionPad
// The game shows itself with nobody on the mat (`"attract"` in game.json): no menus, one short round
// after another. An older app has no such member, so it is compared with true.
const attract = MP.attract === true
// The hint bar speaks a language game.json declares, so it never differs from the text above it: the
// one the host asks for (MotionPad.language, null when it sends none; else the browser's) when it is
// declared, otherwise the first declared. Write PAGES in a language before you declare it.
const declared = (game.languages ?? ['en']).map((tag) => pickLang(tag))
const asked = pickLang(MP.language ?? navigator.language)
const lang = declared.includes(asked) ? asked : declared[0]
const menu = createMenu({ seats: presetSeats(MP.layout, MP.players), groups: seatGroups(MP.players), options: PAGES.title.options, lang })
const view = createMenuView(document.getElementById('menu'), {
  onPick: (id) => act(menu.pointer(id)),
  onCaptain: (player) => act(menu.setCaptain(player)),
})
// Not tied to a page or to the frame loop: the app changes the captain while the game is paused.
followHostCaptain(MP, (player) => act(menu.hostCaptain(player)))

function show(next) {
  page = next
  if (next === 'play') { MP.setRoute('game'); return }
  MP.setRoute('menu')
  menu.setPage({ options: PAGES[next].options })
}

function startRound(ms) {
  lastRoundMs = ms
  remainingMs = ms
  score = 0
  show('play')
}

function choose(id) {
  if (page === 'title') startRound(ROUNDS_MS[id])
  else if (id === 'again') startRound(lastRoundMs)
  else show('title')
}

function act(events) {
  for (const event of events) {
    if (event.type === 'wave') view.wave(event.player)
    else if (event.type === 'confirm') choose(event.id)
    else if (event.type === 'back' && page === 'results') show('title')
    else if (event.type === 'leave') MP.exit()
  }
}
if (attract) startRound(ROUNDS_MS.short)
else MP.setRoute('menu')

MP.on('down', (e) => {
  if (e.cell === HOME) return
  if (page !== 'play') act(menu.feed(e))
  else score += 1
  lit.set(e.cell, performance.now())
})
MP.on('up', (e) => { if (page !== 'play') act(menu.feed(e)) })
// While the host has the game paused no events arrive; a game with a clock stops it here.
MP.on('pause', () => { paused = true; last = null })
MP.on('resume', () => { paused = false })

let last = null
function frame(now) {
  const dt = last === null || paused ? 0 : Math.min(now - last, 250)
  last = now
  if (dt > 0) {
    if (page !== 'play') act(menu.tick(dt))
    else {
      remainingMs = Math.max(0, remainingMs - dt)
      if (remainingMs === 0) { if (attract) startRound(lastRoundMs); else show('results') }
    }
  }
  draw.clear()
  const size = 200
  const gap = 20
  const left = (W - (3 * size + 2 * gap)) / 2
  const top = (H - (3 * size + 2 * gap)) / 2
  for (let cell = 1; cell <= 9; cell++) {
    const x = left + ((cell - 1) % 3) * (size + gap)
    const y = top + Math.floor((cell - 1) / 3) * (size + gap)
    const glow = Math.max(0, 1 - (now - (lit.get(cell) ?? -1e9)) / 400)
    if (cell === HOME) draw.rect(x, y, size, size, [0.1, 0.12, 0.15])
    else draw.rect(x, y, size, size, [0.16 + 0.7 * glow, 0.2 + 0.5 * glow, 0.26 + 0.1 * glow])
  }
  const shown = page === 'play' ? null : PAGES[page]
  view.update(menu, { ...(shown ?? PAGES.title), show: shown !== null, subtitle: page === 'results' ? `Score ${score}` : shown?.subtitle })
  requestAnimationFrame(frame)
}

// The steps that would help now, for who plays by them: the simulated players of `playtest --play`,
// and the one on the mat while the game shows itself. Here every step scores, so any tile will do.
function nextSteps() {
  if (paused || page === 'results') return []
  if (page === 'play' || menu.captain === null) return MP.players.map(({ player }) => ({ player }))
  const { confirm, prev, next } = menu.roles
  return (confirm ? [confirm] : [prev, next]).map((key) => ({ player: menu.captain, key }))
}

window.__probe = () => ({ state: paused ? 'paused' : page, score, captain: menu.captain, next: nextSteps() })
requestAnimationFrame((now) => {
  frame(now)
  MP.ready()
})
