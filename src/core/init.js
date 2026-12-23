// `mpstudio init`: connects a folder to Studio. It writes a rules block between two markers in
// AGENTS.md (read by Codex and most agents), a CLAUDE.md block that imports AGENTS.md (Claude Code
// reads CLAUDE.md), and with `mcp` the project-level MCP entries for Claude Code and Codex. Only
// what lies between the markers, or the one server entry it adds, is ever Studio's: the rest of
// each file is the person's and is kept byte for byte.
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { mkdir, readdir, rm, rmdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { StudioError } from './findings.js'
import { VERSION } from './package.js'

export const SERVER_NAME = 'motionpad-studio'
// The same entry the plugin ships, so both ways of connecting start the server alike.
export const MCP_ENTRY = JSON.parse(readFileSync(new URL('../../plugin/.mcp.json', import.meta.url), 'utf8')).mcpServers[SERVER_NAME]

const BEGIN = /<!-- motionpad:begin\b([^>]*)-->/g
const END = /<!-- motionpad:end\s*-->/g

const RULES = [
  '## MotionPad mat game',
  '',
  'This folder holds a floor-mat game made with MotionPad Studio. Read a skill with the command, never by path: `mpstudio skill <name>` (`mpstudio skill` lists them; in Windows PowerShell type `mpstudio.cmd`).',
  '',
  '| When | Read first |',
  '|---|---|',
  '| Making a new game, continuing one, or unsure what is next | `motionpad-game` |',
  '| This folder holds a game that was not made with Studio | `adapt-game` |',
  '| Designing play, players, the mat layout | `mat-game-design` |',
  '| The person says it is ugly, or wants a certain feeling | `game-look` |',
  '| `check` or `playtest` fails | `playtest-and-check` |',
  '| Sound is refused | `game-audio` |',
  '| Exporting, signing, getting the game onto a phone | `export-game` |',
  '',
  '- At the start of a session run `mpstudio doctor` to compare the versions of the tools, the skills and the project.',
  '- When a person is needed, Studio opens a page and prints `waiting-for-person`: tell the person what it asks and wait. Never ask for or handle a passphrase.',
  '- Studio never uploads; the person publishes the game.',
]

const begin = (what) => `<!-- motionpad:begin ${VERSION} (${what}) -->`
const END_LINE = '<!-- motionpad:end -->'
const rulesBlock = (eol) => [begin('managed by mpstudio init; edit outside these lines'), ...RULES, END_LINE].join(eol)
const claudeBlock = (eol) => [begin('managed by mpstudio init'), '@AGENTS.md', END_LINE].join(eol)
const codexTable = (eol) => [`[mcp_servers.${SERVER_NAME}]`, `command = ${JSON.stringify(MCP_ENTRY.command)}`, `args = ${JSON.stringify(MCP_ENTRY.args).replaceAll('","', '", "')}`, ''].join(eol)

const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n')

/**
 * Where the block sits in a text: { start, end, version } or null when there is none. Anything but
 * one begin marker followed by one end marker is refused: init does not guess which part is whose.
 */
export function findBlock(text, file) {
  const begins = [...text.matchAll(BEGIN)]
  const ends = [...text.matchAll(END)]
  if (!begins.length && !ends.length) return null
  if (begins.length === 1 && ends.length === 1 && begins[0].index < ends[0].index) {
    return { start: begins[0].index, end: ends[0].index + ends[0][0].length, version: begins[0][1].trim().split(/\s/)[0] || null }
  }
  throw new StudioError(`${file} has ${begins.length} motionpad:begin and ${ends.length} motionpad:end marker(s)${begins.length === 1 && ends.length === 1 ? ', the end before the begin' : ''}; init changes nothing until there is exactly one of each, in that order`, 'E_INIT_MARKERS', `Open ${file}, keep one "<!-- motionpad:begin" line and one "<!-- motionpad:end -->" line after it (or delete both and what is between them), then run mpstudio init again.`)
}

/** The text with the block put in: replaced between the markers, or added at the end after a blank line. */
function withBlock(text, block) {
  const at = findBlock(text.text, text.file)
  if (at) return text.text.slice(0, at.start) + block + text.text.slice(at.end)
  if (text.text === '') return block + text.eol
  return text.text + (text.text.endsWith('\n') ? text.eol : text.eol + text.eol) + block + text.eol
}

/**
 * A file's text without Studio's block, for comparing the rest of it with the kit's copy. A file
 * whose markers init would refuse is returned as it is, so it never compares equal by accident.
 */
export function stripBlock(raw) {
  try {
    return withoutBlock({ text: raw, file: '' })
  } catch {
    return raw
  }
}

/**
 * Whether a folder has this version's rules: { state, version?, message? } where state is
 * current (init would change nothing in AGENTS.md or CLAUDE.md), missing (AGENTS.md has no block),
 * outdated (it has one init would rewrite, or CLAUDE.md lacks the import) or broken (init refuses
 * the folder; message says why). Reads only.
 */
export function rulesState(dir) {
  let agents = null
  try { agents = readFileSync(join(resolve(dir), 'AGENTS.md'), 'utf8') } catch { /* none yet */ }
  let at = null
  try {
    if (agents !== null) at = findBlock(agents, 'AGENTS.md')
    const plan = initPlan({ dir })
    if (!at) return { state: 'missing' }
    const changed = plan.files.filter(f => f.action !== 'unchanged' && f.action !== 'skip').map(f => f.path)
    return { state: changed.length ? 'outdated' : 'current', version: at.version, ...(changed.length ? { files: changed } : {}) }
  } catch (e) {
    return { state: 'broken', ...(at ? { version: at.version } : {}), message: e.message }
  }
}

/** The text with the block and the blank line init put before it taken out. */
function withoutBlock(text) {
  const at = findBlock(text.text, text.file)
  if (!at) return text.text
  let before = text.text.slice(0, at.start)
  let after = text.text.slice(at.end).replace(/^\r?\n/, '')
  if (after === '') before = before.replace(/(\r?\n)\r?\n$/, '$1')
  return before + after
}

function inspect(path, file) {
  let st
  try { st = lstatSync(path) } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  if (st.isSymbolicLink()) return { link: true }
  if (!st.isFile()) throw new StudioError(`${file} is not a regular file`, 'E_INIT_FILE', `Move ${file} aside, then run mpstudio init again.`)
  const raw = readFileSync(path, 'utf8')
  return { link: false, text: raw, eol: eolOf(raw), file }
}

const refuseLink = (file) => new StudioError(`${file} is a symbolic link; init does not write through links`, 'E_INIT_LINK', `Replace the link with a regular file, or add the block to the file it points to by hand (mpstudio init --dry-run prints it).`)

function codexUnsafe(text) {
  // A server table init can append only when no other form of mcp_servers could already define it.
  return /^\s*\[\s*mcp_servers\s*\]/m.test(text) || /^\s*mcp_servers\s*[.=]/m.test(text) || /^\s*\[\[\s*mcp_servers/m.test(text)
}
const codexHasServer = (text) => new RegExp(`^\\s*\\[\\s*mcp_servers\\s*\\.\\s*(?:"${SERVER_NAME}"|'${SERVER_NAME}'|${SERVER_NAME})\\s*\\]`, 'm').test(text)

/**
 * Works out every change first and throws before anything is written when one file cannot be
 * changed safely. Returns { dir, files: [{ path, action, note?, content? }] } where action is
 * create, update, unchanged, skip, remove (text taken out) or delete (the file held only Studio's part).
 */
export function initPlan({ dir = '.', mcp = false, remove = false } = {}) {
  const root = resolve(dir)
  let st
  try { st = statSync(root) } catch { st = null }
  if (!st?.isDirectory()) throw new StudioError(`${root} is not a folder`, 'E_ARGS', 'Create the folder first, or pass the folder that holds the game.')
  const files = []
  const add = (path, action, extra = {}) => files.push({ path, action, ...extra })

  const agents = inspect(join(root, 'AGENTS.md'), 'AGENTS.md')
  if (agents?.link) throw refuseLink('AGENTS.md')
  const claudePath = join(root, 'CLAUDE.md')
  const claude = inspect(claudePath, 'CLAUDE.md')
  const claudeIsAgents = claude?.link && agents && realpathSync(claudePath) === realpathSync(join(root, 'AGENTS.md'))
  if (claude?.link && !claudeIsAgents) throw refuseLink('CLAUDE.md')
  if (agents) findBlock(agents.text, 'AGENTS.md')
  if (claude && !claude.link) findBlock(claude.text, 'CLAUDE.md')

  const markdown = (name, current, block) => {
    if (remove) {
      if (!current || !findBlock(current.text, name)) return add(name, 'unchanged')
      const next = withoutBlock(current)
      return next.trim() === '' ? add(name, 'delete') : add(name, 'remove', { content: next })
    }
    if (!current) return add(name, 'create', { content: withBlock({ text: '', eol: '\n', file: name }, block('\n')) })
    const next = withBlock(current, block(current.eol))
    add(name, next === current.text ? 'unchanged' : 'update', next === current.text ? {} : { content: next })
  }
  markdown('AGENTS.md', agents, rulesBlock)
  if (claudeIsAgents) add('CLAUDE.md', 'skip', { note: 'CLAUDE.md is a link to AGENTS.md, which has the rules' })
  else if (!remove && claude && !findBlock(claude.text, 'CLAUDE.md') && /^@AGENTS\.md\s*$/m.test(claude.text)) add('CLAUDE.md', 'skip', { note: 'CLAUDE.md already imports AGENTS.md' })
  else markdown('CLAUDE.md', claude, claudeBlock)

  // The MCP entries: written with mcp, taken out by remove whether or not mcp is given.
  if (!mcp && !remove) return { dir: root, files }
  const mcpJson = inspect(join(root, '.mcp.json'), '.mcp.json')
  if (mcpJson?.link) throw refuseLink('.mcp.json')
  let config = null
  if (mcpJson) {
    try { config = JSON.parse(mcpJson.text) } catch { throw new StudioError('.mcp.json is not valid JSON; init changes nothing', 'E_INIT_MCP_CONFIG', 'Fix .mcp.json by hand (or move it aside), then run mpstudio init --mcp again.') }
    const servers = config?.mcpServers
    if (config === null || typeof config !== 'object' || Array.isArray(config) || (servers !== undefined && (servers === null || typeof servers !== 'object' || Array.isArray(servers)))) throw new StudioError('.mcp.json is not an object with an "mcpServers" object; init changes nothing', 'E_INIT_MCP_CONFIG', 'Fix .mcp.json by hand (or move it aside), then run mpstudio init --mcp again.')
  }
  const serialize = (obj) => JSON.stringify(obj, null, 2).replaceAll('\n', mcpJson?.eol ?? '\n') + (mcpJson?.eol ?? '\n')
  const ours = config?.mcpServers?.[SERVER_NAME]
  if (remove) {
    if (ours === undefined) add('.mcp.json', 'unchanged')
    else if (!isDeepStrictEqual(ours, MCP_ENTRY)) add('.mcp.json', 'skip', { note: `its "${SERVER_NAME}" entry is not the one init writes; left as it is` })
    else {
      const { [SERVER_NAME]: _, ...rest } = config.mcpServers
      const { mcpServers: __, ...others } = config
      const next = Object.keys(rest).length ? { ...others, mcpServers: rest } : others
      if (Object.keys(next).length) add('.mcp.json', 'remove', { content: serialize(next) })
      else add('.mcp.json', 'delete')
    }
  } else if (ours !== undefined) {
    add('.mcp.json', 'unchanged', isDeepStrictEqual(ours, MCP_ENTRY) ? {} : { note: `it already has a "${SERVER_NAME}" entry of its own; left as it is` })
  } else {
    const next = config ? { ...config, mcpServers: { ...(config.mcpServers ?? {}), [SERVER_NAME]: MCP_ENTRY } } : { mcpServers: { [SERVER_NAME]: MCP_ENTRY } }
    add('.mcp.json', config ? 'update' : 'create', { content: serialize(next) })
  }

  const codexDir = join(root, '.codex')
  let codexDirSt = null
  try { codexDirSt = lstatSync(codexDir) } catch { /* no folder yet */ }
  if (codexDirSt && (codexDirSt.isSymbolicLink() || !codexDirSt.isDirectory())) throw new StudioError('.codex is not a regular folder; init does not write through links', 'E_INIT_LINK', 'Make .codex a regular folder, or add the server to your Codex configuration by hand.')
  const codex = codexDirSt ? inspect(join(codexDir, 'config.toml'), '.codex/config.toml') : null
  if (codex?.link) throw refuseLink('.codex/config.toml')
  const CODEX = '.codex/config.toml'
  if (remove) {
    const table = codex && [codexTable('\n'), codexTable('\r\n')].find(t => codex.text.includes(t))
    if (!codex || !codexHasServer(codex.text)) add(CODEX, 'unchanged')
    else if (!table) add(CODEX, 'skip', { note: `its [mcp_servers.${SERVER_NAME}] table is not the one init writes; left as it is` })
    else {
      const i = codex.text.indexOf(table)
      const next = (codex.text.slice(0, i).replace(/(\r?\n)\r?\n$/, '$1') + codex.text.slice(i + table.length))
      if (next.trim() === '') add(CODEX, 'delete')
      else add(CODEX, 'remove', { content: next })
    }
  } else if (codex && codexHasServer(codex.text)) {
    add(CODEX, 'unchanged', codex.text.includes(codexTable(codex.eol)) ? {} : { note: `it already has a [mcp_servers.${SERVER_NAME}] table of its own; left as it is` })
  } else if (codex && codexUnsafe(codex.text)) {
    throw new StudioError('.codex/config.toml defines mcp_servers in a form init cannot add to safely; init changes nothing', 'E_INIT_MCP_CONFIG', `Add these lines to .codex/config.toml yourself, then run mpstudio init again: ${codexTable('\n').trim().split('\n').join(' / ')}`)
  } else if (codex) {
    const t = codex.text
    add(CODEX, 'update', { content: t + (t === '' ? '' : t.endsWith('\n') ? codex.eol : codex.eol + codex.eol) + codexTable(codex.eol) })
  } else {
    add(CODEX, 'create', { content: codexTable('\n') })
  }
  return { dir: root, files }
}

/** Writes a plan made by initPlan. */
export async function applyInitPlan(plan) {
  for (const f of plan.files) {
    const path = join(plan.dir, ...f.path.split('/'))
    if (f.action === 'create' || f.action === 'update' || f.action === 'remove') {
      if (f.path.startsWith('.codex/')) await mkdir(join(plan.dir, '.codex'), { recursive: true })
      await writeFile(path, f.content)
    } else if (f.action === 'delete') {
      await rm(path)
      if (f.path.startsWith('.codex/') && (await readdir(join(plan.dir, '.codex'))).length === 0) await rmdir(join(plan.dir, '.codex'))
    }
  }
  return plan
}

/** Plans and, unless dryRun, writes. */
export async function initProject({ dir = '.', mcp = false, remove = false, dryRun = false } = {}) {
  const plan = initPlan({ dir, mcp, remove })
  if (!dryRun) await applyInitPlan(plan)
  return { ...plan, dryRun, remove, mcp }
}

const VERB = { create: 'created', update: 'updated', unchanged: 'unchanged', skip: 'left alone', remove: 'block removed from', delete: 'deleted' }
const DRY = { create: 'would create', update: 'would update', unchanged: 'unchanged', skip: 'would leave alone', remove: 'would remove the block from', delete: 'would delete' }

/** The lines the command prints, ending with what to do next. */
export function initLines(result) {
  const lines = result.files.map(f => `${(result.dryRun ? DRY : VERB)[f.action]}: ${f.path}${f.note ? ` (${f.note})` : ''}`)
  if (result.dryRun) {
    for (const f of result.files.filter(f => f.content !== undefined && !result.remove)) lines.push('', `--- ${f.path} after init ---`, ...f.content.trimEnd().split(/\r?\n/))
    return lines
  }
  if (result.remove) return [...lines, 'next: nothing; the folder no longer has Studio\'s rules or MCP entries']
  if (result.mcp) lines.push('mcp: the server starts in your agent\'s next session in this folder. Claude Code asks the person to approve a project\'s server first; Codex reads .codex/config.toml only in a project it trusts. The chat of the Claude desktop app reads neither file: `mpstudio skill motionpad-game no-shell.md`. Without it the mpstudio commands do the same work.')
  lines.push('next: run `mpstudio skill motionpad-game` and follow it')
  return lines
}
