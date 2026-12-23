// `mpstudio doctor`: what this computer has and lacks for making and checking a game. Read-only
// and offline: nothing is installed, written, fetched or run. It never starts a program: a tool
// is reported as found by looking at the file (a regular, executable file), and its version is
// not probed. The author key file is only stat-ed (existence and mode); its content is not read
// and neither it nor its place is reported. Backup status comes from the public sidecar alone.
// The settings files in which an agent keeps its MCP servers are read for one question, whether one of
// them starts Studio's server; nothing else in them is looked at or repeated.
// Versions are compared locally: the tool's own, the one the skills state, and the one a project's
// game.json records; nothing asks the network for a newer release.
import { accessSync, constants, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { authorKeyRecord, countLeftoverTemps, KEY_FILE, keyDir } from './authorkey.js'
import { checkerInfo } from './check.js'
import { SCHEMA_VERSION } from './findings.js'
import { rulesState } from './init.js'
import { PROJECT_FILE, VERSION } from './package.js'

const GODOT_LINE = '4.7'

const VERSION_PARTS = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

/** Orders two versions like 1.2.3 or 1.2.3-beta.1: negative, 0 or positive; null when either is not one. */
export function compareVersions(a, b) {
  const x = VERSION_PARTS.exec(String(a))
  const y = VERSION_PARTS.exec(String(b))
  if (!x || !y) return null
  for (let i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i])
  if (x[4] === y[4]) return 0
  if (x[4] === undefined) return 1
  if (y[4] === undefined) return -1
  return x[4] < y[4] ? -1 : 1
}

export const NPM_PACKAGE = 'motionpad-studio'
const UPDATE_TOOLS = `Update the tools: run \`npm install -g ${NPM_PACKAGE}@latest\` (installed from a release file: run the same \`npm install -g\` line again; in a clone of the Studio repository: \`git pull\` and \`npm ci\`).`
const UPDATE_SKILLS = 'Update the skills: Claude Code `claude plugin marketplace update motionpad-studio` then `claude plugin update motionpad-studio@motionpad-studio` and restart; Codex `codex plugin marketplace upgrade motionpad-studio`; skills read with `mpstudio skill` always match the tools, so updating the tools updates them.'
const SHOWN_VERSION = /^[0-9A-Za-z.+-]{1,40}$/
const shown = (v) => (SHOWN_VERSION.test(String(v)) ? String(v) : '(unreadable)')

function checkSkills(skillsVersion) {
  if (skillsVersion === undefined) return []
  const order = compareVersions(skillsVersion, VERSION)
  if (order === null) return [item('skills-version', 'warn', `the skills version given (${shown(skillsVersion)}) is not a version like 1.2.3`, 'Pass the version the entry skill motionpad-game states.')]
  if (order === 0) return [item('skills-version', 'ok', `skills ${VERSION}, the same as the tools`)]
  return order < 0
    ? [item('skills-version', 'warn', `the skills (${shown(skillsVersion)}) are older than the tools (${VERSION})`, UPDATE_SKILLS)]
    : [item('skills-version', 'warn', `the tools (${VERSION}) are older than the skills (${shown(skillsVersion)})`, UPDATE_TOOLS)]
}

function checkRules(projectDir) {
  const r = rulesState(projectDir)
  const init = 'Run `mpstudio init <dir>` (or `mpstudio upgrade <dir> --apply`): it rewrites only the part between the motionpad markers and adds the CLAUDE.md import.'
  if (r.state === 'current') return item('project-rules', 'ok', `the project's rules block in AGENTS.md is Studio ${VERSION}'s`)
  if (r.state === 'missing') return item('project-rules', 'warn', 'the project has no rules block in AGENTS.md, so an agent is not told to read the skills with `mpstudio skill`', init)
  if (r.state === 'outdated') return item('project-rules', 'warn', `the project's rules block${r.version ? ` (from Studio ${shown(r.version)})` : ''} is not this version's (${r.files.join(', ')})`, init)
  return item('project-rules', 'warn', 'init cannot read the project\'s rules files as they are (markers broken, or a link)', 'Run `mpstudio init <dir> --dry-run`: it says what is wrong and how to fix it.')
}

function checkProject(projectDir) {
  if (projectDir === undefined) return []
  return [...checkProjectKit(projectDir), checkRules(projectDir)]
}

function checkProjectKit(projectDir) {
  let config
  try {
    const path = join(projectDir, PROJECT_FILE)
    if (statSync(path).size > 1024 * 1024) throw new Error('too large')
    config = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return [item('project-kit', 'warn', `no readable ${PROJECT_FILE} in the project folder, so its kit version is unknown`, `Run doctor in a game project folder, or pass the folder: \`mpstudio doctor <dir>\`.`)]
  }
  const recorded = config?.studio?.version
  const plan = 'Run `mpstudio upgrade <dir>` and show the person the plan; only then run it with `--apply` (files the author changed are never overwritten).'
  if (typeof recorded !== 'string') return [item('project-kit', 'warn', 'the project has no kit record (made before Studio kept one), so its kit version is unknown', plan)]
  const order = compareVersions(recorded, VERSION)
  if (order === null) return [item('project-kit', 'warn', `the project's kit record names no version like 1.2.3 (${shown(recorded)})`, plan)]
  if (order === 0) return [item('project-kit', 'ok', `the project's kit files are from Studio ${VERSION}, the same as the tools`)]
  return order < 0
    ? [item('project-kit', 'warn', `the project's kit files are from Studio ${shown(recorded)}, older than the tools (${VERSION})`, plan)]
    : [item('project-kit', 'warn', `the project was made or upgraded with Studio ${shown(recorded)}, newer than these tools (${VERSION})`, UPDATE_TOOLS)]
}

const item = (id, status, message, next) => ({ id, status, message, ...(next && status !== 'ok' ? { next } : {}) })

function engineMinimum() {
  try {
    const engines = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).engines?.node ?? ''
    const m = />=\s*(\d+)/.exec(engines)
    return m ? Number(m[1]) : null
  } catch {
    return null
  }
}

const realOr = (p) => { try { return realpathSync(p) } catch { return resolve(p) } }
const isInside = (child, parent) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep)

function runnable(path) {
  try {
    if (!statSync(path).isFile()) return false
    accessSync(path, process.platform === 'win32' ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * An executable called `name` on the user's PATH: absolute entries only, none inside the current
 * folder. Returns the path or null.
 */
export function findOnPath(name, { env = process.env, cwd = process.cwd() } = {}) {
  const here = realOr(cwd)
  const names = process.platform === 'win32' ? [name, `${name}.exe`, `${name}.cmd`] : [name]
  for (const dir of (env.PATH ?? '').split(delimiter)) {
    if (!dir || !isAbsolute(dir)) continue
    if (isInside(realOr(dir), here)) continue
    for (const n of names) {
      const full = join(dir, n)
      if (runnable(full)) return full
    }
  }
  return null
}

function browserCandidates(env) {
  if (process.platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  if (process.platform === 'win32') {
    return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map(base => join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  }
  return ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']
}

function checkNode() {
  const need = engineMinimum()
  const have = process.versions.node
  if (need !== null && Number(have.split('.')[0]) < need) return item('node', 'fail', `Node ${have} is older than the required ${need}`, `Install Node ${need} or newer from nodejs.org, then run mpstudio again.`)
  return item('node', 'ok', `Node ${have}${need !== null ? ` (needs ${need} or newer)` : ''}`)
}

function checkBrowser(env) {
  if (env.MPSTUDIO_BROWSER) {
    const given = env.MPSTUDIO_BROWSER
    if (!isAbsolute(given)) return item('browser', 'fail', 'MPSTUDIO_BROWSER is not an absolute path', 'Set MPSTUDIO_BROWSER to the full path of a Chrome or Chromium executable, or unset it.')
    return runnable(given)
      ? item('browser', 'ok', 'the browser named by MPSTUDIO_BROWSER exists (found, not started)')
      : item('browser', 'fail', 'MPSTUDIO_BROWSER points to a file that does not exist or cannot be run', 'Install Google Chrome and unset MPSTUDIO_BROWSER, or set it to the full path of a Chrome or Chromium executable.')
  }
  return browserCandidates(env).some(runnable)
    ? item('browser', 'ok', 'Google Chrome found (not started)')
    : item('browser', 'fail', 'no Google Chrome found, and MPSTUDIO_BROWSER is not set', 'Install Google Chrome, or set MPSTUDIO_BROWSER to the full path of a Chrome or Chromium executable; check and playtest need one.')
}

function templatesFolder(env) {
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Godot', 'export_templates')
  if (process.platform === 'win32') return join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Godot', 'export_templates')
  return join(env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'godot', 'export_templates')
}

const NOT_PROBED = 'version not probed (doctor never runs programs)'

function checkGodot(env, cwd) {
  const fromEnv = env.MPSTUDIO_GODOT
  let path = null
  if (fromEnv) path = isAbsolute(fromEnv) && runnable(fromEnv) ? fromEnv : null
  else path = findOnPath('godot', { env, cwd })
  const missingNext = `Only the godot kit needs it: install Godot ${GODOT_LINE} with its web export templates and put it on the PATH, or set MPSTUDIO_GODOT to its full path.`
  if (!path) {
    const why = fromEnv ? 'MPSTUDIO_GODOT does not name an existing absolute path to an executable file' : 'Godot not found on the PATH'
    return [item('godot', 'warn', why, missingNext), item('godot-templates', 'warn', 'not probed: no Godot', missingNext)]
  }
  const names = templateVersions(env)
  const ready = names.filter(n => hasWebTemplate(env, n))
  return [
    item('godot', 'ok', `Godot found ${fromEnv ? 'at MPSTUDIO_GODOT' : 'on the PATH'} (an executable file; ${NOT_PROBED}; the tested line is ${GODOT_LINE}, check which one it is yourself)`),
    ready.length
      ? item('godot-templates', 'ok', `web export templates installed for ${ready.join(', ')} (found by listing the folder; whether one matches your Godot is not checked)`)
      : item('godot-templates', 'warn', `no web export templates for the ${GODOT_LINE} line found in the templates folder`, `In Godot choose Editor, Manage Export Templates and download the templates for ${GODOT_LINE}.`),
  ]
}

const TEMPLATE_NAME = /^[0-9A-Za-z._-]{1,40}$/

function templateVersions(env) {
  try {
    return readdirSync(templatesFolder(env)).filter(n => TEMPLATE_NAME.test(n) && (n === GODOT_LINE || n.startsWith(`${GODOT_LINE}.`)))
  } catch {
    return []
  }
}

function hasWebTemplate(env, name) {
  const folder = join(templatesFolder(env), name)
  return existsSync(join(folder, 'web_release.zip')) || existsSync(join(folder, 'web_nothreads_release.zip'))
}

function checkFfmpeg(env, cwd) {
  const path = findOnPath('ffmpeg', { env, cwd })
  if (!path) return item('ffmpeg', 'warn', 'ffmpeg not found on the PATH', 'Optional: install ffmpeg if the game needs sound converted to m4a.')
  return item('ffmpeg', 'ok', `ffmpeg found on the PATH (${NOT_PROBED})`)
}

function checkOnPath(env, cwd) {
  const found = findOnPath('mpstudio', { env, cwd })
  if (found && process.platform === 'win32' && existsSync(join(dirname(found), 'mpstudio.ps1'))) {
    return item('on-path', 'ok', 'mpstudio is on the PATH; in PowerShell type `mpstudio.cmd`, because PowerShell picks the mpstudio.ps1 shim first and Windows blocks scripts unless they were allowed')
  }
  return found
    ? item('on-path', 'ok', 'mpstudio is on the PATH')
    : item('on-path', 'warn', 'mpstudio is not on the PATH, so the short command will not be found', `Install it with \`npm install -g ${NPM_PACKAGE}\`. In a clone of the Studio repository: run \`npm link\` there, or call it as \`node <Studio folder>/src/cli/mpstudio.mjs\`.`)
}

const MAX_SETTINGS_BYTES = 16 * 1024 * 1024
// Studio's server as an entry starts it: the mpstudio-mcp command, its file, or `mpstudio mcp`.
const startsServer = (words) => words.some(w => /(^|[\\/])mpstudio-mcp(\.cmd)?$|[\\/]src[\\/]mcp[\\/]bin\.mjs$/.test(w)) || (words.some(w => /(^|[\\/])mpstudio(\.cmd|\.mjs)?$/.test(w)) && words.includes('mcp'))
const wordsOf = (entry) => [entry?.command, ...(Array.isArray(entry?.args) ? entry.args : [])].filter(w => typeof w === 'string')

function readSettings(path) {
  try {
    const st = statSync(path)
    return st.isFile() && st.size <= MAX_SETTINGS_BYTES ? readFileSync(path, 'utf8') : ''
  } catch {
    return ''
  }
}

function jsonConnects(path, folders = []) {
  let config
  try { config = JSON.parse(readSettings(path)) } catch { return false }
  const lists = [config?.mcpServers, ...folders.map(f => config?.projects?.[f]?.mcpServers)]
  return lists.some(list => list !== null && typeof list === 'object' && Object.values(list).some(entry => startsServer(wordsOf(entry))))
}

// Enough TOML for this: the quoted words of the lines of every [mcp_servers...] table.
function tomlConnects(path) {
  return readSettings(path).split(/^\s*\[/m).filter(t => /^\s*mcp_servers\b/.test(t))
    .some(t => startsServer(t.split(/\r?\n/).slice(1).filter(l => !/^\s*#/.test(l)).flatMap(l => [...l.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map(m => (m[2] ?? m[1]).replaceAll('\\\\', '\\')))))
}

function desktopSettings(env) {
  const folder = process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'Claude')
    : process.platform === 'win32' ? join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Claude')
      : join(env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'Claude')
  return join(folder, 'claude_desktop_config.json')
}

function checkMcp(env, folder, connected) {
  if (connected) return item('mcp-server', 'ok', 'this answer came through Studio\'s MCP server, so an agent is connected to it')
  // Claude Code writes a project's folder with forward slashes on Windows too.
  const names = [...new Set([folder, realOr(folder)].flatMap(f => [f, f.replaceAll('\\', '/')]))]
  const found = [
    [jsonConnects(join(folder, '.mcp.json')), 'this folder\'s .mcp.json'],
    [tomlConnects(join(folder, '.codex', 'config.toml')), 'this folder\'s .codex/config.toml'],
    [jsonConnects(join(env.CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json'), names), 'Claude Code\'s settings'],
    [tomlConnects(join(env.CODEX_HOME ?? join(homedir(), '.codex'), 'config.toml')), 'Codex\'s settings'],
    [jsonConnects(desktopSettings(env)), 'the Claude desktop app\'s settings'],
  ].filter(([yes]) => yes).map(([, where]) => where)
  if (found.length) return item('mcp-server', 'ok', `an entry that starts Studio's MCP server is in ${found.join(' and ')} (found, not started)`)
  return item('mcp-server', 'warn', 'nothing doctor can see gives an agent Studio\'s tools (its MCP server): no entry in this folder, nor in this user\'s settings of Claude Code, Codex or the Claude desktop app. A plugin or another app is not visible from here', 'An agent that runs commands on this computer does the same work with the mpstudio commands. One that cannot needs the server: `mpstudio init . --mcp` in the game folder for Claude Code and Codex; for the Claude desktop app see `mpstudio skill motionpad-game no-shell.md`.')
}

async function checkKey(keyFolder) {
  const dir = keyDir(keyFolder)
  const file = join(dir, KEY_FILE)
  let st
  const temps = await countLeftoverTemps(dir)
  const tempItem = temps > 0 ? [item('author-key-temp', 'warn', `${temps} leftover temporary file(s) in the key folder (names ending in .tmp); they can hold a copy of a key`, 'Ask the person to look in the key folder (`mpstudio key show` names it) and delete the .tmp files there.')] : []
  try {
    st = lstatSync(file)
  } catch {
    return [item('author-key', 'warn', 'no author key yet', 'Only needed for export: `mpstudio export` creates one without a passphrase, or run `mpstudio keygen`; tell the person to back it up afterwards: `mpstudio key backup` (or the key_backup tool) opens a page for it.'), item('author-key-backup', 'ok', 'no key to back up'), ...tempItem]
  }
  const mode = !st.isFile()
    ? item('author-key', 'warn', 'something is at the author key place but it is not a regular file', 'Ask the person to look at the key folder; `mpstudio key show` says more.')
    : process.platform === 'win32'
      ? item('author-key', 'ok', 'an author key file exists (file permissions not checked on this system: unknown)')
      : (st.mode & 0o077) === 0
          ? item('author-key', 'ok', 'an author key file exists and only its owner can read it (its content was not read)')
          : item('author-key', 'warn', 'an author key file exists but other users can read it', 'Ask the person to restrict the key file to its owner (mode 600).')
  const rec = await authorKeyRecord(dir)
  const b = !rec.fingerprint ? item('author-key-backup', 'ok', 'backup status: unknown (no valid status record next to the key)')
    : rec.backupKnown === false ? item('author-key-backup', 'ok', 'backup status: unknown (the status record was not taken from the key by this version of Studio; it is trusted again after the next export or signing)')
    : rec.backup ? item('author-key-backup', 'ok', 'a backup of this key was written and verified at the time the record says (Studio cannot tell whether that file still exists)')
      : item('author-key-backup', 'warn', 'the status record shows no backup of this key; a lost key cannot be replaced', 'Ask the person to back up the key: `mpstudio key backup` (or the key_backup tool) opens a page for it.')
  return [mode, b, ...tempItem]
}

async function checkWritable(cwd) {
  try {
    await access(cwd, constants.W_OK)
    return item('writable', 'ok', 'the current folder is writable')
  } catch {
    return item('writable', 'fail', 'the current folder is not writable', 'Run the command in a folder you can write to (create, build and check write there).')
  }
}

/**
 * Runs every probe. Options are for tests: env, cwd, keyFolder. skillsVersion (the version the
 * entry skill states) and projectDir add a comparison of the skills and of the project's kit
 * record with this tool's version. overMcp: the server itself asks. Returns
 * { schemaVersion, ok, command, items: [{ id, status: ok|warn|fail, message, next? }], checker }.
 */
export async function runDoctor({ env = process.env, cwd = process.cwd(), keyFolder, skillsVersion, projectDir, overMcp = false } = {}) {
  const items = [item('studio-version', 'ok', `mpstudio ${VERSION}`), ...checkSkills(skillsVersion), ...checkProject(projectDir), checkNode(), checkBrowser(env), ...checkGodot(env, cwd), checkFfmpeg(env, cwd), checkOnPath(env, cwd), checkMcp(env, resolve(projectDir ?? cwd), overMcp), ...(await checkKey(keyFolder)), await checkWritable(cwd)]
  return { schemaVersion: SCHEMA_VERSION, ok: !items.some(i => i.status === 'fail'), command: 'doctor', items, checker: checkerInfo() }
}

export function doctorLines(result) {
  const lines = []
  for (const i of result.items) {
    lines.push(`[${i.status}] ${i.id}: ${i.message}`)
    if (i.next) lines.push(`        next: ${i.next}`)
  }
  const fails = result.items.filter(i => i.status === 'fail').length
  const warns = result.items.filter(i => i.status === 'warn').length
  lines.push(fails ? `${fails} problem(s) to fix before check and playtest can run` : warns ? `ready; ${warns} optional item(s) above` : 'ready')
  return lines
}
