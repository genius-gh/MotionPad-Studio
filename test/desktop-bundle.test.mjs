// The file the Claude desktop app installs: made by the one command, unpacked into an empty folder
// and started the way its manifest says and the app does (no shell, the app's own Node, a bare
// PATH and environment, a working folder that means nothing), then a game from nothing to a signed
// file through a real MCP client. MPSTUDIO_BUNDLE names a bundle that is already made (the release
// workflow gives the one it is about to attach); the files are then compared with this checkout.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { apart, fromNothingToSignedFile } from './desktop-game.mjs'
import { chrome, followRuns, requireTempKeyDirs } from './helpers.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MCPB = join(ROOT, 'node_modules', '@anthropic-ai', 'mcpb', 'dist', 'cli', 'cli.js')
const windows = process.platform === 'win32'
const home = realpathSync(mkdtempSync(join(tmpdir(), 'mpstudio-desktop-')))
const installed = join(home, '我的 應用程式 (x)', 'motionpad studio')
const games = join(home, '我的 遊戲')

function node(args) {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  return r.stdout
}
const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => relative(dir, join(e.parentPath, e.name)).split(sep).join('/')).sort()

let manifest
let bundle = process.env.MPSTUDIO_BUNDLE
before(() => {
  if (!bundle) {
    node([join(ROOT, 'tools', 'desktop-pack.mjs'), '--out', join(home, 'out')])
    bundle = join(home, 'out', 'motionpad-studio.mcpb')
  }
  mkdirSync(installed, { recursive: true })
  mkdirSync(games)
  node([MCPB, 'unpack', bundle, installed])
  manifest = JSON.parse(readFileSync(join(installed, 'manifest.json'), 'utf8'))
})

/** What the app makes of the manifest: its variables filled in, `node` replaced by the Node it brings. */
function start(settings) {
  const { command, args } = manifest.server.mcp_config
  const values = { __dirname: installed, ...Object.fromEntries(Object.entries(settings).map(([k, v]) => [`user_config.${k}`, v])) }
  const filled = args.map(a => a.replace(/\$\{([^}]+)\}/g, (_, name) => { assert.ok(name in values, `the app knows no ${name}`); return values[name] }))
  assert.equal(command, 'node')
  return { command: process.execPath, args: ['--import', pathToFileURL(join(ROOT, 'test', 'app-node.mjs')).href, ...filled] }
}

test('the bundle is the npm package with its dependencies and licences, and says what the server offers', async () => {
  const { version, license } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.deepEqual([manifest.version, manifest.license, manifest.compatibility.platforms, manifest.compatibility.runtimes.node], [version, license, ['darwin', 'win32'], '>=24.0.0'])
  assert.deepEqual(Object.entries(manifest.user_config).map(([name, { type, required }]) => [name, type, required]), [['games_folder', 'directory', true]])
  const [pack] = JSON.parse(spawnSync(windows ? 'npm.cmd' : 'npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', shell: windows }).stdout)
  const server = join(installed, 'server')
  const own = filesIn(server).filter(f => !f.startsWith('node_modules/'))
  assert.deepEqual(own, pack.files.map(f => f.path).sort(), 'the packing tool leaves some names out: none of ours may be one')
  for (const f of own) assert.ok(readFileSync(join(server, f)).equals(readFileSync(join(ROOT, f))), f)
  const lock = JSON.parse(readFileSync(join(ROOT, 'npm-shrinkwrap.json'), 'utf8')).packages
  const needed = Object.entries(lock).filter(([path, p]) => path !== '' && !p.dev && !p.optional)
  for (const [path, p] of needed) {
    const there = join(server, path)
    assert.equal(JSON.parse(readFileSync(join(there, 'package.json'), 'utf8')).version, p.version, path)
    assert.ok(readdirSync(there).some(f => /^(licen[cs]e|copying)/i.test(f)), `${path} has no licence text`)
  }
  assert.ok(!existsSync(join(server, 'node_modules', '@anthropic-ai')), 'the packing tool itself is not in it')
  assert.ok(statSync(bundle).size < 20 * 1024 * 1024, `${statSync(bundle).size} bytes`)
  const icon = readFileSync(join(installed, manifest.icon))
  assert.deepEqual([icon.toString('latin1', 1, 4), icon.readUInt32BE(16), icon.readUInt32BE(20)], ['PNG', 512, 512])
  assert.match(manifest.long_description, /collects nothing[^]*never uploads[^]*npm registry[^]*author key/)
})

test('started as the app starts it, it takes a game from nothing to a signed file', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const env = {
    // Not on Windows: Chrome does not start for a user folder without its AppData.
    ...(windows ? {} : { HOME: home }),
    PATH: windows ? join(process.env.SystemRoot, 'System32') : '/usr/bin:/bin:/usr/sbin:/sbin',
    ...apart(home),
  }
  requireTempKeyDirs(env)
  const transport = new StdioClientTransport({ ...start({ games_folder: games }), env, cwd: windows ? process.env.SystemRoot : '/', stderr: 'pipe' })
  let err = ''
  transport.stderr.setEncoding('utf8').on('data', (c) => { err += c })
  // It gives up on a call after 60 s, as the app does.
  const client = followRuns(new Client({ name: 'test', version: '0' }, { capabilities: {} }))
  await client.connect(transport)
  try {
    const { tools } = await client.listTools()
    assert.deepEqual(manifest.tools.map(t => t.name), tools.map(t => t.name))
    assert.equal(client.getServerVersion().version, manifest.version)
    await fromNothingToSignedFile(client, games, { home, stderr: () => err })
    assert.doesNotMatch(err, /REFUSED/, 'nothing tried to start the app, or a node, as a Node')
  } finally { await client.close() }
})
