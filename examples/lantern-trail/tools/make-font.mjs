// Bakes the characters used by src/strings.js into a glyph atlas (public/assets/font.png and
// font.json) with white fill and a dark outline, using an SIL OFL font file you pass in.
// Usage: node tools/make-font.mjs <path to a Noto Sans CJK TC Bold font file>
// The font file is not kept in this repository; its licence is in licenses/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { allCharacters } from '../src/strings.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const fontPath = process.argv[2]
if (!fontPath) { console.error('usage: node tools/make-font.mjs <font file>'); process.exit(2) }
const SIZE = 72
const OUTLINE = 9
const chars = allCharacters()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  await page.goto('about:blank')
  const b64 = readFileSync(fontPath).toString('base64')
  const out = await page.evaluate(async ({ b64, chars, SIZE, OUTLINE }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const face = new FontFace('Lantern', bytes.buffer)
    await face.load(); document.fonts.add(face)
    const cell = SIZE + OUTLINE * 2 + 14
    const cols = Math.floor(2048 / cell)
    const rows = Math.ceil(chars.length / cols)
    const c = document.createElement('canvas')
    c.width = 2048; c.height = rows * cell
    const ctx = c.getContext('2d')
    ctx.font = `${SIZE}px Lantern`
    ctx.textBaseline = 'alphabetic'
    ctx.lineJoin = 'round'
    const glyphs = {}
    chars.forEach((ch, i) => {
      const x = (i % cols) * cell + OUTLINE + 4
      const y = Math.floor(i / cols) * cell + OUTLINE + SIZE
      ctx.lineWidth = OUTLINE; ctx.strokeStyle = '#2a1830'; ctx.strokeText(ch, x, y)
      ctx.fillStyle = '#ffffff'; ctx.fillText(ch, x, y)
      glyphs[ch] = [(i % cols) * cell, Math.floor(i / cols) * cell, cell, cell, Math.round(ctx.measureText(ch).width)]
    })
    return { url: c.toDataURL('image/png'), glyphs, size: SIZE, outline: OUTLINE, cell, baseline: OUTLINE + SIZE }
  }, { b64, chars, SIZE, OUTLINE })
  const dir = join(ROOT, 'public', 'assets')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'font.png'), Buffer.from(out.url.split(',')[1], 'base64'))
  writeFileSync(join(dir, 'font.json'), `${JSON.stringify({ size: out.size, outline: out.outline, cell: out.cell, baseline: out.baseline, glyphs: out.glyphs })}\n`)
  console.log(`glyphs ${chars.length}`)
} finally { await browser.close() }
