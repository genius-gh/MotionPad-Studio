#!/usr/bin/env node
// Makes motionpad-studio.mcpb, the file the Claude desktop app installs with a double click: the npm
// package (the same .tgz the release carries, so the same code), its dependencies as
// npm-shrinkwrap.json pins them, and desktop/manifest.json with the version filled in.
// The official mcpb tool validates and packs it. Needs the npm registry; it publishes nothing.
//   node tools/desktop-pack.mjs [--from <motionpad-studio.tgz>] [--out <dir>]
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MCPB = join(ROOT, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js')
const NAME = 'motionpad-studio.mcpb'
const windows = process.platform === 'win32'

const { values } = parseArgs({ options: { from: { type: 'string' }, out: { type: 'string' } } })
const work = mkdtempSync(join(tmpdir(), 'motionpad-desktop-'))
const out = values.out ? resolve(values.out) : mkdtempSync(join(tmpdir(), 'motionpad-desktop-out-'))
const target = join(out, NAME)

function run(what, command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (r.status !== 0) throw new Error(`${what} failed:\n${r.error?.message ?? ''}${r.stdout ?? ''}${r.stderr ?? ''}`)
  return r.stdout
}

try {
  if (existsSync(target)) throw new Error(`${target} exists; choose another --out or remove it`)
  mkdirSync(out, { recursive: true })
  if (!values.from) run('packing the npm package', process.execPath, [join(ROOT, 'tools', 'release-pack.mjs'), '--out', work])
  else copyFileSync(resolve(values.from), join(work, 'motionpad-studio.tgz'))

  const bundle = join(work, 'bundle')
  const server = join(bundle, 'server')
  mkdirSync(bundle)
  // Named without a folder: a tar for another system reads the colon of a Windows path as a host.
  run('unpacking the npm package', 'tar', ['-xzf', 'motionpad-studio.tgz'], { cwd: work })
  renameSync(join(work, 'package'), server)
  run('installing the dependencies', windows ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: server, shell: windows })

  const { version } = JSON.parse(readFileSync(join(server, 'package.json'), 'utf8'))
  const manifest = JSON.parse(readFileSync(join(ROOT, 'desktop', 'manifest.json'), 'utf8'))
  writeFileSync(join(bundle, 'manifest.json'), `${JSON.stringify({ ...manifest, version }, null, 2)}\n`)
  copyFileSync(join(ROOT, 'desktop', 'icon.png'), join(bundle, 'icon.png'))

  run('checking the manifest', process.execPath, [MCPB, 'validate', join(bundle, 'manifest.json')])
  const packed = run('packing', process.execPath, [MCPB, 'pack', bundle, join(work, NAME)])
  copyFileSync(join(work, NAME), target)
  console.log(packed.split('\n').filter(line => /^(package size|unpacked size|total files):/.test(line.trim())).join('\n'))
  console.log(`file:   ${target} (${statSync(target).size} bytes, version ${version})`)
  console.log(`sha256: ${createHash('sha256').update(readFileSync(target)).digest('hex')}`)
  console.log('next (by a person): attach it to the release beside motionpad-studio.tgz, keeping its name; nothing was uploaded')
} catch (error) {
  console.error(`desktop-pack: ${error.message}`)
  process.exitCode = 1
} finally {
  rmSync(work, { recursive: true, force: true })
}
