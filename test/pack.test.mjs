import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { createTools } from '../src/mcp/tools.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

// The entry names of a .tgz, read here rather than by a tar program: which tar a Windows PATH finds
// first, and how it prints, differs from machine to machine.
function tarNames(tgz) {
  const data = gunzipSync(tgz)
  const field = (at, length) => data.subarray(at, at + length).toString('utf8').replace(/\0.*$/s, '')
  const names = []
  for (let at = 0; at + 512 <= data.length && data[at] !== 0;) {
    const prefix = field(at + 345, 155)
    names.push(prefix ? `${prefix}/${field(at, 100)}` : field(at, 100))
    at += 512 + Math.ceil(parseInt(field(at + 124, 12).trim() || '0', 8) / 512) * 512
  }
  return names
}

test('npm pack holds what a user of the tool needs and nothing else', () => {
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' })
  assert.equal(r.status, 0, r.stderr)
  const [pack] = JSON.parse(r.stdout)
  const paths = pack.files.map(f => f.path)
  for (const need of ['src/cli/mpstudio.mjs', 'src/mcp/bin.mjs', 'kits/webgl/starter-2d/game.json', 'plugin/.mcp.json', 'LICENSE', 'NOTICE', 'THIRD_PARTY.md', 'README.md', 'CHANGELOG.md', 'package.json', 'npm-shrinkwrap.json']) assert.ok(paths.includes(need), `${need} missing`)
  const unwanted = (p) => p.startsWith('test/') || p.startsWith('examples/') || p.startsWith('tools/') || /(^|\/)(dist|node_modules|\.godot|\.mpstudio)\//.test(p) || /\.(mpsg|pem|env)$/.test(p)
  assert.deepEqual(paths.filter(unwanted), [])
  assert.ok(pack.size < 5 * 1024 * 1024, `tarball is ${pack.size} bytes`)
})

test('the release file is npm pack under the fixed name, with the skills, and passes the public-content check', () => {
  const out = mkdtempSync(join(tmpdir(), 'mpstudio-release-'))
  try {
    const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'release-pack.mjs'), '--out', out], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(readdirSync(out), ['motionpad-studio.tgz'])
    assert.match(r.stdout, /^sha256: [0-9a-f]{64}$/m)
    assert.match(r.stdout, /check-public: 0 finding\(s\)/)
    const list = tarNames(readFileSync(join(out, 'motionpad-studio.tgz')))
    for (const need of ['package/package.json', 'package/skills/motionpad-game/SKILL.md', 'package/src/core/skills.js', 'package/src/core/init.js', 'package/plugin/.mcp.json']) assert.ok(list.includes(need), need)
    const again = spawnSync(process.execPath, [join(ROOT, 'tools', 'release-pack.mjs'), '--out', out], { encoding: 'utf8' })
    assert.equal(again.status, 1, 'an existing release file is not replaced')
  } finally { rmSync(out, { recursive: true, force: true }) }
})

test('the manifest of the bundle for the Claude desktop app lists the tools the server offers', () => {
  const { tools } = JSON.parse(readFileSync(join(ROOT, 'desktop', 'manifest.json'), 'utf8'))
  assert.deepEqual(tools.map(t => t.name), createTools({ previews: new Map(), log() {} }).map(t => t.name))
})
