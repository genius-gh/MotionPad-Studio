// The page for an AI that cannot run commands on the person's computer
// (skills/motionpad-game/references/no-shell.md): it is reachable, its server entries start Studio's
// server the way an app starts one, without a shell, and its scripts keep the rules the page states.
// no-shell-scripts.test.mjs (full tier, Windows) runs the scripts. Also doctor's line about the server.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runDoctor } from '../src/core/doctor.js'
import { initProject, MCP_ENTRY } from '../src/core/init.js'
import { cleanEnv, connectMcp } from './helpers.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const PAGE = 'skills/motionpad-game/references/no-shell.md'
const URL_ON_GITHUB = `https://github.com/genius-gh/MotionPad-Studio/blob/main/${PAGE}`
const windows = process.platform === 'win32'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-noshell-${name}-`))
const BIN = join(ROOT, 'src', 'mcp', 'bin.mjs')

const blocks = (text, info) => [...text.matchAll(/^```(\S+) (\S+)\n([\s\S]*?)^```$/gm)].filter((m) => m[1] === info).map((m) => ({ name: m[2], text: m[3] }))
const scripts = blocks(read(PAGE), 'bat')
const entries = blocks(read(PAGE), 'json')

test('the entry skill, the four READMEs and docs/mcp.md lead to the page', () => {
  assert.match(read('skills/motionpad-game/SKILL.md'), /mpstudio skill motionpad-game no-shell\.md/)
  assert.ok(read('skills/motionpad-game/SKILL.md').includes(URL_ON_GITHUB), 'an AI without a shell cannot run `mpstudio skill`')
  for (const file of ['README.md', '.github/README.zh-Hant.md', '.github/README.zh-Hans.md', '.github/README.ja.md', 'docs/mcp.md']) assert.ok(read(file).includes('no-shell.md'), file)
})

test('the scripts keep the page\'s own rules', () => {
  assert.deepEqual(scripts.map((s) => s.name), ['1-check.cmd', '2-preview.cmd', '3-export.cmd'])
  for (const { name, text } of scripts) {
    assert.ok(/^[\x20-\x7e\n]*$/.test(text), `${name}: plain letters only`)
    assert.ok(text.includes('cd /d "%~dp0"\n'), name)
    assert.doesNotMatch(text, /[A-Za-z]:\\|^\s*(goto|:[a-z])|powershell|key (backup|protect|export|import)/im, name)
    for (const line of text.split('\n').filter((l) => l.includes('mpstudio') && !/^(echo|where)/.test(l))) assert.match(line, /^call mpstudio\.cmd |^start "" \/b cmd \/c "mpstudio\.cmd /, `${name}: ${line}`)
    for (const line of text.split('\n').filter((l) => /^call .*\.log/.test(l))) assert.match(line, /< nul$/, `${name}: ${line}`)
  }
})

/** An MCP client's transport that starts the server with the system's own process call, no shell and no search for .cmd files. */
function plainSpawn({ command, args, env, cwd }) {
  let child
  let pending = ''
  const transport = {
    async start() {
      await new Promise((ok, bad) => {
        child = spawn(command, args, { env, cwd, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
        child.once('spawn', ok)
        child.once('error', bad)
        child.stdout.setEncoding('utf8').on('data', (c) => {
          pending += c
          for (let at; (at = pending.indexOf('\n')) >= 0; pending = pending.slice(at + 1)) transport.onmessage?.(JSON.parse(pending.slice(0, at)))
        })
        child.once('close', () => transport.onclose?.())
      })
    },
    async send(message) { child.stdin.write(`${JSON.stringify(message)}\n`) },
    async close() {
      if (child?.pid === undefined || child.exitCode !== null || child.signalCode !== null) return
      const gone = new Promise((ok) => { child.once('exit', ok) })
      child.stdin.end()
      const late = setTimeout(() => child.kill(), 5000)
      await gone
      clearTimeout(late)
    },
  }
  return transport
}

/** A folder with the commands as npm puts them on the PATH, under a name with a space and Chinese characters. */
function installed() {
  const dir = join(temp('path'), '工具 夾')
  mkdirSync(dir)
  if (windows) writeFileSync(join(dir, 'mpstudio-mcp.cmd'), `@ECHO off\r\n"${process.execPath}" "${BIN}" %*\r\n`)
  else writeFileSync(join(dir, 'mpstudio-mcp'), `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`, { mode: 0o755 })
  return dir
}

const envWith = (dir) => {
  const env = cleanEnv({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
  const name = Object.keys(env).find((k) => k.toUpperCase() === 'PATH')
  return { ...env, [name]: `${dir}${delimiter}${env[name]}` }
}

async function creates(transport, game) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const client = new Client({ name: 'test', version: '0' }, { capabilities: {} })
  try {
    await client.connect(transport)
    const r = await client.callTool({ name: 'create', arguments: { projectDir: game, kit: 'webgl-2d' } })
    assert.ok(!r.isError, r.content[0].text)
    assert.match(readFileSync(join(game, 'game.json'), 'utf8'), /"webgl-2d"/)
  } finally {
    await client.close()
    // A server that never answered was never the client's to close, and would keep this process from ending.
    await transport.close()
  }
}

test('the entry for this system starts the server without a shell, for a games folder with a space and Chinese characters', { timeout: 180000 }, async () => {
  const games = join(temp('games'), '我的 遊戲')
  mkdirSync(games)
  const { 'motionpad-studio': entry } = JSON.parse(entries.find((e) => e.name === (windows ? 'windows' : 'macos')).text).mcpServers
  assert.equal(entry.args.at(-2), '--root')
  // The names the page asks the person to fill in.
  const args = [...entry.args.slice(0, -1), games].map((a) => (a.endsWith('/src/mcp/bin.mjs') ? BIN : a))
  const command = entry.command.endsWith('/node') ? process.execPath : entry.command
  // An app that is not started from a terminal has the system's PATH only; on Windows it has the person's.
  const env = windows ? envWith(installed()) : { ...envWith(temp('none')), PATH: '/usr/bin:/bin' }
  await creates(plainSpawn({ command, args, env }), join(games, 'one'))
})

test('the entry init --mcp writes starts the server in a client that looks for .cmd files itself, as Claude Code and Codex do', { timeout: 180000 }, async () => {
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
  const dir = join(temp('init'), '遊戲 資料夾')
  mkdirSync(dir)
  await initProject({ dir, mcp: true })
  const { 'motionpad-studio': entry } = JSON.parse(readFileSync(join(dir, '.mcp.json'), 'utf8')).mcpServers
  assert.deepEqual(entry, MCP_ENTRY)
  await creates(new StdioClientTransport({ command: entry.command, args: entry.args, cwd: dir, env: envWith(installed()), stderr: 'ignore' }), join(dir, 'two'))
})

test('doctor says when nothing it can see starts the server, and where an entry is', async () => {
  const home = temp('home')
  const folder = temp('folder')
  const env = { PATH: '', CLAUDE_CONFIG_DIR: home, CODEX_HOME: home, APPDATA: home, XDG_CONFIG_HOME: home, HOME: home, USERPROFILE: home }
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  Object.assign(process.env, { HOME: home, USERPROFILE: home })
  const line = async (more = {}) => (await runDoctor({ env, cwd: folder, keyFolder: join(home, 'k'), ...more })).items.find((i) => i.id === 'mcp-server')
  try {
    const none = await line()
    assert.equal(none.status, 'warn')
    assert.match(none.message, /nothing doctor can see gives an agent Studio's tools.*not visible from here/)
    assert.match(none.next, /init \. --mcp.*no-shell\.md/)
    assert.equal((await line({ overMcp: true })).status, 'ok')

    // Another server, a text that only mentions Studio and a broken file are not entries; nothing in them is repeated.
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ history: ['mpstudio-mcp'], mcpServers: { notes: { command: 'notes', args: ['motionpad-studio'], env: { TOKEN: 'sentinel-token' } } } }))
    writeFileSync(join(folder, '.mcp.json'), '{ broken')
    writeFileSync(join(home, 'config.toml'), '# [mcp_servers.motionpad-studio]\n[mcp_servers.notes]\ncommand = "notes"\n# command = "mpstudio-mcp"\n')
    const still = await line()
    assert.equal(still.status, 'warn')
    assert.ok(!JSON.stringify(still).includes('sentinel'))

    writeFileSync(join(home, 'config.toml'), "[mcp_servers.studio]\ncommand = 'mpstudio-mcp'\nargs = [\"--root\", \".\"]\n")
    assert.match((await line()).message, /is in Codex's settings \(found, not started\)/)
    const desktop = process.platform === 'darwin' ? join(home, 'Library', 'Application Support', 'Claude') : join(home, 'Claude')
    mkdirSync(desktop, { recursive: true })
    for (const { text } of entries) {
      writeFileSync(join(desktop, 'claude_desktop_config.json'), text)
      assert.match((await line()).message, /the Claude desktop app's settings/)
    }
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [folder.replaceAll('\\', '/')]: { mcpServers: { s: { command: 'mpstudio.cmd', args: ['mcp'] } } } } }))
    assert.match((await line()).message, /Claude Code's settings/)
    await initProject({ dir: temp('other'), mcp: true })
    writeFileSync(join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { any: MCP_ENTRY } }))
    assert.match((await line()).message, /this folder's \.mcp\.json/)
  } finally {
    for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
})

test('over MCP doctor does not tell a connected agent that it is not connected', { timeout: 180000 }, async () => {
  const mcp = await connectMcp({ env: { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') } })
  try {
    const r = await mcp.client.callTool({ name: 'doctor', arguments: { projectDir: temp('any') } })
    assert.match(r.content[0].text, /\[ok\] mcp-server: this answer came through Studio's MCP server/)
  } finally { await mcp.close() }
})
