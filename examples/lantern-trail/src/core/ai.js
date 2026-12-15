// The helper that plays the second character when only one person steps on the mat. It uses the
// same input functions as a person: hold a direction, press jump, press attack. It is a little
// slower than a person on purpose, so the human stays the hero.
import { GROUND_Y } from './params.js'
import { nextGap } from './levels.js'

const REACH = 150

export function helperThink(g, h, human) {
  const s = g.s
  if (h.down || s.phase === 'clear') { g.setDir(h, 0); return }
  h.aiAtk = Math.max(0, (h.aiAtk ?? 0) - 1)
  h.aiJump = Math.max(0, (h.aiJump ?? 0) - 1)
  const def = s.def

  let want = null
  let strike = null
  if (human.down) want = human.x
  else if (s.plate && !s.plate.latched && human.x > s.plate.x - 1100 && human.x < s.plate.gateX + 140) want = s.plate.x
  else {
    let bd = 760
    for (const e of s.enemies) {
      if (e.dead || e.attackable === false || e.state === 'spawn') continue
      const d = Math.abs(e.x - h.x)
      if (d < bd && Math.abs(e.x - human.x) < 1100 && (e.type !== 'bat' || Math.abs(e.x - h.x) < 520)) { bd = d; strike = e }
    }
    if (strike) want = strike.x - Math.sign(strike.x - h.x || 1) * 95
    else want = human.x - (Math.abs(human.vx) > 30 ? Math.sign(human.vx) : human.face) * 170
  }

  const dx = want - h.x
  const tol = strike || (s.plate && want === s.plate.x) ? 24 : 120
  const dir = Math.abs(dx) <= tol ? 0 : Math.sign(dx)
  g.setDir(h, dir)
  if (dir !== 0) h.face = dir

  // Jumps: gaps ahead, rolling enemies, shots and shock waves in the way.
  let jump = false
  if (dir !== 0 && h.onGround) {
    const gap = nextGap(def, h.x, dir, 260)
    if (gap && gap.d < 120) jump = true
  }
  const danger = (x, range) => Math.abs(x - h.x) < range
  for (const e of s.enemies) {
    if (e.dead) continue
    if ((e.type === 'roller' && e.state === 'roll' && danger(e.x, 340) && Math.sign(h.x - e.x) === Math.sign(e.vx)) ||
        (e.type === 'boss' && (e.state === 'swoop' || e.state === 'slam') && danger(e.x, 420))) jump = true
  }
  for (const o of s.orbs) if (danger(o.x, 230) && o.y > GROUND_Y - 200) jump = true
  for (const k of s.shocks) if (danger(k.x, 220)) jump = true
  if (human.atk && !human.onGround && h.onGround && Math.abs(human.x - h.x) < 120 && s.stageTick % 7 === 0 && !strike) jump = false
  if (jump && h.aiJump === 0 && (h.onGround || h.coyote > 0)) { g.pressJump(h); h.aiJump = 40 }

  // Strikes.
  const boss = s.boss
  const target = strike ?? (boss && !boss.dead ? boss : null)
  if (target && h.cd <= 0 && !h.atk && h.atkBuf === 0) {
    const near = Math.abs(target.x - h.x) < REACH + (target.hw ?? 40) * 0.6 && Math.abs(target.y - h.y) < 300
    const sync = human.atk && human.atk.t <= 3
    if (near && (sync || (h.aiAtk === 0 && !(boss && boss.shield > 0)))) { g.pressAttack(h); h.aiAtk = 30 }
  }
}
