// Enemies and the boss. Feet (or the body centre for flyers) sit at the origin.
const { shape, ell, poly, rrect, circle, glint, OUT } = Art

function face(ctx, x, y, gap, r, mode) {
  for (const d of [-gap, gap]) {
    if (mode === 'hurt') {
      ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(x + d - 7, y - 7); ctx.lineTo(x + d + 7, y + 7); ctx.moveTo(x + d + 7, y - 7); ctx.lineTo(x + d - 7, y + 7); ctx.stroke()
      continue
    }
    shape(ctx, '#fff', ell(x + d, y, r, r * 1.1), 4)
    shape(ctx, OUT, circle(x + d + 2, y + 1 + (mode === 'angry' ? 2 : 0), r * 0.5), 0)
  }
  if (mode === 'angry') {
    ctx.lineWidth = 6; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x - gap - r, y - r - 5); ctx.lineTo(x - gap + r, y - r + 3); ctx.moveTo(x + gap + r, y - r - 5); ctx.lineTo(x + gap - r, y - r + 3); ctx.stroke()
  }
}

function mossling(ctx, sx, sy, mode, lean = 0) {
  ctx.save(); ctx.rotate(lean); ctx.scale(sx, sy)
  shape(ctx, '#4f9a44', ell(0, -40, 52, 40), 6)
  shape(ctx, '#7fcf5f', ell(-8, -52, 34, 22), 0)
  for (const x of [-26, 0, 26]) shape(ctx, '#2f6e34', ell(x, -4, 14, 9), 5)
  shape(ctx, '#2f6e34', (c) => { c.moveTo(0, -78); c.quadraticCurveTo(-24, -118, -34, -96); c.quadraticCurveTo(-14, -90, 0, -78); c.moveTo(0, -78); c.quadraticCurveTo(24, -122, 38, -100); c.quadraticCurveTo(14, -90, 0, -78) }, 5)
  face(ctx, 4, -48, 18, 9, mode)
  shape(ctx, OUT, ell(4, -26, 10, mode === 'angry' ? 6 : 4), 0)
  ctx.restore()
}
Art.def('mossling_walk_0', 220, 180, 110, 160, (c) => mossling(c, 1, 1, 'open'))
Art.def('mossling_walk_1', 220, 180, 110, 160, (c) => mossling(c, 0.96, 1.05, 'open', 0.04))
Art.def('mossling_crouch', 220, 180, 110, 160, (c) => mossling(c, 1.25, 0.68, 'angry'))
Art.def('mossling_hop', 220, 220, 110, 200, (c) => mossling(c, 0.85, 1.25, 'angry'))
Art.def('mossling_dead', 220, 180, 110, 160, (c) => mossling(c, 1.1, 0.8, 'hurt'))

function bat(ctx, wing, mode) {
  const W = '#5b3b8f'
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s, 1)
    shape(ctx, W, (c) => { c.moveTo(18, -6); c.quadraticCurveTo(70, -50 + wing * 1.6, 100, -20 + wing); c.quadraticCurveTo(88, 0 + wing * 0.4, 80, 4 + wing * 0.3); c.quadraticCurveTo(66, -4, 56, 12 + wing * 0.2); c.quadraticCurveTo(40, 8, 18, 22); c.closePath() }, 6)
    shape(ctx, '#7d57b8', (c) => { c.moveTo(24, -4); c.quadraticCurveTo(60, -30 + wing, 84, -16 + wing * 0.8); c.quadraticCurveTo(60, -8, 24, 8); c.closePath() }, 0)
    ctx.restore()
  }
  shape(ctx, '#3d2766', poly([-26, -26, -34, -62, -6, -38]), 6)
  shape(ctx, '#3d2766', poly([26, -26, 34, -62, 6, -38]), 6)
  shape(ctx, '#6b46aa', ell(0, 0, 34, 32), 6)
  shape(ctx, '#caa8f5', ell(0, 8, 20, 18), 0)
  for (const d of [-14, 14]) {
    shape(ctx, mode === 'warn' ? '#ff4a4a' : '#fff', ell(d, -6, 9, 10), 4)
    shape(ctx, OUT, circle(d + 1, -4, 4.5), 0)
  }
  shape(ctx, '#fff', poly([-8, 14, -3, 24, 2, 14]), 3)
  shape(ctx, '#fff', poly([2, 14, 7, 24, 12, 14]), 3)
}
Art.def('bat_fly_0', 240, 160, 120, 90, (c) => bat(c, -26, 'open'))
Art.def('bat_fly_1', 240, 160, 120, 90, (c) => bat(c, 24, 'open'))
Art.def('bat_warn', 240, 160, 120, 90, (c) => bat(c, -34, 'warn'))
Art.def('bat_dive', 240, 180, 120, 100, (c) => { c.scale(0.8, 1.2); bat(c, 40, 'warn') })

function roller(ctx, mode) {
  const out = mode === 'warn'
  shape(ctx, '#7a6a5c', ell(0, -52, 66, 54), 6)
  shape(ctx, '#a39382', ell(-6, -64, 46, 30), 0)
  for (const a of [-1.2, -0.6, 0, 0.6, 1.2]) {
    const x = Math.sin(a) * 52
    const y = -52 - Math.cos(a) * 46
    const k = out ? 34 : 18
    shape(ctx, '#d8cdb8', poly([x - 11, y + 4, x + Math.sin(a) * k, y - Math.cos(a) * k, x + 11, y + 4]), 5)
  }
  for (const x of [-30, 30]) shape(ctx, '#4a3e36', ell(x, -4, 16, 9), 5)
  if (mode !== 'ball') {
    shape(ctx, '#e0b98f', ell(44, -34, 24, 20), 5)
    shape(ctx, '#fff', circle(52, -40, 7), 3); shape(ctx, OUT, circle(54, -39, 3.5), 0)
    if (mode === 'dizzy') { ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.arc(52, -40, 5, 0, 5); ctx.stroke() }
  }
}
Art.def('roller_walk_0', 240, 190, 120, 170, (c) => roller(c, 'walk'))
Art.def('roller_walk_1', 240, 190, 120, 170, (c) => { c.rotate(0.03); roller(c, 'walk') })
Art.def('roller_warn', 240, 210, 120, 185, (c) => roller(c, 'warn'))
Art.def('roller_ball', 220, 220, 110, 110, (c) => { c.translate(0, 55); c.scale(1.05, 1.05); roller(c, 'ball') })
Art.def('roller_dizzy', 240, 190, 120, 170, (c) => roller(c, 'dizzy'))

function spitter(ctx, open, glow) {
  shape(ctx, '#2f6e34', (c) => { c.moveTo(-12, 0); c.quadraticCurveTo(-26, -70, -6, -120); c.lineTo(14, -118); c.quadraticCurveTo(16, -60, 14, 0); c.closePath() }, 6)
  shape(ctx, '#3d8a3f', ell(-34, -36, 30, 14, -0.5), 5)
  shape(ctx, '#3d8a3f', ell(36, -48, 28, 13, 0.5), 5)
  ctx.save(); ctx.translate(10, -130); ctx.rotate(0.15)
  for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate((i / 6) * Math.PI * 2); shape(ctx, '#8b3fa8', ell(0, -52, 24, 34), 5); ctx.restore() }
  shape(ctx, '#5a1f78', circle(0, 0, 46), 6)
  shape(ctx, glow ? '#ffb0ff' : '#2a1030', ell(0, 6, 30, 22 + open * 8), 4)
  if (glow) { ctx.save(); ctx.globalAlpha = 0.6; shape(ctx, '#ffe6ff', circle(0, 6, 14), 0); ctx.restore() }
  for (const x of [-18, -6, 6, 18]) shape(ctx, '#fff', poly([x - 5, -8, x, 2 + open * 4, x + 5, -2]), 3)
  for (const d of [-16, 16]) { shape(ctx, '#fff', circle(d, -22, 9), 4); shape(ctx, OUT, circle(d + 1, -21, 4), 0) }
  ctx.restore()
}
Art.def('spitter_idle_0', 260, 320, 130, 300, (c) => spitter(c, 0, false))
Art.def('spitter_idle_1', 260, 320, 130, 300, (c) => { c.rotate(0.03); spitter(c, 1, false) })
Art.def('spitter_charge', 260, 320, 130, 300, (c) => spitter(c, 2, true))

function moth(ctx, wing, mode) {
  const W1 = '#6d3f9e'
  const eye = mode === 'roar' ? '#ff6a6a' : '#ffe27a'
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s, 1)
    shape(ctx, W1, (c) => { c.moveTo(30, -90); c.bezierCurveTo(130, -200 + wing, 250, -210 + wing, 262, -110 + wing * 0.4); c.bezierCurveTo(262, -40, 190, 10, 90, -10); c.bezierCurveTo(70, -30, 50, -50, 30, -60); c.closePath() }, 8)
    shape(ctx, '#8d62c4', (c) => { c.moveTo(44, -92); c.bezierCurveTo(130, -170 + wing, 210, -176 + wing, 226, -112 + wing * 0.4); c.bezierCurveTo(200, -60, 130, -30, 70, -50); c.closePath() }, 0)
    shape(ctx, '#2a1840', circle(172, -96 + wing * 0.5, 36), 5)
    shape(ctx, eye, circle(172, -96 + wing * 0.5, 24), 0)
    shape(ctx, OUT, ell(172, -96 + wing * 0.5, 7, 18), 0)
    ctx.restore()
  }
  shape(ctx, '#4a2c78', ell(0, -56, 62, 74), 8)
  shape(ctx, '#d8c4f0', ell(0, -44, 38, 50), 0)
  for (const y of [-70, -48, -26]) { ctx.lineWidth = 5; ctx.strokeStyle = '#7d5aa8'; ctx.beginPath(); ctx.moveTo(-30, y); ctx.quadraticCurveTo(0, y + 12, 30, y); ctx.stroke() }
  shape(ctx, '#4a2c78', circle(0, -140, 44), 8)
  for (const s of [-1, 1]) {
    ctx.lineWidth = 7; ctx.strokeStyle = OUT; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(s * 18, -176); ctx.quadraticCurveTo(s * 50, -230, s * 84, -214); ctx.stroke()
    shape(ctx, '#ffd34d', circle(s * 84, -214, 9), 4)
    shape(ctx, eye, circle(s * 18, -144, 14), 5); shape(ctx, OUT, circle(s * 18 + 2, -142, 6), 0)
  }
  shape(ctx, '#ffd34d', poly([-30, -176, -22, -208, -10, -184, 0, -214, 10, -184, 22, -208, 30, -176]), 6)
  shape(ctx, mode === 'roar' ? '#6a1020' : OUT, ell(0, -116, 12, mode === 'roar' ? 14 : 5), 3)
  if (mode === 'dizzy') for (let i = 0; i < 3; i++) shape(ctx, '#ffd34d', Art.star5(-50 + i * 50, -250 - (i % 2) * 14, 14, 6), 4)
}
for (const [n, wing, mode] of [['hover_0', -30, 'open'], ['hover_1', 40, 'open'], ['swoop', 70, 'open'], ['dizzy', 60, 'dizzy'], ['slam', -70, 'open'], ['roar', -10, 'roar']]) {
  Art.def(`boss_${n}`, 600, 360, 300, 320, (c) => moth(c, wing, mode))
}
