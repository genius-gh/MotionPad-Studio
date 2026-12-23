// The entry docs/mcp.md gives for the ChatGPT desktop app: the package installed globally with npm,
// into a folder with a space and Chinese characters, and the server started by the documented command
// and arguments, without a shell, through a real MCP client. The app's own engine is not used here.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { apart, fromNothingToSignedFile } from './desktop-game.mjs'
import { chrome, followRuns, requireTempKeyDirs } from './helpers.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const windows = process.platform === 'win32'

function documented() {
  const text = readFileSync(join(ROOT, 'docs', 'mcp.md'), 'utf8').split('### ChatGPT')[1].split('\n## ')[0]
  const toml = /```toml\n\[mcp_servers\.motionpad-studio\]\ncommand = "([^"]+)"\nargs = \["([^"]+)", '([^']+)'\]\ntool_timeout_sec = (\d+)\n```/.exec(text)
  assert.ok(toml, 'docs/mcp.md has the entry as the app\'s settings file takes it')
  const [, command, option, folder, limit] = toml
  assert.ok(text.includes(`| Command | \`${command}\` |`) && text.includes(`\`${option}\` and the full path of your games folder, for example \`${folder}\``), 'the settings page and the file get the same values')
  assert.ok(Number(limit) >= 60)
  assert.match(text, /`npm install -g motionpad-studio`/)
  return { command, option }
}

test('installed and started as the page says, it takes a game from nothing to a signed file', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const { command, option } = documented()
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'mpstudio-entry-')))
  const games = join(home, '我的 遊戲')
  const prefix = join(home, '我的 工具')
  for (const dir of [games, prefix]) mkdirSync(dir)
  const packed = spawnSync(process.execPath, [join(ROOT, 'tools', 'release-pack.mjs'), '--out', home], { encoding: 'utf8' })
  assert.equal(packed.status, 0, packed.stdout + packed.stderr)
  const installed = spawnSync(windows ? 'npm.cmd' : 'npm', ['install', '-g', 'motionpad-studio.tgz', '--no-audit', '--no-fund'], { cwd: home, encoding: 'utf8', shell: windows, env: { ...process.env, npm_config_prefix: prefix } })
  assert.equal(installed.status, 0, installed.stdout + installed.stderr)

  const env = { ...apart(home), PATH: [windows ? prefix : join(prefix, 'bin'), dirname(process.execPath), ...(windows ? [join(process.env.SystemRoot, 'System32')] : ['/usr/bin', '/bin'])].join(delimiter) }
  requireTempKeyDirs(env)
  const transport = new StdioClientTransport({ command, args: [option, games], env, cwd: home, stderr: 'pipe' })
  let err = ''
  transport.stderr.setEncoding('utf8').on('data', (c) => { err += c })
  const client = followRuns(new Client({ name: 'test', version: '0' }, { capabilities: {} }))
  await client.connect(transport)
  try {
    await fromNothingToSignedFile(client, games, { home, stderr: () => err })
  } finally { await client.close() }
})
