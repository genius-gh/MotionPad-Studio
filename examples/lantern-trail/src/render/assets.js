// Loads the sprite pages, the glyph atlas and the backgrounds through MotionPad.assets and
// wraps them in two small drawing helpers: sprite() and text().
export async function loadImage(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return createImageBitmap(await res.blob())
}

export async function loadVisuals(gl, url, onProgress = () => {}) {
  const json = async (p) => (await fetch(url(p))).json()
  const atlas = await json('assets/atlas.json')
  const font = await json('assets/font.json')
  const names = [...Array.from({ length: atlas.pages }, (_, i) => `assets/atlas${i}.png`), 'assets/font.png']
  for (const t of ['wood', 'cave', 'ridge']) names.push(`assets/bg-${t}-far.png`, `assets/bg-${t}-mid.png`)
  const tex = {}
  let done = 0
  for (const n of names) {
    tex[n] = gl.texture(await loadImage(url(n)))
    onProgress(++done / names.length)
  }
  const pages = Array.from({ length: atlas.pages }, (_, i) => tex[`assets/atlas${i}.png`])
  const fontTex = tex['assets/font.png']

  /** Draws a named sprite with its pivot at (x, y). */
  function sprite(name, x, y, o = {}) {
    const f = atlas.frames[name]
    if (!f) return
    const sx = o.sx ?? 1
    const sy = o.sy ?? 1
    gl.draw(pages[f[0]], f[1], f[2], f[3], f[4], x, y, f[3] * sx * (o.flip ? -1 : 1), f[4] * sy, f[5] * sx, f[6] * sy, o.rot ?? 0, 1, o.a ?? 1, o.r ?? 1, o.g ?? 1, o.b ?? 1)
  }

  /** Width of a string at `size` pixels of text height. */
  function measure(str, size) {
    const k = size / font.size
    let w = 0
    for (const ch of str) w += (font.glyphs[ch]?.[4] ?? font.size * 0.5) * k
    return w
  }

  /** align: 'l' | 'c' | 'r'. y is the middle of the text line. */
  function text(str, x, y, size, o = {}) {
    const k = size / font.size
    const w = measure(str, size)
    let cx = o.align === 'c' ? x - w / 2 : o.align === 'r' ? x - w : x
    const base = y + size * 0.36
    for (const ch of str) {
      const g = font.glyphs[ch]
      if (!g) { cx += font.size * 0.5 * k; continue }
      if (ch !== ' ') gl.draw(fontTex, g[0], g[1], g[2], g[3], cx - (font.outline + 4) * k, base - font.baseline * k, g[2] * k, g[3] * k, 0, 0, 0, 1, o.a ?? 1, o.r ?? 1, o.g ?? 1, o.b ?? 1)
      cx += g[4] * k
    }
    return w
  }

  const bg = (id, layer) => tex[`assets/bg-${id}-${layer}.png`]
  return { sprite, text, measure, bg, atlas, tex }
}
