// Games for the tests of simulated players: whoever plays one, it is known beforehand how it goes.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLI, cleanEnv } from './helpers.mjs'

/**
 * Each player has one lit tile and scores a point on it. Every step, right or wrong, draws anew
 * which one is lit, so stepping without looking is right half the time, also from one tile to the
 * other and back, which is what a slow computer leaves of quick steps. rule: 'aim' (only the lit
 * tile scores, a wrong one costs `cost` points), 'mash' (every step scores) or 'title' (no step ever
 * leaves the title). cost: with 2, steps made without looking lose more than they win and end near
 * nothing, however many there were; with 0 the game pays for them. shown: 'lit' (says and draws the
 * lit tile), 'wrong' (says and draws another one), 'nothing' (says that it draws none), 'copy' (says
 * the lit tile and draws none) or null (is not reported). next: false to leave it out. crashAt: the
 * score at which a step throws and the page stops drawing. seconds: when the round ends; 0 never.
 * probe: the body of another __probe, which may call `usual()`. script: more of the game.
 */
export function lights({ rule = 'aim', cost = 2, shown = 'lit', next = true, crashAt = 0, seconds = 0, pad = { layouts: ['pairs4'], players: { min: 1, max: 4 } }, probe = 'return usual()', script = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-play-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'lights', title: 'Lights', version: '0.1.0', entry: 'index.html', languages: ['en'], tags: ['arcade'], pad }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>l</title><style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style></head><body><canvas width="960" height="540"></canvas><script src="main.js"></script></body></html>')
  writeFileSync(join(dir, 'dist', 'main.js'), `const g = document.querySelector('canvas').getContext('2d')
let state = 'title', score = 0, began = 0, dead = false, n = 0
const seats = MotionPad.players.map((p) => p.cells)
const lit = seats.map((cells) => cells[0])
const other = (p) => seats[p].find((cell) => cell !== lit[p])
let luck = 1
const again = () => { luck = (luck * 16807) % 2147483647; return luck % 1000 < 500 }
MotionPad.on('down', (e) => {
  if (dead || e.player === null) return
  if (state === 'title') { if (${JSON.stringify(rule)} !== 'title') { state = 'play'; began = MotionPad.now() } return }
  if (state !== 'play') return
  const good = e.cell === lit[e.player]
  if (${JSON.stringify(rule)} === 'mash' || good) score++
  else score = Math.max(0, score - ${cost})
  if (!again()) lit[e.player] = other(e.player)
  if (${crashAt} && score >= ${crashAt}) { dead = true; throw new Error('boom') }
})
const steps = (tile) => state === 'title' ? seats.map((_, player) => ({ player })) : state === 'play' ? seats.map((_, player) => ({ player, cell: tile(player) })) : []
const says = { lit: () => steps((p) => lit[p]), wrong: () => steps(other), copy: () => steps((p) => lit[p]), nothing: () => [] }[${JSON.stringify(shown)}]
const usual = () => ({ state, score${next ? ', next: steps((p) => lit[p])' : ''}${shown ? ', shown: says()' : ''} })
window.__probe = () => { n++; ${probe} }
const draw = () => {
  if (dead) return
  if (${seconds} && state === 'play' && MotionPad.now() - began > ${seconds * 1000}) state = 'results'
  g.fillStyle = state === 'title' ? '#246' : state === 'play' ? '#232' : '#424'
  g.fillRect(0, 0, 960, 540)
  g.fillStyle = '#fff'
  g.font = '60px sans-serif'
  g.fillText(state + ' ' + score, 40, 80)
  const drawn = ${JSON.stringify(shown)} === 'lit' ? lit : ${JSON.stringify(shown)} === 'wrong' ? seats.map((_, p) => other(p)) : []
  if (state === 'play') for (const cell of drawn) { g.fillStyle = '#fd4'; g.fillRect(380 + ((cell - 1) % 3) * 110, 160 + Math.floor((cell - 1) / 3) * 110, 100, 100) }
  requestAnimationFrame(draw)
}
draw()
${script}
MotionPad.ready()
`)
  return dir
}

/** The command line, without holding up the tests that run beside this one. onChild gets its process; env: more variables for it. */
export const mpstudio = (args, onChild = () => {}, env) => new Promise((ok) => onChild(execFile(process.execPath, [CLI, ...args], { env: cleanEnv(env), encoding: 'utf8', timeout: 280000 }, (error, stdout, stderr) => ok({ status: error ? error.code : 0, stdout, stderr }))))

/** Every process of this computer: [{ pid, parent, name }]. */
function processes() {
  const [command, args] = process.platform === 'win32'
    ? ['powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.Name)" }']]
    : ['ps', ['-A', '-o', 'pid=,ppid=,comm=']]
  return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\n').map(line => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(line)).filter(Boolean).map(([, pid, parent, name]) => ({ pid: Number(pid), parent: Number(parent), name }))
}
const isBrowser = ({ name }) => /chrom/i.test(name)
/** The browser that the process `pid` started, and all it started itself. */
export function browserOf(pid) {
  const all = processes()
  const found = all.filter(p => p.parent === pid && isBrowser(p))
  for (const { pid: of } of found) found.push(...all.filter(p => p.parent === of && !found.includes(p)))
  return found
}
/** Those of `known` that go on running, and every browser under `pid`. A busy Windows takes its time to end what a killed browser had started. */
export async function stillRunning(known, pid) {
  for (let i = 0; ; i++) {
    const left = [...processes().filter(p => known.some(k => k.pid === p.pid && k.name === p.name)), ...browserOf(pid)]
    if (!left.length || i === 60) return left
    await new Promise(ok => setTimeout(ok, 500))
  }
}

// Loaded into a command under test (NODE_OPTIONS --import): writes the file PLAY_LEFT when the browser tells that a game asked to be closed.
const TELLS = `import childProcess from 'node:child_process'
import { writeFileSync } from 'node:fs'
const { spawn } = childProcess
const text = ${JSON.stringify('{\\"t\\":\\"exit\\"}')}
childProcess.spawn = function (...args) {
  const child = spawn.apply(this, args)
  const pipe = child.stdio?.[4]
  if (!pipe) return child
  const { emit } = pipe
  let tail = Buffer.alloc(0)
  pipe.emit = function (name, chunk, ...rest) {
    if (name === 'data') {
      if (Buffer.concat([tail, chunk]).includes(text)) writeFileSync(process.env.PLAY_LEFT, '')
      tail = chunk.subarray(-text.length)
    }
    return emit.call(this, name, chunk, ...rest)
  }
  return child
}`
/** The variables for a command whose browser is killed once a game asked to be closed, and when that was: { env, left() }. */
export function tellingLeft() {
  const file = join(mkdtempSync(join(tmpdir(), 'mpstudio-left-')), 'left')
  return { env: { NODE_OPTIONS: `--import data:text/javascript,${encodeURIComponent(TELLS)}`, PLAY_LEFT: file }, left: () => existsSync(file) }
}

/** Kills the browser under `pid` from outside, 3 s after `left()` became true, as a crash would. Returns what ran of it. */
export async function killBrowserOf(pid, left) {
  for (let i = 0; i < 2500 && !left(); i++) await new Promise(ok => setTimeout(ok, 100))
  await new Promise(ok => setTimeout(ok, 3000))
  const seen = browserOf(pid)
  if (!seen.length) throw new Error('no browser is running')
  process.kill(seen[0].pid, 'SIGKILL')
  return seen
}

/** Simulated players on `lights(options)` with --json: { r, row(name), dir, status }. */
export async function played(options, ...args) {
  const dir = lights(options)
  const out = await mpstudio(['playtest', dir, '--play', '--seconds', '8', '--seed', '7', '--json', ...args])
  let r
  try { r = JSON.parse(out.stdout) } catch { throw new Error(out.stdout + out.stderr) }
  return { r, dir, status: out.status, row: (name) => r.play?.runs.find(run => run.player === name) }
}
export const statesOf = (row) => row.states.map(s => s.state)
export const scoreOf = (row) => row.numbers.find(n => n.path === 'score').to
