import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { run } from './helpers.mjs'
import { temp } from './kit-helpers.mjs'

test('create --kit webgl-3d --no-install writes the kit and does not touch npm', () => {
  const dir = join(temp('kit-cli3d'), 'my-game')
  const r = run(['create', dir, '--kit', 'webgl-3d', '--no-install'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /created my-game/)
  assert.doesNotMatch(r.stdout, /installing/)
  assert.equal(existsSync(join(dir, 'package.json')), true)
  assert.equal(existsSync(join(dir, 'node_modules')), false)
})

test('status names the kit and what builds it', () => {
  const web = join(temp('kit-status-web'), 'my-game')
  assert.equal(run(['create', web, '--kit', 'webgl-2d']).status, 0)
  const a = run(['status', web])
  assert.match(a.stdout, /kit webgl-2d/)
  assert.match(a.stdout, /not built, built by esbuild/)
  const godot = join(temp('kit-status-godot'), 'my-game')
  assert.equal(run(['create', godot, '--kit', 'godot']).status, 0)
  const b = run(['status', godot])
  assert.match(b.stdout, /kit godot/)
  assert.match(b.stdout, /not built, built by godot/)
})

// Windows PowerShell 5.1 refuses `&&`, and PowerShell runs the blocked .ps1 shim for a bare `mpstudio`.
const NEXT = process.platform === 'win32'
  ? /^next: cd \S+, then mpstudio\.cmd preview \.   \(or: mpstudio\.cmd build \., then mpstudio\.cmd check \.\)$/
  : /^next: cd \S+ && mpstudio preview \.   \(or: mpstudio build \. && mpstudio check \.\)$/

test('create prints next steps with the command name, never a path or npm link, and leaves the rules block and the CLAUDE.md import', async () => {
  const { chmodSync, mkdirSync, readFileSync, writeFileSync } = await import('node:fs')
  const { STUDIO_ROOT } = await import('./kit-helpers.mjs')
  const root = STUDIO_ROOT.replace(/[\\/]+$/, '')
  const empty = temp('hint-path')
  const a = run(['create', join(temp('hint-a'), 'g'), '--kit', 'webgl-2d'], { PATH: empty })
  assert.equal(a.status, 0, a.stderr)
  const line = a.stdout.split('\n').find((l) => l.startsWith('next:'))
  assert.match(line, NEXT)
  assert.match(a.stdout, /not on your PATH: install it with `npm install -g motionpad-studio` \(`npx -y -p motionpad-studio` runs a single command once\)/)
  assert.ok(!a.stdout.includes(root), 'no Studio path printed')
  assert.doesNotMatch(a.stdout, /npm link|clone/)

  const bin = temp('hint-bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'mpstudio'), '#!/bin/sh\n')
  chmodSync(join(bin, 'mpstudio'), 0o755)
  const projectDir = join(temp('hint-b'), 'g')
  const b = run(['create', projectDir, '--kit', 'webgl-2d'], { PATH: bin })
  assert.match(b.stdout.split('\n').find((l) => l.startsWith('next:')), NEXT)
  assert.match(b.stdout, /mpstudio skill motionpad-game/)
  assert.doesNotMatch(b.stdout, /not on your PATH/)

  // The project's rules name skills by command, never by a path into the install.
  const agents = readFileSync(join(projectDir, 'AGENTS.md'), 'utf8')
  assert.doesNotMatch(agents, /\{\{/)
  assert.ok(!agents.includes(root), 'no Studio path in AGENTS.md')
  assert.match(agents, /<!-- motionpad:begin [^\n]*-->[\s\S]*`mpstudio skill <name>`[\s\S]*<!-- motionpad:end -->\n$/)
  assert.match(readFileSync(join(projectDir, 'CLAUDE.md'), 'utf8'), /^@AGENTS\.md$/m)
  assert.equal(existsSync(join(projectDir, '.mcp.json')), false, 'no MCP entry without --mcp')
})
