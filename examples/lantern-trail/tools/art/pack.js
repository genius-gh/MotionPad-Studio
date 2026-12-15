// Packs every sprite into 2048 x 2048 pages and renders the background strips.
Art.build = function () {
  const PAGE = 2048
  const PAD = 2
  const list = Art.sprites.map(s => ({ ...s, pw: s.w + PAD * 2, ph: s.h + PAD * 2 }))
  list.sort((a, b) => b.ph - a.ph || a.name.localeCompare(b.name))
  const pages = []
  let page = null
  const newPage = () => { page = { items: [], x: 0, y: 0, rowH: 0 }; pages.push(page) }
  newPage()
  for (const s of list) {
    if (page.x + s.pw > PAGE) { page.x = 0; page.y += page.rowH; page.rowH = 0 }
    if (page.y + s.ph > PAGE) newPage()
    s.page = pages.length - 1
    s.ax = page.x + PAD
    s.ay = page.y + PAD
    page.x += s.pw
    page.rowH = Math.max(page.rowH, s.ph)
    page.items.push(s)
  }
  const out = { pages: [], frames: {}, backgrounds: [] }
  for (const [i, pg] of pages.entries()) {
    const c = document.createElement('canvas')
    c.width = PAGE; c.height = PAGE
    const ctx = c.getContext('2d')
    for (const s of pg.items) {
      ctx.save()
      ctx.beginPath(); ctx.rect(s.ax, s.ay, s.w, s.h); ctx.clip()
      ctx.translate(s.ax + s.px, s.ay + s.py)
      s.draw(ctx)
      ctx.restore()
      out.frames[s.name] = [s.page, s.ax, s.ay, s.w, s.h, s.px, s.py]
    }
    out.pages.push(c.toDataURL('image/png'))
  }
  for (const b of Art.backgrounds) {
    const c = document.createElement('canvas')
    c.width = b.w; c.height = b.h
    b.draw(c.getContext('2d'), b.w, b.h)
    out.backgrounds.push({ name: b.name, url: c.toDataURL('image/png') })
  }
  return out
}
