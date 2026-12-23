import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { skillsDifferences, versionDifferences } from '../plugin/sync-skills.mjs'
import { NPM_PACKAGE } from '../src/core/doctor.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PLUGIN = join(ROOT, 'plugin')
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const pkg = json(join(ROOT, 'package.json'))
const frontMatter = (path) => /^---\n([\s\S]*?)\n---/.exec(readFileSync(path, 'utf8'))?.[1] ?? ''

test('both manifests parse, share name and version with the package, and point at files that exist', () => {
  const claude = json(join(PLUGIN, '.claude-plugin', 'plugin.json'))
  const codex = json(join(PLUGIN, '.codex-plugin', 'plugin.json'))
  for (const m of [claude, codex]) {
    assert.equal(m.name, 'motionpad-studio')
    assert.equal(m.version, pkg.version)
    assert.equal(m.license, 'Apache-2.0')
    assert.ok(m.description.length > 20)
  }
  assert.ok(!/^(claude|anthropic)/.test(claude.name))
  // Codex names its component paths; each is ./-relative and must exist inside the plugin.
  for (const key of ['skills', 'mcpServers']) {
    assert.match(codex[key], /^\.\//)
    assert.ok(!codex[key].includes('..'))
    assert.ok(existsSync(join(PLUGIN, codex[key])), codex[key])
  }
  // Claude Code finds skills/ and .mcp.json at the plugin root by default.
  assert.ok(existsSync(join(PLUGIN, 'skills')) && existsSync(join(PLUGIN, '.mcp.json')))
})

test('package.json can be published to the npm registry under the name the install hints print', () => {
  assert.equal(pkg.name, NPM_PACKAGE)
  assert.ok(!('private' in pkg), 'private would make npm refuse to publish')
  assert.equal(pkg.publishConfig?.access, 'public')
  assert.equal(pkg.repository?.type, 'git')
  assert.equal(pkg.repository?.url, 'git+https://github.com/genius-gh/MotionPad-Studio.git')
  assert.match(pkg.homepage, /^https:\/\/github\.com\/genius-gh\/MotionPad-Studio(#|$)/)
  assert.match(pkg.bugs?.url ?? '', /^https:\/\/github\.com\/genius-gh\/MotionPad-Studio\/issues$/)
  assert.ok(pkg.description.length > 20 && Array.isArray(pkg.keywords) && pkg.keywords.length > 0)
  assert.ok(pkg.files.includes('npm-shrinkwrap.json'))
  const shrinkwrap = json(join(ROOT, 'npm-shrinkwrap.json'))
  assert.equal(shrinkwrap.version, pkg.version)
  assert.equal(shrinkwrap.packages[''].version, pkg.version)
  for (const host of ['.claude-plugin', '.codex-plugin']) assert.equal(json(join(PLUGIN, host, 'plugin.json')).version, pkg.version, host)
})

test('.mcp.json starts the server this package ships', () => {
  const servers = json(join(PLUGIN, '.mcp.json')).mcpServers
  assert.deepEqual(Object.keys(servers), ['motionpad-studio'])
  const { command, args } = servers['motionpad-studio']
  assert.ok(Object.hasOwn(pkg.bin, command), `${command} is not a bin of the package`)
  // The host starts the server in the person's workspace; "." confines every projectDir to it.
  assert.deepEqual(args, ['--root', '.'])
  assert.ok(existsSync(join(ROOT, pkg.bin[command])))
})

test('plugin/skills is an exact copy of skills/', () => {
  assert.deepEqual(skillsDifferences(), [])
})

test('every skill has front matter and an agent may load any of them, in both hosts', () => {
  const dirs = readdirSync(join(PLUGIN, 'skills'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
  assert.ok(['motionpad-game', 'adapt-game', 'game-look'].every(name => dirs.includes(name)) && dirs.length >= 10)
  for (const name of dirs) {
    const front = frontMatter(join(PLUGIN, 'skills', name, 'SKILL.md'))
    assert.match(front, new RegExp(`^name: ${name}$`, 'm'), name)
    assert.match(front, /^description: .{20,}/m, name)
    assert.doesNotMatch(front, /^disable-model-invocation: true$/m, `${name}: disable-model-invocation`)
    const policy = join(PLUGIN, 'skills', name, 'agents', 'openai.yaml')
    assert.ok(!existsSync(policy) || !/allow_implicit_invocation: false/.test(readFileSync(policy, 'utf8')), name)
  }
})

test('the plugin folder holds no key, environment file or local path', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
  for (const file of walk(PLUGIN)) {
    assert.ok(!/\.(pem|key)$|^\.env/.test(file.split('/').pop()), file)
    if (/\.(json|md|mjs|yaml)$/.test(file)) assert.ok(!/\/Users\/|\/home\/[a-z]|BEGIN [A-Z ]*PRIVATE KEY/.test(readFileSync(file, 'utf8')), file)
  }
})

test('the skills copy comparison ignores operating-system junk files', () => {
  const junk = join(PLUGIN, 'skills', '.DS_Store')
  writeFileSync(junk, 'x')
  try { assert.deepEqual(skillsDifferences(), []) } finally { rmSync(junk, { force: true }) }
})

test('every file that carries a version follows package.json, and a different one is reported', () => {
  assert.deepEqual(versionDifferences(), [])
  const lines = versionDifferences('99.0.0')
  assert.equal(lines.length, 3, lines.join('\n'))
  assert.ok(lines.every(l => /says .* package\.json says 99\.0\.0/.test(l)), lines.join('\n'))
})

test('both marketplace files list the plugin folder by the manifest name and carry no version of their own', () => {
  const claude = json(join(ROOT, '.claude-plugin', 'marketplace.json'))
  const codex = json(join(ROOT, '.agents', 'plugins', 'marketplace.json'))
  for (const m of [claude, codex]) {
    assert.match(m.name, /^[a-z0-9][a-z0-9._-]*$/)
    assert.equal(m.plugins.length, 1)
    assert.equal(m.plugins[0].name, 'motionpad-studio')
    // A version on the entry as well as in plugin.json is one the host ignores; plugin.json holds it.
    assert.ok(!('version' in m) && !('version' in m.plugins[0]))
  }
  assert.ok(claude.owner?.name)
  assert.equal(claude.plugins[0].source, './plugin')
  assert.deepEqual(codex.plugins[0].source, { source: 'local', path: './plugin' })
  assert.ok(codex.plugins[0].policy?.installation && codex.plugins[0].policy?.authentication && codex.plugins[0].category)
  assert.ok(existsSync(join(ROOT, 'plugin', '.claude-plugin', 'plugin.json')))
})
