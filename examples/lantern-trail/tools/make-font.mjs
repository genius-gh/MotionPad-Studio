// Bakes one glyph page per language from the characters src/strings.js uses (charactersFor):
// public/assets/font-<lang>.webp (the tag in lower case) and their tables in font.json, white fill
// with a dark outline.
// Each language is drawn with its own region's Noto Sans CJK font, so a character Chinese and
// Japanese share keeps that language's form. A character the language's font lacks (the arrows
// and the star in the Simplified Chinese and Japanese files) comes from the Traditional Chinese
// font; one that no given font has stops the bake, so a system font never gets baked in.
// Usage: node tools/make-font.mjs <Noto Sans TC> <Noto Sans SC> <Noto Sans JP>
// Static Bold files or variable ones (drawn at weight 700), all under the SIL Open Font License
// 1.1. The font files are not kept in this repository; the licence is in licenses/. Needs cwebp
// (libwebp): a lossless WebP page is about a quarter of the PNG the browser writes, same pixels.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { LANGS, charactersFor } from '../src/strings.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const [tc, sc, jp] = process.argv.slice(2)
if (!tc || !sc || !jp) { console.error('usage: node tools/make-font.mjs <Noto Sans TC> <Noto Sans SC> <Noto Sans JP>'); process.exit(2) }
const SIZE = 72
const OUTLINE = 9
const WEIGHT = 700
const FILES = { tc, sc, jp }
// The fonts each language draws with, in order of preference.
const CHAIN = { 'zh-Hant': ['tc'], 'zh-Hans': ['sc', 'tc'], en: ['tc'], ja: ['jp', 'tc'] }

// The code points a font maps to a glyph, from its cmap table (format 12, else format 4).
function cmapOf(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let cmap = -1
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const at = 12 + i * 16
    if (String.fromCharCode(...bytes.subarray(at, at + 4)) === 'cmap') cmap = v.getUint32(at + 8)
  }
  if (cmap < 0) throw new Error('no cmap table')
  const subtables = []
  for (let i = 0, n = v.getUint16(cmap + 2); i < n; i++) {
    const at = cmap + 4 + i * 8
    subtables.push({ platform: v.getUint16(at), encoding: v.getUint16(at + 2), at: cmap + v.getUint32(at + 4) })
  }
  const covered = new Set()
  const f12 = subtables.find((t) => v.getUint16(t.at) === 12 && (t.platform === 0 || (t.platform === 3 && t.encoding === 10)))
  if (f12) {
    for (let i = 0, n = v.getUint32(f12.at + 12); i < n; i++) {
      const at = f12.at + 16 + i * 12
      const start = v.getUint32(at)
      const end = v.getUint32(at + 4)
      const gid = v.getUint32(at + 8)
      for (let c = start; c <= end; c++) if (gid + c - start !== 0) covered.add(c)
    }
    return covered
  }
  const f4 = subtables.find((t) => v.getUint16(t.at) === 4 && (t.platform === 0 || (t.platform === 3 && t.encoding === 1)))
  if (!f4) throw new Error('no Unicode cmap subtable')
  const segs = v.getUint16(f4.at + 6) / 2
  const ends = f4.at + 14
  const starts = ends + segs * 2 + 2
  const deltas = starts + segs * 2
  const ranges = deltas + segs * 2
  for (let s = 0; s < segs; s++) {
    const end = v.getUint16(ends + s * 2)
    const start = v.getUint16(starts + s * 2)
    const delta = v.getInt16(deltas + s * 2)
    const range = v.getUint16(ranges + s * 2)
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let gid
      if (range === 0) gid = (c + delta) & 0xffff
      else {
        const raw = v.getUint16(ranges + s * 2 + range + (c - start) * 2)
        gid = raw === 0 ? 0 : (raw + delta) & 0xffff
      }
      if (gid !== 0) covered.add(c)
    }
  }
  return covered
}

const fonts = Object.fromEntries(Object.entries(FILES).map(([id, path]) => {
  const bytes = readFileSync(path)
  return [id, { b64: bytes.toString('base64'), covers: cmapOf(bytes) }]
}))
const jobs = LANGS.map((lang) => {
  const chars = charactersFor(lang)
  const from = {}
  for (const ch of chars) {
    const id = CHAIN[lang].find((f) => ch === ' ' || fonts[f].covers.has(ch.codePointAt(0)))
    if (!id) throw new Error(`${lang}: no given font has ${ch} (U+${ch.codePointAt(0).toString(16).toUpperCase()})`)
    from[ch] = id
  }
  return { lang, chars, from }
})

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  await page.goto('about:blank')
  const used = [...new Set(jobs.flatMap((j) => Object.values(j.from)))]
  const out = await page.evaluate(async ({ faces, jobs, SIZE, OUTLINE, WEIGHT }) => {
    for (const [id, b64] of Object.entries(faces)) {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const face = new FontFace(`Lantern-${id}`, bytes.buffer, { weight: '100 900' })
      await face.load(); document.fonts.add(face)
    }
    const cell = SIZE + OUTLINE * 2 + 14
    const cols = Math.floor(2048 / cell)
    return jobs.map(({ lang, chars, from }) => {
      const rows = Math.ceil(chars.length / cols)
      const c = document.createElement('canvas')
      c.width = 2048; c.height = rows * cell
      const ctx = c.getContext('2d')
      ctx.textBaseline = 'alphabetic'
      ctx.lineJoin = 'round'
      const glyphs = {}
      chars.forEach((ch, i) => {
        ctx.font = `${WEIGHT} ${SIZE}px "Lantern-${from[ch]}"`
        const x = (i % cols) * cell + OUTLINE + 4
        const y = Math.floor(i / cols) * cell + OUTLINE + SIZE
        ctx.lineWidth = OUTLINE; ctx.strokeStyle = '#2a1830'; ctx.strokeText(ch, x, y)
        ctx.fillStyle = '#ffffff'; ctx.fillText(ch, x, y)
        glyphs[ch] = [(i % cols) * cell, Math.floor(i / cols) * cell, cell, cell, Math.round(ctx.measureText(ch).width)]
      })
      return { lang, url: c.toDataURL('image/png'), glyphs, cell }
    })
  }, { faces: Object.fromEntries(used.map((id) => [id, fonts[id].b64])), jobs, SIZE, OUTLINE, WEIGHT })
  const dir = join(ROOT, 'public', 'assets')
  mkdirSync(dir, { recursive: true })
  const scratch = mkdtempSync(join(tmpdir(), 'lantern-font-'))
  const pages = {}
  for (const p of out) {
    // Package paths are lower case.
    const file = `assets/font-${p.lang.toLowerCase()}.webp`
    const png = join(scratch, `${p.lang}.png`)
    writeFileSync(png, Buffer.from(p.url.split(',')[1], 'base64'))
    const webp = spawnSync('cwebp', ['-quiet', '-lossless', '-exact', '-z', '9', png, '-o', join(ROOT, 'public', file)], { encoding: 'utf8' })
    if (webp.error || webp.status !== 0) { rmSync(scratch, { recursive: true, force: true }); throw new Error(`cwebp failed: ${webp.error?.message ?? webp.stderr}`) }
    pages[p.lang] = { file, glyphs: p.glyphs }
    const borrowed = jobs.find((j) => j.lang === p.lang).chars.filter((ch) => CHAIN[p.lang][0] !== jobs.find((j) => j.lang === p.lang).from[ch])
    console.log(`${p.lang}: ${Object.keys(p.glyphs).length} glyphs${borrowed.length ? `, from the Traditional Chinese font: ${borrowed.join(' ')}` : ''}`)
  }
  rmSync(scratch, { recursive: true, force: true })
  writeFileSync(join(dir, 'font.json'), `${JSON.stringify({ size: SIZE, outline: OUTLINE, cell: out[0].cell, baseline: OUTLINE + SIZE, pages })}\n`)
} finally { await browser.close() }
