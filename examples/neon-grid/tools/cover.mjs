// Makes the cover, public/cover.webp: the scene in tools/cover-scene.js, drawn by the game's own
// stage at 3840x2160, with the title laid over it in the game's logo style, scaled down to a
// 1920x1080 WebP of about 150 KB.
// Usage: node tools/cover.mjs [--out <file>] [--review <dir>]
// --review also writes, for checking by eye: the full-size PNG, a 112 px wide thumbnail (the
// smallest place the cover is shown) and the cover with a player badge in the top-left corner and
// the lower half darkened, as the app's featured cards show it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild-wasm'
import { chromium } from 'playwright-core'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const out = resolve(option('--out') ?? join(ROOT, 'public', 'cover.webp'))
const review = option('--review') ? resolve(option('--review')) : null
const TARGET_BYTES = 160 * 1024

const bundled = await esbuild.build({
  entryPoints: [join(ROOT, 'tools', 'cover-scene.js')],
  absWorkingDir: ROOT,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  write: false,
  logLevel: 'silent',
})
await esbuild.stop()

const PAGE = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"></head><body>
<canvas id="view"></canvas>
<div id="hud">
  <div class="cover-title"><div class="logo">霓虹九宮格</div><div class="logo-sub">NEON&nbsp;GRID</div></div>
  <div id="judge" class="judge show perfect" hidden><div class="pop"><div class="word">PERFECT</div></div></div>
</div>
</body></html>`
// The game's own styles, still: no float, no pop-in, and the title larger than on the title screen.
const COVER_STYLE = `
*, *::before, *::after { animation: none !important; transition: none !important; }
.cover-title { position: absolute; left: 0; right: 0; top: 34px; text-align: center; }
.cover-title .logo { margin-top: 0; font-size: 250px; }
.cover-title .logo-sub { margin-top: -6px; font-size: 86px; }
#judge .pop { transform: translate(-50%, -150%) scale(1.3); }
`

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  await page.setContent(PAGE)
  await page.addStyleTag({ content: readFileSync(join(ROOT, 'public', 'style.css'), 'utf8') + COVER_STYLE })
  await page.addScriptTag({ content: bundled.outputFiles[0].text })
  await page.waitForFunction(() => window.__coverDone === true, null, { timeout: 20000 })
  await page.evaluate(() => document.fonts.ready)
  if (problems.length) throw new Error(problems.join('\n'))
  const png = await page.screenshot()

  // Scale down in the browser and pick the best WebP quality that stays near the target size.
  const shrink = await browser.newPage()
  const made = await shrink.evaluate(async ({ b64, target, wantReview }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const draw = (w, h) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const g = c.getContext('2d')
      g.imageSmoothingQuality = 'high'
      g.drawImage(img, 0, 0, w, h)
      return c
    }
    const cover = draw(1920, 1080)
    let webp = ''
    for (const q of [0.92, 0.88, 0.84, 0.8, 0.76, 0.72]) {
      webp = cover.toDataURL('image/webp', q).split(',')[1]
      if (webp.length * 0.75 <= target) break
    }
    const result = { webp }
    if (wantReview) {
      result.cover = cover.toDataURL('image/png').split(',')[1]
      result.thumb = draw(112, 63).toDataURL('image/png').split(',')[1]
      const card = draw(1920, 1080)
      const g = card.getContext('2d')
      const fade = g.createLinearGradient(0, 1080 * 0.45, 0, 1080)
      fade.addColorStop(0, 'rgba(0, 0, 0, 0)')
      fade.addColorStop(1, 'rgba(0, 0, 0, 0.85)')
      g.fillStyle = fade
      g.fillRect(0, 1080 * 0.45, 1920, 1080 * 0.55)
      g.fillStyle = 'rgba(0, 0, 0, 0.6)'
      g.beginPath()
      g.roundRect(36, 36, 190, 92, 46)
      g.fill()
      g.fillStyle = '#ffffff'
      g.font = '700 56px system-ui, sans-serif'
      g.textBaseline = 'middle'
      g.fillText('1', 110, 84)
      g.font = '800 96px "PingFang TC", sans-serif'
      g.textBaseline = 'alphabetic'
      g.fillText('霓虹九宮格', 72, 1080 - 72)
      result.card = card.toDataURL('image/png').split(',')[1]
    }
    return result
  }, { b64: png.toString('base64'), target: TARGET_BYTES, wantReview: review !== null })

  const webp = Buffer.from(made.webp, 'base64')
  writeFileSync(out, webp)
  if (review) {
    mkdirSync(review, { recursive: true })
    writeFileSync(join(review, 'cover-3840.png'), png)
    writeFileSync(join(review, 'cover-1920.png'), Buffer.from(made.cover, 'base64'))
    writeFileSync(join(review, 'cover-112.png'), Buffer.from(made.thumb, 'base64'))
    writeFileSync(join(review, 'cover-card.png'), Buffer.from(made.card, 'base64'))
  }
  console.log(JSON.stringify({ out, bytes: webp.length, review }))
} finally {
  await browser.close()
}
