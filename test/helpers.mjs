import { spawn, spawnSync } from 'node:child_process'
import http from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ABOVE_CEILING_BAND, MUSIC_BAND_NARROW, bandNoise, mix, wav16 } from './signals.mjs'

export const CLI = fileURLToPath(new URL('../src/cli/mpstudio.mjs', import.meta.url))

export function cleanProject({ extraJs = '', extraHtml = '', highAudio = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-cli-'))
  mkdirSync(join(dir, 'dist', 'assets'), { recursive: true })
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'clean', title: 'Clean', version: '0.1.0', entry: 'index.html', tags: ['arcade'], assets: { groups: { boot: ['assets/tone.wav'] } } }))
  writeFileSync(join(dir, 'dist', 'index.html'), `<!doctype html>\n<html><head><meta charset="utf-8"><title>c</title></head><body><script src="main.js"></script>${extraHtml}</body></html>`)
  writeFileSync(join(dir, 'dist', 'main.js'), `let state = 'start', score = 0
MotionPad.on('down', (e) => { if (state === 'start') state = 'play'; else score += e.cell })
window.__probe = () => ({ state, score })
MotionPad.assets.load('boot').then(() => MotionPad.ready())
${extraJs}`)
  const music = bandNoise({ seconds: 0.5, ...MUSIC_BAND_NARROW, rms: 0.1 })
  const tone = highAudio ? mix(music, bandNoise({ seconds: 0.5, ...ABOVE_CEILING_BAND, rms: 0.01, seed: 4 })) : music
  writeFileSync(join(dir, 'dist', 'assets', 'tone.wav'), wav16(tone))
  return dir
}

/** The command name as the tools print it here, for a regular expression. */
export const MP = process.platform === 'win32' ? 'mpstudio\\.cmd' : 'mpstudio'

// The child never sees an agent's or CI's markers, so a test run inside one still exercises the same paths.
const HOST_MARKERS = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CODEX_CI', 'CODEX_THREAD_ID', 'CI']
// MPSTUDIO_NO_OPEN keeps every test process from opening a browser window on the machine running it.
export const cleanEnv = (extra = {}) => {
  const env = { ...process.env }
  for (const name of HOST_MARKERS) delete env[name]
  return { ...env, MPSTUDIO_NO_OPEN: '1', ...extra }
}

/**
 * An environment in which "opening a browser" starts a program that fetches the page as a browser does and
 * runs nothing on it, so a test can have opened: true with no window. The system's own opener is not on
 * this PATH. Not on Windows, whose opener is named by its full path.
 */
export function blankBrowserEnv(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-opener-'))
  const code = "require('http').get(process.argv[1].split('#')[0], { headers: { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none' } }, (r) => r.resume())"
  for (const name of ['open', 'xdg-open']) writeFileSync(join(dir, name), `#!/bin/sh\nexec "${process.execPath}" -e "${code}" "$1"\n`, { mode: 0o755 })
  return { ...extra, MPSTUDIO_NO_OPEN: '', PATH: `${dir}:/bin` }
}

const underTemp = (path) => {
  const real = (p) => { try { return realpathSync(p) } catch { return resolve(p) } }
  const roots = [resolve(tmpdir()), real(tmpdir())]
  return [resolve(path), real(path)].some((p) => roots.some((root) => p.startsWith(root + sep)))
}

/**
 * Throws unless MPSTUDIO_KEY_DIR and MPSTUDIO_STATE_DIR are both set and under the OS temp folder, so a test
 * can never reach the author key in a person's own folder. With stateFromKey a missing MPSTUDIO_STATE_DIR is
 * accepted, because the history then lives beside the (temporary) key folder.
 */
export function requireTempKeyDirs(env, { stateFromKey = false } = {}) {
  for (const name of ['MPSTUDIO_KEY_DIR', 'MPSTUDIO_STATE_DIR']) {
    const value = env[name]
    if (!value && name === 'MPSTUDIO_STATE_DIR' && stateFromKey) continue
    if (!value) throw new Error(`${name} must be set to a temporary folder before a test runs this command`)
    if (!underTemp(value)) throw new Error(`${name} must be under the temporary folder, not ${value}`)
  }
}

const KEY_COMMANDS = new Set(['export', 'keygen', 'key'])

export const run = (args, env = {}, input, { cwd } = {}) => {
  const full = cleanEnv(env)
  if (KEY_COMMANDS.has(args[0])) requireTempKeyDirs(full, { stateFromKey: true })
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: full, input, cwd, timeout: 180000 })
}

const WINDOWS_CHROME = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean).map(base => join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'))
const chromePath = process.env.MPSTUDIO_BROWSER || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/opt/google/chrome/chrome', ...WINDOWS_CHROME].find(existsSync)
export const chrome = !!chromePath

/**
 * A browser that writes down each of its starts: { env, starts() (how many there were since the last call),
 * failAt(n) (the n-th start since then fails; 0 for none) }. Not on Windows, which starts no shell script as a program.
 */
export function countedBrowser() {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-counted-'))
  const [program, log, fail] = ['browser', 'starts', 'fail'].map(name => join(dir, name))
  writeFileSync(program, `#!/bin/sh\necho start >> "${log}"\n[ $(wc -l < "${log}") -eq $(cat "${fail}") ] && exit 1\nexec "${chromePath}" "$@"\n`, { mode: 0o755 })
  writeFileSync(log, '')
  writeFileSync(fail, '0')
  return { env: { MPSTUDIO_BROWSER: program }, failAt: (n) => writeFileSync(fail, String(n)), starts: () => { const n = readFileSync(log, 'utf8').split('\n').length - 1; writeFileSync(log, ''); return n } }
}

/** One raw request to a handoff server; headers are exactly the ones given (plus the Host of the server unless `host` is set). */
export function request(handoff, { method = 'GET', path = '/', headers = {}, body, host, token = false } = {}) {
  return new Promise((resolve, reject) => {
    const h = { host: host ?? `127.0.0.1:${handoff.port}`, ...headers }
    if (token) h['x-handoff-token'] = handoff.token
    const req = http.request({ host: '127.0.0.1', port: handoff.port, method, path, headers: h }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

/** A POST to /api/answer the way the page sends it. */
export const answer = (handoff, payload, extra = {}) => request(handoff, {
  method: 'POST',
  path: '/api/answer',
  token: true,
  headers: { 'content-type': 'application/json', origin: handoff.origin, ...extra },
  body: typeof payload === 'string' ? payload : JSON.stringify(payload),
})

/** A CLI process that keeps running: waitFor(pattern) resolves with the first stdout line that matches while it runs. */
export function spawnCli(args, env = {}) {
  const full = cleanEnv(env)
  if (KEY_COMMANDS.has(args[0])) requireTempKeyDirs(full, { stateFromKey: true })
  const child = spawn(process.execPath, [CLI, ...args], { env: full, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  const watchers = []
  child.stdout.setEncoding('utf8').on('data', (c) => { stdout += c; for (const w of [...watchers]) w() })
  child.stderr.setEncoding('utf8').on('data', (c) => { stderr += c })
  const exited = new Promise((ok) => child.on('close', (code) => ok(code)))
  return {
    child,
    exited,
    out: () => stdout,
    err: () => stderr,
    waitFor: (pattern, ms = 60000) => new Promise((ok, bad) => {
      const timer = setTimeout(() => bad(new Error(`no line matching ${pattern} in ${ms} ms; stdout so far: ${stdout}`)), ms)
      const look = () => {
        const line = stdout.split('\n').find((l) => pattern.test(l))
        if (line === undefined) return
        clearTimeout(timer)
        watchers.splice(watchers.indexOf(look), 1)
        ok(line)
      }
      watchers.push(look)
      look()
    }),
  }
}

/** The handle `request` and `answer` need, from a page address with the private code in its fragment. */
export function pageOf(url) {
  const u = new URL(url)
  return { port: Number(u.port), origin: u.origin, token: u.hash.slice(3) }
}

/**
 * A client whose callTool asks a long tool again until it has ended, as an agent does: on a busy
 * computer any of them may answer "working" first.
 */
export function followRuns(client) {
  const once = client.callTool.bind(client)
  client.callTool = async (params, ...rest) => {
    let r = await once(params, ...rest)
    while (r.structuredContent?.state === 'working') r = await once({ ...params, arguments: { ...params.arguments, run: r.structuredContent.run } }, ...rest)
    return r
  }
  return client
}

/**
 * A real MCP client on a stdio server process. The key and state folders must be temporary ones: the
 * server resolves the author key from its environment, and a missing variable would fall back to the
 * person's own folder. Returns { client, stderr(), close() }.
 */
export async function connectMcp({ args = [], env = {} } = {}) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
  const full = cleanEnv(env)
  requireTempKeyDirs(full)
  const bin = fileURLToPath(new URL('../src/mcp/bin.mjs', import.meta.url))
  const transport = new StdioClientTransport({ command: process.execPath, args: [bin, ...args], env: full, stderr: 'pipe' })
  const client = followRuns(new Client({ name: 'test', version: '0' }, { capabilities: {} }))
  let err = ''
  transport.stderr?.setEncoding('utf8').on('data', (c) => { err += c })
  await client.connect(transport)
  return { client, stderr: () => err, close: () => client.close() }
}
