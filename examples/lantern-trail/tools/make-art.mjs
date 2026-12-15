// Draws every sprite and background of the game with canvas paths in a headless Chrome page and
// writes public/assets/atlas*.png, atlas.json and bg-*.png. Nothing is downloaded or copied in.
// Usage: node tools/make-art.mjs [--sheet <dir>]   (--sheet also writes the pages for a look)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = join(ROOT, 'public', 'assets')
const ART = join(ROOT, 'tools', 'art')
const sheet = process.argv.includes('--sheet') ? process.argv[process.argv.indexOf('--sheet') + 1] : null
mkdirSync(OUT, { recursive: true })

const order = ['lib.js', 'chars.js', 'enemies.js', 'props.js', 'effects.js', 'backgrounds.js', 'pack.js']
const files = order.filter(f => readdirSync(ART).includes(f))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  page.on('pageerror', e => { console.error('page error:', e.message); process.exitCode = 1 })
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()) })
  await page.goto('about:blank')
  for (const f of files) await page.addScriptTag({ content: `(function () {\n${readFileSync(join(ART, f), 'utf8')}\n})()` })
  const out = await page.evaluate(() => Art.build())
  const png = (url) => Buffer.from(url.split(',')[1], 'base64')
  const names = []
  out.pages.forEach((url, i) => { writeFileSync(join(OUT, `atlas${i}.png`), png(url)); names.push(`atlas${i}.png`); if (sheet) { mkdirSync(sheet, { recursive: true }); writeFileSync(join(sheet, `atlas${i}.png`), png(url)) } })
  for (const b of out.backgrounds) { writeFileSync(join(OUT, `${b.name}.png`), png(b.url)); names.push(`${b.name}.png`) }
  writeFileSync(join(OUT, 'atlas.json'), `${JSON.stringify({ pages: out.pages.length, frames: out.frames })}\n`)
  console.log(`atlas pages ${out.pages.length}, frames ${Object.keys(out.frames).length}, backgrounds ${out.backgrounds.length}`)
} finally {
  await browser.close()
}
