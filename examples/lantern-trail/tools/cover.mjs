// Draws the cover with the game's own art code (tools/art/*.js) in headless Chrome: the two heroes
// cheering at a lit lantern stone in Mossy Wood, under the title. It is drawn at 3840 x 2160 and
// saved scaled to 1920 x 1080 as WebP, where game.json's "cover" points.
// Usage: node tools/cover.mjs <Noto Sans TC> [--out public/cover.webp] [--png preview.png] [--quality 0.94]
// The title uses the font the glyph pages are baked from (tools/make-font.mjs), at its bold weight.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ART = join(ROOT, 'tools', 'art')
const argv = process.argv.slice(2)
const flag = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback }
const font = argv[0]
if (!font || font.startsWith('--')) {
  console.error('usage: node tools/cover.mjs <Noto Sans TC> [--out public/cover.webp] [--png preview.png] [--quality 0.94]')
  process.exit(2)
}
const out = resolve(flag('out', join(ROOT, 'public', 'cover.webp')))
const png = flag('png', null)
const quality = Number(flag('quality', 0.94))

function draw({ font, quality, wantPng }) {
  const W = 1920
  const H = 1080
  const K = 2
  const face = new FontFace('Cover', Uint8Array.from(atob(font), (c) => c.charCodeAt(0)).buffer, { weight: '100 900' })
  return face.load().then(() => {
    document.fonts.add(face)
    const big = document.createElement('canvas')
    big.width = W * K
    big.height = H * K
    const ctx = big.getContext('2d')
    ctx.scale(K, K)
    const find = (list, name) => {
      const art = list.find((a) => a.name === name)
      if (!art) throw new Error(`no art named ${name}`)
      return art
    }
    const sprite = (name, x, y, s, flip = false) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(flip ? -s : s, s); find(Art.sprites, name).draw(ctx); ctx.restore()
    }
    // A background strip repeats every 1920 px, so a shifted copy is drawn twice.
    const strip = (name, h, shift, y) => {
      const c = document.createElement('canvas')
      c.width = W * K
      c.height = h * K
      const m = c.getContext('2d')
      m.scale(K, K)
      find(Art.backgrounds, name).draw(m, W, h)
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0)
      for (const x of [shift - W, shift]) ctx.drawImage(c, x * K, y * K)
      ctx.restore()
    }

    // The shift puts the moon at the top right, away from the title.
    strip('bg-wood-far', H, 330, 0)
    strip('bg-wood-mid', 640, 0, 330)
    // Play's featured cards darken the picture from 45% of its height down and print the name at
    // the bottom left: the ground takes the bottom fifth and the faces stand near the middle.
    const ground = 880
    for (let x = -40; x < W + 256; x += 256 * 1.2) sprite('ground_wood', x, ground, 1.2)
    const glow = ctx.createRadialGradient(960, 520, 0, 960, 520, 480)
    glow.addColorStop(0, '#ffe27a')
    glow.addColorStop(1, 'rgba(255, 226, 122, 0)')
    ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = glow; ctx.fillRect(480, 40, 960, 960); ctx.restore()
    sprite('shrine_on', 960, ground + 5, 1.3)
    for (const [x, y, s] of [[160, 330, 0.8], [1790, 520, 0.75], [700, 450, 0.6], [1230, 420, 0.65], [860, 700, 0.55], [1080, 680, 0.55]]) sprite('star', x, y, s)
    // The heroes hop for joy as they do when a stage is cleared, with a shadow on the grass.
    ctx.save()
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
    for (const [x, w] of [[431, 143], [1500, 165]]) { ctx.beginPath(); ctx.ellipse(x, ground + 14, w, 16, 0, 0, 7); ctx.fill() }
    ctx.restore()
    sprite('p0_cheer', 400, 905, 3.1)
    sprite('p1_cheer', 1520, 925, 3.3, true)

    const words = (text, y, size, fill, spacing) => {
      ctx.save()
      ctx.textAlign = 'center'
      ctx.lineJoin = 'round'
      ctx.font = `700 ${size}px Cover`
      ctx.letterSpacing = `${spacing}px`
      ctx.strokeStyle = '#2a1830'
      ctx.lineWidth = size * (spacing ? 0.2 : 0.16)
      // Letter spacing also follows the last letter; half of it moves the line back to the centre.
      ctx.strokeText(text, W / 2 + spacing / 2, y)
      ctx.fillStyle = fill
      ctx.fillText(text, W / 2 + spacing / 2, y)
      ctx.restore()
    }
    words('燈火小徑', 190, 180, '#ffffff', 0)
    words('LANTERN TRAIL', 265, 52, '#ffd34d', 52 * 0.18)

    const small = document.createElement('canvas')
    small.width = W
    small.height = H
    const s2 = small.getContext('2d')
    s2.imageSmoothingQuality = 'high'
    s2.drawImage(big, 0, 0, W, H)
    return { webp: small.toDataURL('image/webp', quality), png: wantPng ? small.toDataURL('image/png') : null }
  })
}

const order = ['lib.js', 'chars.js', 'enemies.js', 'props.js', 'effects.js', 'backgrounds.js']
const files = order.filter((f) => readdirSync(ART).includes(f))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('about:blank')
  for (const f of files) await page.addScriptTag({ content: `(function () {\n${readFileSync(join(ART, f), 'utf8')}\n})()` })
  const result = await page.evaluate(draw, { font: readFileSync(font).toString('base64'), quality, wantPng: Boolean(png) })
  if (errors.length) throw new Error(errors.join('\n'))
  const bytes = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
  const webp = bytes(result.webp)
  writeFileSync(out, webp)
  if (png) writeFileSync(resolve(png), bytes(result.png))
  console.log(`${out} ${Math.round(webp.length / 1024)} KB`)
} finally {
  await browser.close()
}
