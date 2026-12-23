// The pictures of one playtest as one labelled grid, so an agent sees a whole session for the price
// of one picture. Studio's browser draws it on a page of its own; the game's page has no part in it.
import { readFile, rm, writeFile } from 'node:fs/promises'
import { closeBrowser, holdings, launchBrowser } from './check.js'

/**
 * The most the grid measures. Claude counts one token for every 28 x 28 pixels and shrinks what is
 * over 1,568 of them or over 1,568 pixels long: 1288 x 924 is 46 x 33 = 1,518 tokens, seen as drawn.
 */
export const OVERVIEW_SIZE = Object.freeze({ width: 1288, height: 924 })
/** The most pictures in it: with more, each would be under 300 pixels wide. */
export const OVERVIEW_PICTURES = 16
const TIMEOUT_MS = 30000

/** `most` of `list`, evenly spread, the first and the last among them. */
export const spread = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.round((i * (list.length - 1)) / (most - 1))]))

/**
 * Where each picture goes: the number of columns that shows them largest, or the one given, each row
 * as high as its tallest picture. sizes: [{ width, height }]. Returns { width, height, places: [{ x, y, width, height }] };
 * a place is the picture without its label, which stands `label` pixels above it.
 */
export function gridOf(sizes, { width, height } = OVERVIEW_SIZE, { gap = 8, label = 24, columns: fixed } = {}) {
  let best = null
  for (let columns = fixed ?? 1; columns <= (fixed ?? sizes.length); columns++) {
    const rows = []
    for (let i = 0; i < sizes.length; i += columns) rows.push(Math.max(...sizes.slice(i, i + columns).map(s => s.height / s.width)))
    const across = (width - gap * (columns + 1)) / columns
    const down = (height - gap - rows.length * (label + gap)) / rows.reduce((a, b) => a + b, 0)
    const cell = Math.floor(Math.min(across, down, Math.max(...sizes.map(s => s.width))))
    if (!best || cell > best.cell) best = { cell, columns, rows: rows.map(r => Math.floor(r * cell)) }
  }
  const { cell, columns, rows } = best
  const places = sizes.map((s, i) => {
    const row = Math.floor(i / columns)
    const room = rows[row]
    const scale = Math.min(cell / s.width, room / s.height)
    return { x: gap + (i % columns) * (cell + gap), y: gap + label + rows.slice(0, row).reduce((a, h) => a + h + label + gap, 0), width: Math.floor(s.width * scale), height: Math.floor(s.height * scale) }
  })
  return { width: gap + columns * (cell + gap), height: gap + rows.reduce((a, h) => a + h + label + gap, 0), places }
}

// These run in the blank page.
const SIZES = async (list) => {
  window.bitmaps = await Promise.all(list.map(async (b64) => createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())))
  return window.bitmaps.map(b => ({ width: b.width, height: b.height }))
}
const DRAW = async ({ grid, labels }) => {
  const canvas = new OffscreenCanvas(grid.width, grid.height)
  const g = canvas.getContext('2d')
  g.fillStyle = '#1b1d22'
  g.fillRect(0, 0, grid.width, grid.height)
  g.font = '16px sans-serif'
  g.imageSmoothingQuality = 'high'
  let next = 0
  grid.places.forEach((at, i) => {
    if (labels[i] === null) return
    g.drawImage(window.bitmaps[next++], at.x, at.y, at.width, at.height)
    g.fillStyle = '#ffffff'
    g.fillText(labels[i], at.x, at.y - 7, at.width)
  })
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}

/**
 * Writes the grid of `pictures` ([{ label, data | file }], PNG; a label is Studio's own word or a
 * checked shot name) to `file`. columns: how many stand in a row, for a grid whose rows mean
 * something; every picture is then shown, and a null among them leaves its place empty. Returns
 * { file, data, shown, of }, or null when there is nothing to show or the browser cannot draw it: a
 * playtest is never worse for it. A file from an earlier session is gone either way.
 */
export async function writeOverview(pictures, file, { columns } = {}) {
  await rm(file, { force: true })
  const places = columns ? pictures : spread(pictures, OVERVIEW_PICTURES)
  const chosen = places.filter(Boolean)
  if (!chosen.length) return null
  let browser
  let held = {}
  let timer
  try {
    const images = await Promise.all(chosen.map(async (p) => (p.data ?? await readFile(p.file)).toString('base64')))
    const { chromium } = await import('playwright-core')
    browser = await launchBrowser(chromium)
    held = await holdings(browser)
    timer = setTimeout(() => closeBrowser(browser, held), TIMEOUT_MS)
    const page = await (await browser.newContext()).newPage()
    const sizes = await page.evaluate(SIZES, images)
    const grid = gridOf(places.map(p => (p ? sizes[chosen.indexOf(p)] : { width: 1, height: 0 })), OVERVIEW_SIZE, { columns })
    const data = Buffer.from(await page.evaluate(DRAW, { grid, labels: places.map(p => p?.label ?? null) }), 'base64')
    await writeFile(file, data)
    return { file, data, shown: chosen.length, of: pictures.filter(Boolean).length }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    if (browser) await closeBrowser(browser, held)
  }
}
