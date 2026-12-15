#!/usr/bin/env node
// Generates one valid package and one rejected package per rejection code, signed with a key
// made on the spot. As a script: node test/make-fixtures.mjs <outDir> writes the .mpsg files and
// expected.json there, for another implementation of the reader to run.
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
    { code: 'zip_content', why: 'game.js changed, CRC consistent, sha256 differs', bytes: assemble(key, { entries: withEntry(3, { data: Buffer.from(BASE_FILES[1].data.toString().replace('start', 'evil!')) }) }) },
    { code: 'zip_extension', why: 'tool.exe', bytes: assemble(key, { files: [...BASE_FILES, tool] }) },
    { code: 'sig_missing', why: 'no manifest.sig entry', bytes: assemble(key, { entries: (e) => [e[0], ...e.slice(2)] }) },
    { code: 'sig_invalid', why: 'manifest changed after signing', bytes: assemble(key, { manifest: manifestFor(BASE_FILES, { title: 'Changed' }), signedBytes: Buffer.from(JSON.stringify(manifestFor(BASE_FILES))) }) },
    { code: 'manifest_json', why: 'duplicate key "id"', bytes: assemble(key, { manifestText: JSON.stringify(manifestFor(BASE_FILES)).replace('"id":"fixture"', '"id":"fixture","id":"other"') }) },
    { code: 'manifest_field', why: 'id with upper case and a space', bytes: assemble(key, { manifest: manifestFor(BASE_FILES, { id: 'Neon Grid' }) }) },
    { code: 'manifest_version', why: 'formatVersion 2', bytes: assemble(key, { manifest: manifestFor(BASE_FILES, { formatVersion: 2 }) }) },
  ]
  return { key, valid: assemble(key), cases }
}

/** The files to write: valid.mpsg, one <code>.mpsg per case, and expected.json. */
export function fixtureFiles(fixtures) {
  const out = [{ name: 'valid.mpsg', bytes: fixtures.valid }]
  const expected = [{ file: 'valid.mpsg', result: 'ok' }]
  for (const c of fixtures.cases) {
    out.push({ name: `${c.code}.mpsg`, bytes: c.bytes })
    expected.push({ file: `${c.code}.mpsg`, result: c.code, why: c.why })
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
