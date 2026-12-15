// Pickups, pots, the plate and gate, the shrine, bubbles, orbs and the per-stage decorations.
const { shape, ell, poly, rrect, circle, glint, OUT } = Art

Art.def('star', 80, 80, 40, 40, (c) => { shape(c, '#ffd34d', Art.star5(0, 2, 30, 14), 6); glint(c, -8, -8, 6, 10, -0.6, 0.6) })
Art.def('bigstar', 120, 120, 60, 60, (c) => { shape(c, '#ffb82e', Art.star5(0, 3, 50, 22), 8); shape(c, '#fff0a8', Art.star5(0, 3, 26, 12), 0) })
Art.def('heart', 80, 80, 40, 40, (c) => { shape(c, '#ff5a7a', (p) => { p.moveTo(0, 28); p.bezierCurveTo(-46, -4, -26, -38, 0, -16); p.bezierCurveTo(26, -38, 46, -4, 0, 28); p.closePath() }, 6); glint(c, -14, -10, 6, 10, -0.6, 0.6) })
Art.def('flame', 90, 110, 45, 55, (c) => {
  shape(c, '#ff8a2a', (p) => { p.moveTo(0, 42); p.bezierCurveTo(-42, 30, -34, -14, -6, -46); p.bezierCurveTo(-4, -20, 14, -16, 18, -2); p.bezierCurveTo(32, 8, 34, 30, 0, 42); p.closePath() }, 6)
  shape(c, '#ffd34d', (p) => { p.moveTo(0, 36); p.bezierCurveTo(-22, 30, -18, 4, 0, -14); p.bezierCurveTo(16, 6, 20, 28, 0, 36); p.closePath() }, 0)
})
Art.def('pot_0', 120, 130, 60, 122, (c) => {
  shape(c, '#b8683c', (p) => { p.moveTo(-34, -92); p.bezierCurveTo(-60, -50, -50, -6, -26, -2); p.lineTo(26, -2); p.bezierCurveTo(50, -6, 60, -50, 34, -92); p.closePath() }, 6)
  shape(c, '#d98a55', rrect(-40, -108, 80, 24, 10), 6)
  shape(c, '#ffd34d', (p) => { p.moveTo(-6, -76); p.lineTo(4, -56); p.lineTo(-4, -40); p.lineTo(6, -20) }, 5)
  glint(c, -26, -62, 6, 14, 0.2, 0.35)
})
Art.def('plate_up', 160, 50, 80, 46, (c) => { shape(c, '#8a8f9e', rrect(-64, -22, 128, 22, 10), 6); shape(c, '#b9bfd0', rrect(-48, -30, 96, 12, 6), 5); shape(c, '#ffd34d', circle(0, -24, 8), 3) })
Art.def('plate_down', 160, 50, 80, 46, (c) => { shape(c, '#8a8f9e', rrect(-64, -14, 128, 14, 8), 6); shape(c, '#ffe27a', rrect(-48, -18, 96, 8, 4), 5) })
Art.def('gate', 130, 520, 65, 510, (c) => {
  shape(c, '#6f7390', rrect(-52, -60, 104, 60, 10), 6)
  for (const x of [-34, -10, 14, 38]) { shape(c, '#7fe0ff', rrect(x - 9, -470, 18, 420, 9), 5); glint(c, x - 3, -300, 3, 120, 0, 0.5) }
  shape(c, '#6f7390', rrect(-52, -500, 104, 44, 10), 6)
})
Art.def('gate_open', 130, 110, 65, 100, (c) => { shape(c, '#6f7390', rrect(-52, -60, 104, 60, 10), 6); shape(c, '#3a4058', rrect(-44, -74, 88, 14, 6), 5) })
Art.def('shrine_off', 260, 360, 130, 350, (c) => {
  shape(c, '#7c7f93', rrect(-90, -50, 180, 50, 8), 6); shape(c, '#9c9fb4', rrect(-64, -100, 128, 52, 8), 6)
  shape(c, '#c9c3d6', rrect(-34, -250, 68, 150, 12), 6)
  shape(c, '#40384e', rrect(-46, -320, 92, 74, 14), 6)
})
Art.def('shrine_on', 260, 360, 130, 350, (c) => {
  c.save(); c.globalAlpha = 0.35; shape(c, '#ffe27a', circle(0, -282, 120), 0); c.restore()
  shape(c, '#7c7f93', rrect(-90, -50, 180, 50, 8), 6); shape(c, '#9c9fb4', rrect(-64, -100, 128, 52, 8), 6)
  shape(c, '#c9c3d6', rrect(-34, -250, 68, 150, 12), 6)
  shape(c, '#ffd34d', rrect(-46, -320, 92, 74, 14), 6); shape(c, '#fff6c2', rrect(-26, -306, 52, 46, 10), 0)
})
Art.def('orb', 90, 90, 45, 45, (c) => { c.save(); c.globalAlpha = 0.4; shape(c, '#ff8cff', circle(0, 0, 40), 0); c.restore(); shape(c, '#b64fd8', circle(0, 0, 28), 6); shape(c, '#ffd0ff', circle(-6, -8, 9), 0) })
Art.def('bubble', 240, 240, 120, 120, (c) => { c.save(); c.globalAlpha = 0.28; shape(c, '#bfefff', circle(0, 0, 100), 0); c.restore(); c.lineWidth = 7; c.strokeStyle = '#e8faff'; c.beginPath(); c.arc(0, 0, 100, 0, 6.3); c.stroke(); glint(c, -50, -52, 18, 9, -0.7, 0.8) })
Art.def('warn', 70, 100, 35, 90, (c) => { shape(c, '#ff3d3d', (p) => { p.moveTo(0, -80); p.lineTo(26, -8); p.lineTo(-26, -8); p.closePath() }, 6); shape(c, '#fff', rrect(-5, -60, 10, 30, 4), 0); shape(c, '#fff', circle(0, -20, 5), 0) })
Art.def('dot', 16, 16, 8, 8, (c) => { shape(c, '#fff', circle(0, 0, 7), 0) })
Art.def('ring', 200, 200, 100, 100, (c) => { c.lineWidth = 12; c.strokeStyle = '#fff'; c.beginPath(); c.arc(0, 0, 90, 0, 6.3); c.stroke() })
Art.def('glow', 256, 256, 128, 128, (c) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 126); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-128, -128, 256, 256) })
Art.def('spark4', 64, 64, 32, 32, (c) => { shape(c, '#fff', poly([0, -28, 6, -6, 28, 0, 6, 6, 0, 28, -6, 6, -28, 0, -6, -6]), 0) })
Art.def('slash', 300, 240, 40, 170, (c) => {
  c.save(); c.globalAlpha = 0.95
  shape(c, '#ffffff', (p) => { p.moveTo(20, -150); p.bezierCurveTo(200, -150, 270, -60, 250, 20); p.bezierCurveTo(230, -60, 160, -110, 20, -110); p.closePath() }, 0)
  c.restore()
})
Art.def('shard', 40, 40, 20, 20, (c) => { shape(c, '#d98a55', poly([-14, 8, 0, -14, 14, 6]), 4) })

// Stage decorations: standing props drawn behind the players.
function tree(c, h, col, col2) {
  shape(c, '#6b4a34', rrect(-14, -h * 0.45, 28, h * 0.45, 6), 6)
  for (const [y, r] of [[0.5, 0.34], [0.72, 0.28], [0.9, 0.2]]) shape(c, col, circle(0, -h * y, h * r), 7)
  glint(c, -h * 0.1, -h * 0.82, h * 0.1, h * 0.06, -0.5, 0.25)
  shape(c, col2, circle(h * 0.12, -h * 0.58, h * 0.06), 0)
}
Art.def('deco_wood_tree_a', 360, 440, 180, 430, (c) => tree(c, 380, '#2f8a5a', '#9be88a'))
Art.def('deco_wood_tree_b', 300, 340, 150, 330, (c) => tree(c, 290, '#3a9a6a', '#cdf29a'))
Art.def('deco_wood_bush', 200, 110, 100, 104, (c) => { shape(c, '#2f8a5a', circle(-34, -34, 34), 6); shape(c, '#3aa56a', circle(8, -42, 42), 6); shape(c, '#2f8a5a', circle(48, -30, 30), 6) })
Art.def('deco_wood_mush', 120, 120, 60, 112, (c) => { shape(c, '#f6e9d2', rrect(-12, -50, 24, 50, 8), 5); shape(c, '#ff6a5a', (p) => { p.moveTo(-46, -46); p.quadraticCurveTo(0, -112, 46, -46); p.closePath() }, 6); shape(c, '#fff', circle(-14, -66, 7), 0); shape(c, '#fff', circle(16, -60, 5), 0) })
Art.def('deco_cave_crystal_a', 200, 300, 100, 292, (c) => { shape(c, '#7fb6ff', poly([-50, 0, -30, -160, 0, -240, 24, -150, 50, 0]), 7); shape(c, '#cfe6ff', poly([-26, -8, -16, -140, 0, -200, 4, -10]), 0); shape(c, '#9a7bff', poly([40, 0, 56, -90, 84, 0]), 6) })
Art.def('deco_cave_crystal_b', 180, 200, 90, 192, (c) => { shape(c, '#ff8ad8', poly([-40, 0, -20, -120, 10, -160, 28, -90, 44, 0]), 7); shape(c, '#ffd0f0', poly([-18, -8, -8, -100, 8, -130, 10, -10]), 0) })
Art.def('deco_cave_stalag', 160, 260, 80, 252, (c) => { shape(c, '#5a5f86', poly([-44, 0, -10, -210, 44, 0]), 7); shape(c, '#7a80ac', poly([-26, -6, -6, -160, 10, -8]), 0) })
Art.def('deco_cave_lamp', 120, 260, 60, 252, (c) => { shape(c, '#4a4e70', rrect(-6, -200, 12, 200, 4), 5); c.save(); c.globalAlpha = 0.3; shape(c, '#aef', circle(0, -220, 52), 0); c.restore(); shape(c, '#aef0ff', circle(0, -220, 22), 6) })
Art.def('deco_ridge_pine', 260, 420, 130, 410, (c) => { shape(c, '#6b4a34', rrect(-12, -80, 24, 80, 5), 6); for (const [y, w] of [[-70, 110], [-150, 90], [-230, 70], [-300, 46]]) shape(c, '#2c6b5a', poly([-w, y, 0, y - 110, w, y]), 7) })
Art.def('deco_ridge_rock', 220, 130, 110, 124, (c) => { shape(c, '#8a8aa6', (p) => { p.moveTo(-90, 0); p.lineTo(-70, -60); p.lineTo(-20, -108); p.lineTo(50, -80); p.lineTo(92, 0); p.closePath() }, 7); shape(c, '#aeaec8', poly([-50, -54, -18, -92, 10, -60]), 0) })
Art.def('deco_ridge_banner', 120, 300, 60, 292, (c) => { shape(c, '#6b4a34', rrect(-5, -280, 10, 280, 3), 5); shape(c, '#e8453c', poly([5, -270, 56, -250, 40, -222, 56, -196, 5, -180]), 6); shape(c, '#fff', circle(26, -226, 9), 0) })
Art.def('deco_ridge_post', 120, 260, 60, 252, (c) => { shape(c, '#4a4e70', rrect(-6, -190, 12, 190, 4), 5); c.save(); c.globalAlpha = 0.3; shape(c, '#ffe27a', circle(0, -210, 50), 0); c.restore(); shape(c, '#ffd34d', rrect(-18, -234, 36, 42, 10), 5) })

// Ground and platform tiles per stage.
const GROUND = {
  wood: ['#7fcf5f', '#5a3b2c', '#3f2a22', '#a9e87f'],
  cave: ['#7a6fd0', '#3b3560', '#2a2548', '#a79cf0'],
  ridge: ['#e9a45a', '#6b4a52', '#4a3340', '#ffd08a'],
}
for (const [id, [top, soil, deep, hi]] of Object.entries(GROUND)) {
  Art.def(`ground_${id}`, 256, 260, 0, 0, (c) => {
    c.fillStyle = soil; c.fillRect(0, 26, 256, 234)
    c.fillStyle = deep; c.fillRect(0, 150, 256, 110)
    const r = Art.mulberry(id.length * 77 + 5)
    c.fillStyle = Art.mix(soil, deep, 0.5)
    for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(r() * 256, 60 + r() * 180, 14 + r() * 12, 8 + r() * 6, 0, 0, 7); c.fill() }
    c.fillStyle = top; c.fillRect(0, 0, 256, 34)
    c.fillStyle = hi; c.fillRect(0, 0, 256, 10)
    c.fillStyle = top
    for (let x = 0; x < 256; x += 32) { c.beginPath(); c.ellipse(x + 16, 34, 18, 12, 0, 0, 7); c.fill() }
    c.fillStyle = Art.OUT; c.fillRect(0, 0, 256, 4)
  })
  Art.def(`plat_${id}`, 420, 70, 0, 0, (c) => { shape(c, soil, rrect(8, 14, 404, 46, 16), 6); shape(c, top, rrect(8, 6, 404, 26, 12), 6); c.fillStyle = hi; c.fillRect(30, 12, 340, 6) })
}
