#!/usr/bin/env node
// Generates one valid package, one rejected package per rejection code and the further samples
// of the minPlay and pad-setup.json rules, signed with a key made on the spot. As a script:
// node test/make-fixtures.mjs <outDir> writes the .mpsg files and expected.json there, for another
// implementation of the reader to run.
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { generateKey, signManifest } from '../src/core/keys.js'
import { rawZip } from './rawzip.mjs'

const sha = (b) => createHash('sha256').update(b).digest('hex')

const BASE_FILES = [
  { path: 'index.html', data: Buffer.from('<!doctype html><meta charset="utf-8"><title>t</title><script src="game.js"></script>\n'), method: 8 },
  { path: 'game.js', data: Buffer.from('window.__probe = () => ({ state: "start", score: 0 })\n'.repeat(4)), method: 8 },
  { path: 'cover.png', data: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), method: 0 },
]

// A custom layout of two crosses, both turned 45°, laid out in one step.
const DIAG2 = { id: 'diag2', groups: [
  { cells: { 'up-left': 1, 'up-right': 3, 'down-left': 7, 'down-right': 9 } },
  { cells: { 'up-left': 4, 'up-right': 2, 'down-left': 8, 'down-right': 6 } },
] }
const PAD = { layouts: [DIAG2], players: { min: 1, max: 2 } }
const setupFor = (turn = 45) => ({ version: 1, layouts: { diag2: { steps: [{
  text: { en: { title: 'Step on', body: 'Each player stands on the blank mat in the middle of their own cross.' } },
  pieces: [
    { at: [1, 1], turn, tiles: { 1: [-1, 0], 3: [0, -1], 5: [0, 0], 7: [0, 1], 9: [1, 0] } },
    { at: [5, 1], turn: 45, tiles: { 2: [0, -1], 4: [-1, 0], 6: [1, 0], 8: [0, 1], b1: [0, 0] } },
  ],
  feet: [[1, 1, 0], [5, 1, 1]],
}] } } })
const setupFile = (value) => ({ path: 'pad-setup.json', data: Buffer.from(JSON.stringify(value)), method: 8 })
const WITH_SETUP = [...BASE_FILES, setupFile(setupFor())]
const NEEDS_SETUP = { formatVersion: 2, minPlay: '1.1.0', pad: PAD, padSetup: 'pad-setup.json' }

function manifestFor(files, overrides = {}) {
  return {
    format: 'motionpad-studio-game',
    formatVersion: 1,
    apiVersion: 1,
    id: 'fixture',
    title: 'Fixture',
    version: '1.0.0',
    players: [1],
    orientation: 'landscape',
    logicalSize: { width: 1920, height: 1080 },
    entry: 'index.html',
    cover: 'cover.png',
    assets: { groups: { boot: ['cover.png'] } },
    files: files.map(f => ({ path: f.path, size: f.data.length, sha256: sha(f.data) })),
    ...overrides,
  }
}

/**
 * Assembles a package. manifestText overrides the serialised manifest; signText overrides
 * manifest.sig; signedBytes signs other bytes than the ones stored.
 */
function assemble(key, { files = BASE_FILES, manifest, manifestText, signedBytes, sig, entries: edit, zip } = {}) {
  const text = manifestText ?? JSON.stringify(manifest ?? manifestFor(files))
  const manifestBytes = Buffer.from(text, 'utf8')
  const sigText = sig ?? signManifest(signedBytes ?? manifestBytes, key)
  let entries = [
    { name: 'manifest.json', data: manifestBytes },
    { name: 'manifest.sig', data: Buffer.from(sigText, 'ascii') },
    ...files.map(f => ({ name: f.path, data: f.data, method: f.method })),
  ]
  if (edit) entries = edit(entries)
  return rawZip(entries, zip)
}

export function makeFixtures(key = generateKey()) {
  const zeros = { path: 'assets/zeros.txt', data: Buffer.alloc(2 * 1024 * 1024), method: 8 }
  const tool = { path: 'tool.exe', data: Buffer.from('MZ'), method: 0 }
  const withEntry = (i, change) => (entries) => entries.map((e, k) => (k === i ? { ...e, ...change } : e))
  const changedGame = Buffer.from(BASE_FILES[1].data.toString().replace('start', 'evil!'))
  const cases = [
    { code: 'zip_structure', why: 'archive comment after the end record', bytes: assemble(key, { zip: { trailer: Buffer.from('hi') } }) },
    { code: 'zip_zip64', why: 'entry count 0xffff in the end record', bytes: assemble(key, { zip: { end: { total: 0xffff, onDisk: 0xffff } } }) },
    { code: 'zip_limits', why: '2 MiB of zeros, compression ratio over 200', bytes: assemble(key, { files: [...BASE_FILES, zeros] }) },
    { code: 'zip_method', why: 'game.js uses method 12', bytes: assemble(key, { entries: withEntry(3, { method: 12, body: BASE_FILES[1].data }) }) },
    { code: 'zip_header_mismatch', why: 'local CRC of game.js differs from central', bytes: assemble(key, { entries: withEntry(3, { local: { crc: 1 } }) }) },
    { code: 'zip_name', why: 'upper-case name Game.js', bytes: assemble(key, { files: [BASE_FILES[0], { ...BASE_FILES[1], path: 'Game.js' }, BASE_FILES[2]] }) },
    { code: 'zip_symlink', why: 'game.js marked as a symlink', bytes: assemble(key, { entries: withEntry(3, { external: (0o120777 << 16) >>> 0 }) }) },
    { code: 'zip_order', why: 'manifest.sig before manifest.json', bytes: assemble(key, { entries: (e) => [e[1], e[0], ...e.slice(2)] }) },
    { code: 'zip_files_mismatch', why: 'extra.js is in the zip and not in files', bytes: assemble(key, { entries: (e) => [...e, { name: 'extra.js', data: Buffer.from('1'), method: 0 }] }) },
    { code: 'zip_content', why: 'game.js changed, CRC consistent, sha256 differs', bytes: assemble(key, { entries: withEntry(3, { data: changedGame }) }) },
    { code: 'zip_extension', why: 'tool.exe', bytes: assemble(key, { files: [...BASE_FILES, tool] }) },
    { code: 'sig_missing', why: 'no manifest.sig entry', bytes: assemble(key, { entries: (e) => [e[0], ...e.slice(2)] }) },
    { code: 'sig_invalid', why: 'manifest changed after signing', bytes: assemble(key, { manifest: manifestFor(BASE_FILES, { title: 'Changed' }), signedBytes: Buffer.from(JSON.stringify(manifestFor(BASE_FILES))) }) },
    { code: 'manifest_json', why: 'duplicate key "id"', bytes: assemble(key, { manifestText: JSON.stringify(manifestFor(BASE_FILES)).replace('"id":"fixture"', '"id":"fixture","id":"other"') }) },
    { code: 'manifest_field', why: 'id with upper case and a space', bytes: assemble(key, { manifest: manifestFor(BASE_FILES, { id: 'Neon Grid' }) }) },
    { code: 'manifest_version', why: 'formatVersion 3, newer than the reader', bytes: assemble(key, { manifest: manifestFor(BASE_FILES, { formatVersion: 3 }) }) },
  ]
  // Rules with more than one sample for their code: { name, result ('ok' or the code), why, bytes }.
  const sample = (name, result, why, options) => ({ name, result, why, bytes: assemble(key, options) })
  const more = [
    sample('valid-format2', 'ok', 'formatVersion 2, minPlay 1.1.0 and pad-setup.json for the custom layout diag2', { files: WITH_SETUP, manifest: manifestFor(WITH_SETUP, NEEDS_SETUP) }),
    sample('manifest_field-format2-no-minplay', 'manifest_field', 'formatVersion 2 without minPlay', { manifest: manifestFor(BASE_FILES, { formatVersion: 2 }) }),
    sample('manifest_field-format1-minplay', 'manifest_field', 'minPlay 1.1.0 with formatVersion 1', { manifest: manifestFor(BASE_FILES, { minPlay: '1.1.0' }) }),
    sample('manifest_field-minplay-not-version', 'manifest_field', 'minPlay "1.1" is not a version', { manifest: manifestFor(BASE_FILES, { formatVersion: 2, minPlay: '1.1' }) }),
    sample('manifest_field-minplay-older', 'manifest_field', 'minPlay 0.9.0 is older than 1.0.0', { manifest: manifestFor(BASE_FILES, { minPlay: '0.9.0' }) }),
    sample('manifest_field-padsetup-format1', 'manifest_field', 'padSetup with formatVersion 1 and no minPlay', { files: WITH_SETUP, manifest: manifestFor(WITH_SETUP, { pad: PAD, padSetup: 'pad-setup.json' }) }),
    sample('manifest_field-padsetup-not-in-files', 'manifest_field', 'padSetup names pad-setup.json, which the package does not have', { manifest: manifestFor(BASE_FILES, NEEDS_SETUP) }),
    sample('manifest_field-padsetup-turn-91', 'manifest_field', 'pad-setup.json turns a piece by 91°', { files: [...BASE_FILES, setupFile(setupFor(91))], manifest: manifestFor([...BASE_FILES, setupFile(setupFor(91))], NEEDS_SETUP) }),
    // The padSetup pointer is a manifest field: judged before the files, so a changed file does not hide it.
    sample('manifest_field-padsetup-not-in-files-changed-file', 'manifest_field', 'padSetup names pad-setup.json, which the package does not have, and game.js changed after signing (zip_content if the pointer were judged after the files)', { manifest: manifestFor(BASE_FILES, NEEDS_SETUP), entries: withEntry(3, { data: changedGame }) }),
    sample('manifest_field-padsetup-other-name-changed-file', 'manifest_field', 'padSetup is "other.json", and game.js changed after signing (zip_content if the pointer were judged after the files)', { files: WITH_SETUP, manifest: manifestFor(WITH_SETUP, { ...NEEDS_SETUP, padSetup: 'other.json' }), entries: withEntry(3, { data: changedGame }) }),
  ]
  return { key, valid: assemble(key), cases, more }
}

/** The files to write: valid.mpsg, one <code>.mpsg per case, one <name>.mpsg per further sample, and expected.json. */
export function fixtureFiles(fixtures) {
  const out = [{ name: 'valid.mpsg', bytes: fixtures.valid }]
  const expected = [{ file: 'valid.mpsg', result: 'ok' }]
  for (const c of fixtures.cases) {
    out.push({ name: `${c.code}.mpsg`, bytes: c.bytes })
    expected.push({ file: `${c.code}.mpsg`, result: c.code, why: c.why })
  }
  for (const m of fixtures.more ?? []) {
    out.push({ name: `${m.name}.mpsg`, bytes: m.bytes })
    expected.push({ file: `${m.name}.mpsg`, result: m.result, why: m.why })
  }
  out.push({ name: 'expected.json', bytes: Buffer.from(`${JSON.stringify(expected, null, 2)}\n`) })
  return out
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]
  if (!dir) {
    console.error('usage: node test/make-fixtures.mjs <outDir>')
    process.exit(2)
  }
  await mkdir(dir, { recursive: true })
  for (const f of fixtureFiles(makeFixtures())) await writeFile(join(dir, f.name), f.bytes)
  console.log(`wrote fixtures to ${dir}`)
}
