#!/usr/bin/env node
// The projects a 0.1.2 export is compared with: a game without pad-setup.json that uses every
// manifest field 0.1.2 wrote, and smaller projects whose game.json names no pad-setup.json
// ("padSetup"), three of them with a file of that name. As a script it runs another Studio's own
// export code on them and writes what it made: node test/make-compat-fixture.mjs <studioDir> <outDir>
// writes manifest.json, the bytes that Studio signs, and variants.json, the manifest of each
// smaller project by name. test/fixtures/compat-0.1.2/ was made this way from the 0.1.2 source.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const COMPAT_GAME = {
  id: 'compat',
  title: 'Compat',
  version: '1.0.0',
  entry: 'index.html',
  dist: 'dist',
  players: [1, 2],
  pad: {
    layouts: ['cross2', { id: 'diag2', groups: [
      { cells: { 'up-left': 1, 'up-right': 3, 'down-left': 7, 'down-right': 9 } },
      { cells: { 'up-left': 4, 'up-right': 2, 'down-left': 8, 'down-right': 6 } },
    ] }],
    players: { min: 1, max: 2 },
    checkin: 'host',
  },
  orientation: 'landscape',
  logicalSize: { width: 1280, height: 720 },
  cover: 'cover.png',
  tags: ['rhythm', 'coop'],
  languages: ['zh-Hant', 'en'],
  minRuntime: '1.3',
  assets: { groups: { boot: ['cover.png'] } },
}

/** Writes the project into dir and returns dir. */
export async function makeCompatProject(dir) {
  await mkdir(join(dir, 'dist', 'sounds'), { recursive: true })
  await writeFile(join(dir, 'game.json'), `${JSON.stringify(COMPAT_GAME, null, 2)}\n`)
  await writeFile(join(dir, 'listing.json'), JSON.stringify({ format: 'motionpad-listing', formatVersion: 1, texts: { 'zh-Hant': { title: '相容' }, en: { title: 'Compat' } }, rating: 'all' }))
  await writeFile(join(dir, 'dist', 'index.html'), '<!doctype html><meta charset="utf-8"><title>compat</title><script src="game.js"></script>\n')
  await writeFile(join(dir, 'dist', 'game.js'), 'MotionPad.ready()\nwindow.__probe = () => ({ state: "start", score: 0 })\n')
  await writeFile(join(dir, 'dist', 'cover.png'), Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'))
  await writeFile(join(dir, 'dist', 'sounds', 'tap.txt'), 'a placeholder in a subfolder\n')
  return dir
}

const DIAG2 = COMPAT_GAME.pad.layouts[1]

// [name, options of makeVariantProject]. A file named pad-setup.json without "padSetup" is the game's
// own file: 0.1.2 packed it when it was in the output folder and did not read it otherwise.
export const COMPAT_VARIANTS = [
  ['minimal, dist folder', {}],
  ['flat', { flat: true }],
  ['preset layouts only', { game: { pad: { layouts: ['cross2', 'pairs4'] } } }],
  ['custom layout, no pad-setup.json', { game: { players: [1, 2], pad: { layouts: [DIAG2], players: { min: 1, max: 2 } } } }],
  ['flat, pad-setup.json at the top', { flat: true, extra: { 'pad-setup.json': '{"mine":1}' } }],
  ['dist/pad-setup.json', { extra: { 'dist/pad-setup.json': '{"mine":1}' } }],
  ['pad-setup.json in the project folder, outside dist', { extra: { 'pad-setup.json': '{"mine":1}' } }],
]

/** Writes a small project into dir: output in dist/, or in dir itself when flat; extra: more files by path. Returns dir. */
export async function makeVariantProject(dir, { game = {}, flat = false, extra = {} } = {}) {
  const out = flat ? dir : join(dir, 'dist')
  await mkdir(out, { recursive: true })
  await writeFile(join(out, 'index.html'), '<!doctype html><script src="game.js"></script>')
  await writeFile(join(out, 'game.js'), 'MotionPad.ready()\n')
  await writeFile(join(dir, 'game.json'), JSON.stringify({ id: 'cmp', title: 'Cmp', version: '1.0.0', entry: 'index.html', tags: ['rhythm'], ...(flat ? { dist: '.' } : {}), ...game }))
  for (const [rel, text] of Object.entries(extra)) await writeFile(join(dir, rel), text)
  return dir
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [studio, out] = process.argv.slice(2)
  if (!studio || !out) {
    console.error('usage: node test/make-compat-fixture.mjs <studioDir> <outDir>')
    process.exit(2)
  }
  const load = (rel) => import(pathToFileURL(join(studio, rel)).href)
  const { collectPackage, readProjectConfig } = await load('src/core/package.js')
  const project = await makeCompatProject(await mkdtemp(join(tmpdir(), 'mpstudio-compat-')))
  const { manifest } = await collectPackage(await readProjectConfig(project))
  const variants = {}
  for (const [name, options] of COMPAT_VARIANTS) {
    const dir = await makeVariantProject(await mkdtemp(join(tmpdir(), 'mpstudio-compat-')), options)
    variants[name] = (await collectPackage(await readProjectConfig(dir))).manifest
  }
  await mkdir(out, { recursive: true })
  await writeFile(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  await writeFile(join(out, 'variants.json'), `${JSON.stringify(variants, null, 2)}\n`)
  console.log(`wrote ${out}`)
}
