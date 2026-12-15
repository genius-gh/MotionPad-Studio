// A scripted player with two feet: one holds a walk tile, the other taps front (jump) or back
// (attack), never both. It reads the rules' state and sends the events a pair of feet would.
// Used by the full-clear tests and by tools/shots.mjs (through the page's probe).
import { GROUND_Y } from '../src/core/params.js'
import { nextGap } from '../src/core/levels.js'

/** What the cross2 preset hands each seat: position name to physical cell. */
export const CELLS = [{ front: 1, left: 7, right: 3, back: 9 }, { front: 2, left: 4, right: 6, back: 8 }]
export const ACTION_KEY = { left: 'left', right: 'right', jump: 'front', attack: 'back' }

export function createBot(g, seat, { plateDuty = false, skill = 1, wait = 0 } = {}) {
  let dir = 0
  let atkUp = -1
  let jumpUp = -1
  let jumpCd = 0
  let atkCd = 0
  const ev = (type, action, t) => { const key = ACTION_KEY[action]; g.feed({ type, player: seat, cell: CELLS[seat][key], t, strength: 1, key, seq: 0 }) }
  const setDir = (d, t) => {
    if (d === dir) return
    if (dir < 0) ev('up', 'left', t)
    if (dir > 0) ev('up', 'right', t)
    dir = d
    if (d < 0) ev('down', 'left', t)
    if (d > 0) ev('down', 'right', t)
  }
  return {
    step() {
      const s = g.s
      const t = s.tick * (1000 / 60)
      if (atkUp >= 0 && s.tick >= atkUp) { ev('up', 'attack', t); atkUp = -1 }
      if (jumpUp >= 0 && s.tick >= jumpUp) { ev('up', 'jump', t); jumpUp = -1 }
      if (jumpCd > 0) jumpCd--
      if (atkCd > 0) atkCd--
      if (s.mode === 'title') { ev('down', 'jump', t); ev('up', 'jump', t); return }
      if (s.mode !== 'stage') return
      const p = s.players[seat]
      if (p.down || s.phase === 'clear') { setDir(0, t); return }
      const def = s.def
      let want = p.x + 400
      let strike = null
      let bd = 700
      for (const e of s.enemies) {
        if (e.dead || e.attackable === false || e.state === 'spawn') continue
        const d = Math.abs(e.x - p.x)
        if (d < bd) { bd = d; strike = e }
      }
      const mate = s.players.find(o => o !== p && (o.id < g.nPlayers || o.helper))
      if (plateDuty && s.plate && !s.plate.latched) want = s.plate.x
      else if (strike) want = strike.x - Math.sign(strike.x - p.x || 1) * 100
      else if (s.arena || s.boss) want = p.x
      else if (s.plate && !s.plate.open && p.x > s.plate.gateX - 120) want = p.x
      else if (mate && mate.x < p.x - 900) want = p.x - 100
      const dx = want - p.x
      const d = Math.abs(dx) < 30 ? 0 : Math.sign(dx)
      setDir(wait > s.tick ? 0 : d, t)

      let jump = false
      if (d !== 0 && p.onGround) { const gap = nextGap(def, p.x, d, 300); if (gap && gap.d < 120) jump = true }
      for (const e of s.enemies) {
        if (e.dead) continue
        if (e.type === 'roller' && e.state === 'roll' && Math.abs(e.x - p.x) < 360 && Math.sign(p.x - e.x) === Math.sign(e.vx)) jump = true
        if (e.type === 'boss' && (e.state === 'swoop' || e.state === 'slam') && Math.abs(e.x - p.x) < 480) jump = true
      }
      for (const o of s.orbs) if (Math.abs(o.x - p.x) < 240 && o.y > GROUND_Y - 200) jump = true
      for (const k of s.shocks) if (Math.abs(k.x - p.x) < 230) jump = true
      if (jump && jumpCd === 0 && p.onGround && atkUp < 0) { ev('down', 'jump', t); jumpUp = s.tick + 6; jumpCd = 40 }

      const boss = s.boss
      const target = strike ?? boss
      if (target && atkCd === 0 && jumpUp < 0 && Math.abs(target.x - p.x) < 150 + (target.hw ?? 40) * 0.6) {
        const sync = mate && mate.atk && mate.atk.t <= 6
        if (sync || !boss || boss.shield === 0 || skill < 1 || (s.tick + seat * 3) % 40 === 0) { ev('down', 'attack', t); atkUp = s.tick + 5; atkCd = 32 }
      }
      // pots on the path
      if (!strike && !target) for (const b of s.pots) if (b.hp > 0 && Math.abs(b.x - p.x) < 140 && atkCd === 0 && jumpUp < 0) { ev('down', 'attack', t); atkUp = s.tick + 5; atkCd = 32 }
    },
  }
}

/** Plays a whole run with bots until results or maxTicks; returns the final snapshot. */
export function playRun(g, { bots, maxTicks = 60 * 60 * 14 } = {}) {
  let n = 0
  while (g.s.mode !== 'results' && n < maxTicks) {
    for (const b of bots) b.step()
    g.tick()
    g.drain()
    n++
  }
  return { ticks: n, snap: g.snapshot() }
}
