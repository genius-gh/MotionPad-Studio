#!/usr/bin/env node
// Both hosts load a plugin from a copy of its folder, and neither lets a plugin reach a folder
// outside itself, so plugin/skills/ is a copy of ../skills/. A host offers an installed plugin an
// update only when its version changes, so every file that carries a version follows the one in
// package.json. `node plugin/sync-skills.mjs` writes the versions and rewrites the copy; with
// --check it only compares and exits 1 when anything differs.
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE = fileURLToPath(new URL('../skills/', import.meta.url))
const COPY = fileURLToPath(new URL('./skills/', import.meta.url))
const PACKAGE = fileURLToPath(new URL('../package.json', import.meta.url))

export const packageVersion = () => JSON.parse(readFileSync(PACKAGE, 'utf8')).version

// Each file that carries the version, and how to find every place in its text that states it
// (the version is the second group). Only the matched parts are rewritten, so the rest keeps its layout.
const VERSIONED = [
  { file: '.claude-plugin/plugin.json', pattern: /("version"\s*:\s*")([^"]*)(")/g },
  { file: '.codex-plugin/plugin.json', pattern: /("version"\s*:\s*")([^"]*)(")/g },
  // The entry skill states its version and hands it to `doctor`, which compares it with the tools'.
  { file: '../skills/motionpad-game/SKILL.md', pattern: /(These skills are version |--skills-version |skillsVersion: ")(\d[0-9A-Za-z.-]*?)(\.? |"|`)/g },
]

const versionedPath = (file) => fileURLToPath(new URL(file, import.meta.url))

/** Files whose version is not package.json's, as lines; empty when all follow it. */
export function versionDifferences(version = packageVersion()) {
  const lines = []
  for (const { file, pattern } of VERSIONED) {
    const found = [...readFileSync(versionedPath(file), 'utf8').matchAll(pattern)].map(m => m[2])
    if (!found.length) lines.push(`no version found in ${file}`)
    for (const v of new Set(found)) if (v !== version) lines.push(`${file} says ${v}, package.json says ${version}`)
  }
  return lines
}

function writeVersions(version = packageVersion()) {
  for (const { file, pattern } of VERSIONED) {
    const path = versionedPath(file)
    const text = readFileSync(path, 'utf8')
    if (!text.match(pattern)) throw new Error(`no version found in ${file}`)
    const next = text.replace(pattern, (_, a, _old, c) => `${a}${version}${c}`)
    if (next !== text) writeFileSync(path, next)
  }
}

// Files the operating system drops into a folder; they are not part of a skill, and the copy and the comparison both skip them.
const isJunk = (name) => name === '.DS_Store' || name === 'Thumbs.db' || name === 'desktop.ini' || name.startsWith('._')

function list(root, sub = '') {
  const out = []
  for (const entry of readdirSync(join(root, sub), { withFileTypes: true })) {
    if (isJunk(entry.name)) continue
    const rel = sub ? `${sub}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...list(root, rel))
    else out.push(rel)
  }
  return out.sort()
}

/** The differences between the two folders, as lines; empty when they are the same. */
export function skillsDifferences() {
  let copy = []
  try { if (statSync(COPY).isDirectory()) copy = list(COPY) } catch { /* no copy yet */ }
  const source = list(SOURCE)
  const lines = []
  for (const f of source) {
    if (!copy.includes(f)) lines.push(`missing in plugin/skills: ${f}`)
    else if (!readFileSync(join(SOURCE, f)).equals(readFileSync(join(COPY, f)))) lines.push(`differs: ${f}`)
  }
  for (const f of copy) if (!source.includes(f)) lines.push(`not in skills/: ${f}`)
  return lines
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const lines = [...versionDifferences(), ...skillsDifferences()]
    for (const line of lines) console.error(line)
    if (lines.length) console.error('the plugin is out of date: run `node plugin/sync-skills.mjs`')
    process.exitCode = lines.length ? 1 : 0
  } else {
    writeVersions()
    rmSync(COPY, { recursive: true, force: true })
    cpSync(SOURCE, COPY, { recursive: true, filter: (src) => !isJunk(basename(src)) })
    console.log(`copied ${list(COPY).length} files into plugin/skills`)
  }
}
