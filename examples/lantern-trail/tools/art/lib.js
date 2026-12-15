// Drawing helpers for the art generator. These files run in a headless page (a classic script,
// no imports); they share the global `Art`.
window.Art = { sprites: [], backgrounds: [] }
Art.OUT = '#2a1830'

Art.def = function (name, w, h, px, py, draw) { Art.sprites.push({ name, w, h, px, py, draw }) }

// Fill and outline one path. fn(ctx) builds the path.
Art.shape = function (ctx, fill, fn, width = 6, stroke = Art.OUT) {
  ctx.beginPath()
  fn(ctx)
  if (fill) { ctx.fillStyle = fill; ctx.fill() }
  if (width > 0) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke() }
}
Art.ell = (x, y, rx, ry, rot = 0) => (c) => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
Art.poly = (pts) => (c) => { c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath() }
Art.rrect = (x, y, w, h, r) => (c) => { c.roundRect(x, y, w, h, r) }
Art.circle = (x, y, r) => Art.ell(x, y, r, r)

// A glint: soft white ellipse over a shape.
Art.glint = function (ctx, x, y, rx, ry, rot = 0, a = 0.45) {
  ctx.save(); ctx.globalAlpha = a
  Art.shape(ctx, '#ffffff', Art.ell(x, y, rx, ry, rot), 0)
  ctx.restore()
}

Art.mulberry = function (seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

Art.star5 = function (cx, cy, ro, ri, rot = -Math.PI / 2) {
  return (c) => {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? ri : ro
      const a = rot + (i * Math.PI) / 5
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y)
    }
    c.closePath()
  }
}

Art.mix = function (a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16))
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
