// The two heroes. Both are drawn facing right with their feet at the origin.
// Ember: a slim red fox with a flame-tipped tail and a lantern on a stick, circle badge.
// Mellow: a round yellow chick-owl with a mallet, square badge.
const { shape, ell, poly, rrect, circle, glint, OUT } = Art

const FOX = { body: '#e8453c', dark: '#a8262e', belly: '#ffe9cc', ear: '#ffb8a8', flame: '#ffd34d', flame2: '#ff8a2a' }
const CHICK = { body: '#ffc933', dark: '#d69a00', belly: '#fff2bf', beak: '#ff8f2b', cheek: '#ff9aa2' }

function eyes(ctx, x, y, gap, r, mode) {
  for (const d of [-gap, gap]) {
    if (mode === 'hurt') {
      ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(x + d - 7, y - 7); ctx.lineTo(x + d + 7, y + 7); ctx.moveTo(x + d + 7, y - 7); ctx.lineTo(x + d - 7, y + 7); ctx.stroke()
    } else if (mode === 'happy') {
      ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(x + d, y + 3, 8, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke()
    } else {
      shape(ctx, OUT, ell(x + d, y, r * 0.8, r), 0)
      shape(ctx, '#fff', circle(x + d + 2, y - r * 0.35, r * 0.32), 0)
    }
  }
}

function weaponLantern(ctx, hx, hy, ang, swing) {
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang)
  ctx.lineWidth = 7; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -62); ctx.stroke()
  ctx.lineWidth = 3.5; ctx.strokeStyle = '#a9743c'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -62); ctx.stroke()
  if (swing > 0) { ctx.save(); ctx.globalAlpha = 0.35 * swing; Art.shape(ctx, '#fff3a0', circle(0, -88, 40), 0); ctx.restore() }
  shape(ctx, '#ffd34d', rrect(-17, -108, 34, 40, 10), 5)
  shape(ctx, '#fff6c2', rrect(-8, -100, 16, 24, 6), 0)
  shape(ctx, '#7a4a28', rrect(-14, -114, 28, 9, 4), 4)
  ctx.restore()
}

Art.fox = function (ctx, p) {
  const C = FOX
  ctx.save()
  ctx.translate(0, -p.bob)
  ctx.rotate(p.lean)
  ctx.scale(p.sx, p.sy)
  // tail
  ctx.save(); ctx.translate(-20, -52); ctx.rotate(-0.55 + p.tail)
  shape(ctx, C.body, (c) => { c.moveTo(0, 8); c.bezierCurveTo(-30, 14, -78, -4, -84, -46); c.bezierCurveTo(-60, -32, -34, -30, 0, -14); c.closePath() }, 6)
  shape(ctx, C.flame2, (c) => { c.moveTo(-70, -22); c.bezierCurveTo(-96, -40, -88, -64, -84, -74); c.bezierCurveTo(-72, -58, -62, -48, -58, -30); c.closePath() }, 5)
  shape(ctx, C.flame, (c) => { c.moveTo(-74, -34); c.bezierCurveTo(-86, -48, -84, -58, -82, -62); c.bezierCurveTo(-76, -54, -70, -48, -68, -38); c.closePath() }, 0)
  ctx.restore()
  // back leg
  shape(ctx, C.dark, ell(-12 + p.legB[0], -12 + p.legB[1], 13, 14), 6)
  // body
  shape(ctx, C.body, ell(0, -62, 31, 38), 6)
  shape(ctx, C.belly, ell(3, -54, 19, 27), 0)
  glint(ctx, -14, -78, 7, 14, -0.3, 0.3)
  // badge: a circle
  shape(ctx, OUT, circle(3, -56, 15), 0)
  shape(ctx, '#ffffff', circle(3, -56, 9), 0)
  // front leg
  shape(ctx, C.dark, ell(14 + p.legA[0], -12 + p.legA[1], 13, 14), 6)
  // head
  shape(ctx, C.body, poly([-34, -128, -42, -184, -8, -140]), 6)
  shape(ctx, C.ear, poly([-30, -134, -35, -170, -14, -141]), 0)
  shape(ctx, C.body, poly([34, -128, 44, -184, 8, -140]), 6)
  shape(ctx, C.ear, poly([30, -134, 36, -170, 14, -141]), 0)
  shape(ctx, C.body, ell(0, -110, 40, 31), 6)
  shape(ctx, C.belly, ell(16, -100, 22, 15), 0)
  shape(ctx, OUT, ell(33, -106, 6, 5), 0)
  eyes(ctx, 4, -116, 17, 8, p.eyes)
  if (p.mouth) { shape(ctx, '#7a1f2a', ell(18, -92, 8, p.mouth), 3) }
  // weapon arm
  const hx = 18 + p.arm[0]
  const hy = -72 + p.arm[1]
  shape(ctx, C.dark, ell(hx, hy, 11, 11), 5)
  weaponLantern(ctx, hx, hy, p.weapon, p.swing)
  ctx.restore()
}

Art.chick = function (ctx, p) {
  const C = CHICK
  ctx.save()
  ctx.translate(0, -p.bob)
  ctx.rotate(p.lean)
  ctx.scale(p.sx, p.sy)
  // feet
  for (const [i, leg] of [[-1, p.legB], [1, p.legA]]) {
    shape(ctx, C.beak, (c) => { const x = i * 20 + leg[0]; const y = -6 + leg[1]; c.moveTo(x - 16, y); c.lineTo(x - 6, y - 16); c.lineTo(x + 6, y - 16); c.lineTo(x + 20, y); c.closePath() }, 5)
  }
  // back wing
  shape(ctx, C.dark, ell(-44, -62 + p.wing, 17, 28, 0.35), 6)
  // body
  shape(ctx, C.body, ell(0, -64, 50, 54), 6)
  shape(ctx, C.belly, ell(2, -46, 31, 32), 0)
  glint(ctx, -26, -92, 10, 18, -0.5, 0.35)
  // head tuft
  shape(ctx, C.body, (c) => { c.moveTo(-14, -112); c.quadraticCurveTo(-30, -146, -4, -150); c.quadraticCurveTo(-4, -130, 4, -114); c.closePath() }, 5)
  shape(ctx, C.body, (c) => { c.moveTo(2, -114); c.quadraticCurveTo(10, -150, 30, -142); c.quadraticCurveTo(22, -126, 12, -110); c.closePath() }, 5)
  // badge: a rounded square
  shape(ctx, OUT, rrect(-13, -60, 31, 31, 7), 0)
  shape(ctx, '#ffffff', rrect(-6, -53, 17, 17, 3), 0)
  // face
  eyes(ctx, 6, -80, 20, 10, p.eyes)
  shape(ctx, C.beak, poly([16, -66, 38, -60, 16, -52]), 5)
  shape(ctx, C.cheek, circle(-22, -62, 8), 0)
  // front wing + mallet
  const hx = 40 + p.arm[0]
  const hy = -58 + p.arm[1]
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(p.weapon)
  ctx.lineWidth = 9; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -58); ctx.stroke()
  ctx.lineWidth = 4.5; ctx.strokeStyle = '#c28a4a'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -58); ctx.stroke()
  if (p.swing > 0) { ctx.save(); ctx.globalAlpha = 0.3 * p.swing; shape(ctx, '#fff3a0', circle(0, -78, 38), 0); ctx.restore() }
  shape(ctx, '#e0a85f', rrect(-24, -92, 48, 34, 8), 5)
  shape(ctx, '#f5cf8e', rrect(-17, -86, 34, 10, 4), 0)
  ctx.restore()
  shape(ctx, C.dark, ell(hx - 2, hy + 2, 15, 13, 0.2), 6)
  ctx.restore()
}

const NEUTRAL = { bob: 0, lean: 0, sx: 1, sy: 1, legA: [0, 0], legB: [0, 0], tail: 0, arm: [0, 0], weapon: 0.5, swing: 0, eyes: 'open', mouth: 0, wing: 0 }

const POSES = {
  idle_0: {},
  idle_1: { bob: 3, sy: 1.03, sx: 0.98, tail: 0.12, wing: 4 },
  walk_0: { bob: 0, lean: 0.07, legA: [14, -2], legB: [-14, 0], tail: 0.1, wing: 3 },
  walk_1: { bob: 6, lean: 0.07, legA: [2, -12], legB: [-2, 0], tail: -0.05 },
  walk_2: { bob: 0, lean: 0.07, legA: [-14, 0], legB: [14, -2], tail: 0.1, wing: 3 },
  walk_3: { bob: 6, lean: 0.07, legA: [-2, 0], legB: [2, -12], tail: -0.05 },
  jump: { bob: 12, sy: 1.12, sx: 0.92, lean: 0.08, legA: [10, -14], legB: [-10, -10], tail: 0.4, weapon: 0.2, eyes: 'open', mouth: 5, wing: -12, arm: [4, -10] },
  fall: { bob: 8, sy: 0.96, sx: 1.04, lean: -0.05, legA: [14, -6], legB: [-14, -2], tail: -0.3, weapon: 0.9, wing: 10, mouth: 4 },
  attack_0: { bob: 0, lean: -0.18, sx: 0.96, legA: [10, 0], legB: [-14, 0], weapon: -1.4, arm: [-10, -4], tail: 0.4 },
  attack_1: { bob: 4, lean: 0.28, sx: 1.04, legA: [24, 0], legB: [-18, 0], weapon: 1.9, arm: [26, 4], swing: 1, tail: -0.4, mouth: 6 },
  attack_2: { bob: 0, lean: 0.12, legA: [16, 0], legB: [-12, 0], weapon: 2.5, arm: [18, 10], swing: 0.4 },
  hurt: { bob: 6, lean: -0.32, sx: 1.05, sy: 0.94, legA: [14, -4], legB: [-14, -4], weapon: -0.8, eyes: 'hurt', mouth: 6, tail: 0.5, wing: 14 },
  cheer: { bob: 10, sy: 1.08, sx: 0.95, legA: [8, -6], legB: [-8, -6], weapon: -0.2, arm: [8, -22], eyes: 'happy', mouth: 6, tail: 0.5, wing: -16 },
}

for (const [who, fn] of [['p0', Art.fox], ['p1', Art.chick]]) {
  for (const [key, delta] of Object.entries(POSES)) {
    Art.def(`${who}_${key}`, 300, 300, 130, 246, (ctx) => fn(ctx, { ...NEUTRAL, ...delta }))
  }
}
