#!/usr/bin/env node
// Makes the release file: `npm pack`, renamed to motionpad-studio.tgz, the fixed name that lets
// `releases/latest/download/motionpad-studio.tgz` always mean the latest release. It prints the
// file list and the sha256, and runs the public-content check over the packed files. It uploads
// and publishes nothing.
//   node tools/release-pack.mjs [--out <dir>]   (default: a new temporary folder)
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const NAME = 'motionpad-studio.tgz'
const windows = process.platform === 'win32'

const { values } = parseArgs({ options: { out: { type: 'string' } } })
const out = values.out ? resolve(values.out) : mkdtempSync(join(tmpdir(), 'motionpad-release-'))
mkdirSync(out, { recursive: true })
const target = join(out, NAME)
if (existsSync(target)) {
  console.error(`release-pack: ${target} exists; choose another --out or remove it`)
  process.exit(1)
}

const pack = spawnSync(windows ? 'npm.cmd' : 'npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', out], { cwd: ROOT, encoding: 'utf8', shell: windows })
if (pack.status !== 0) {
  console.error(pack.stderr)
  process.exit(1)
}
const [info] = JSON.parse(pack.stdout)
renameSync(join(out, info.filename), target)
const sha256 = createHash('sha256').update(readFileSync(target)).digest('hex')

// The check reads the folder above its own, so a copy of it next to the unpacked files scans exactly them.
const unpacked = mkdtempSync(join(tmpdir(), 'motionpad-release-check-'))
let checked
try {
  const tar = spawnSync('tar', ['-xzf', target, '-C', unpacked], { encoding: 'utf8' })
  if (tar.status !== 0) throw new Error(`tar failed: ${tar.stderr}`)
  const tools = join(unpacked, 'package', 'tools')
  mkdirSync(tools, { recursive: true })
  for (const f of ['check-public.py', 'public-deny.sha256', 'public-allow.txt']) copyFileSync(join(ROOT, 'tools', f), join(tools, f))
  checked = spawnSync(windows ? 'python' : 'python3', [join(tools, 'check-public.py')], { encoding: 'utf8' })
} finally {
  rmSync(unpacked, { recursive: true, force: true })
}

console.log(`${info.name} ${info.version}: ${info.files.length} files, ${info.size} bytes packed, ${info.unpackedSize} unpacked`)
console.log(`file:   ${target}`)
console.log(`sha256: ${sha256}`)
process.stdout.write(checked.stdout)
if (checked.status !== 0) {
  process.stderr.write(checked.stderr)
  console.error('release-pack: the public-content check failed on the packed files; do not publish this file')
  process.exit(1)
}
console.log(`next (by a person): attach it to the release as ${NAME}, keeping that name; nothing was uploaded`)
