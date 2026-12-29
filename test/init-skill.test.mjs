import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { CLI, cleanEnv } from './helpers.mjs'
import { MCP_ENTRY, SERVER_NAME } from '../src/core/init.js'
import { VERSION } from '../src/core/package.js'
import { createTools } from '../src/mcp/tools.mjs'

const SKILLS = fileURLToPath(new URL('../skills/', import.meta.url))
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-init-${name}-`))
const home = temp('home')
const cli = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: cleanEnv({ HOME: home, USERPROFILE: home }) })
const read = (dir, file) => readFileSync(join(dir, file), 'utf8')
const snapshot = (dir) => Object.fromEntries(readdirSync(dir, { withFileTypes: true, recursive: true }).map(e => join(e.parentPath, e.name)).sort().map(p => [p, statSync(p).isDirectory() ? '<dir>' : readFileSync(p, 'utf8')]))
const codexTable = '[mcp_servers.motionpad-studio]\ncommand = "mpstudio-mcp"\nargs = ["--root", "."]\n'

test('skill lists every skill with one line, prints a SKILL.md as it is, and finds a reference by file name', () => {
  const list = cli(['skill'])
  assert.equal(list.status, 0, list.stderr)
  const names = readdirSync(SKILLS, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
  assert.deepEqual(list.stdout.trim().split('\n').filter(l => /^[a-z]/.test(l) && !l.startsWith('read one')).map(l => l.split(' ')[0]), names)
  assert.match(list.stdout, /mpstudio skill motionpad-game/)

  const entry = cli(['skill', 'motionpad-game'])
  assert.equal(entry.status, 0, entry.stderr)
  assert.ok(entry.stdout.startsWith(readFileSync(join(SKILLS, 'motionpad-game', 'SKILL.md'), 'utf8').trimEnd()))
  assert.match(entry.stdout, /mpstudio skill motionpad-game <file>/)

  for (const ref of ['saving.md', 'saving', 'references/saving.md']) {
    const r = cli(['skill', 'motionpad-game', ref])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, readFileSync(join(SKILLS, 'motionpad-game', 'references', 'saving.md'), 'utf8').trimEnd() + '\n')
  }
  const nested = cli(['skill', 'technique-picker', 'debounce'])
  assert.equal(nested.status, 0, nested.stderr)
  assert.equal(nested.stdout, readFileSync(join(SKILLS, 'technique-picker', 'references', 'techniques', 'debounce.md'), 'utf8').trimEnd() + '\n')
})

test('skill refuses a name or a reference that is not an installed skill file, paths included', () => {
  for (const args of [['skill', 'nope'], ['skill', '../skills/motionpad-game'], ['skill', 'motionpad-game', '../SKILL.md'], ['skill', 'motionpad-game', '../../../package.json'], ['skill', 'export-game', 'saving.md']]) {
    const r = cli(args)
    assert.equal(r.status, 1, args.join(' '))
    assert.equal(r.stdout, '', args.join(' '))
    assert.match(r.stderr, /^mpstudio: (no skill named|skill ".*" has no reference)/, args.join(' '))
  }
})

test('init in an empty folder writes the rules block and the CLAUDE.md import; a second run changes nothing; --remove leaves the folder empty', () => {
  const dir = temp('empty')
  const first = cli(['init', dir])
  assert.equal(first.status, 0, first.stderr)
  assert.deepEqual(readdirSync(dir).sort(), ['AGENTS.md', 'CLAUDE.md'])
  const agents = read(dir, 'AGENTS.md')
  assert.ok(agents.startsWith(`<!-- motionpad:begin ${VERSION} `))
  assert.ok(agents.endsWith('<!-- motionpad:end -->\n'))
  assert.match(agents, /`mpstudio skill <name>`/)
  for (const skill of ['motionpad-game', 'mat-game-design', 'playtest-and-check', 'game-audio', 'export-game']) assert.ok(agents.includes(`\`${skill}\``), skill)
  assert.match(read(dir, 'CLAUDE.md'), /^<!-- motionpad:begin .*-->\n@AGENTS\.md\n<!-- motionpad:end -->\n$/)
  assert.match(first.stdout, /\nnext: run `mpstudio skill motionpad-game` and follow it\n$/)

  const before = snapshot(dir)
  const second = cli(['init', dir])
  assert.equal(second.status, 0, second.stderr)
  assert.match(second.stdout, /unchanged: AGENTS\.md\nunchanged: CLAUDE\.md\n/)
  assert.deepEqual(snapshot(dir), before)

  const removed = cli(['init', dir, '--remove'])
  assert.equal(removed.status, 0, removed.stderr)
  assert.deepEqual(readdirSync(dir), [])
})

test('init keeps the person\'s AGENTS.md text, replaces only what lies between the markers, and --remove gives the file back byte for byte', () => {
  const dir = temp('own')
  const own = '# My game\n\nMy own rules: tabs, not spaces.\n'
  writeFileSync(join(dir, 'AGENTS.md'), own)
  assert.equal(cli(['init', dir]).status, 0)
  const once = read(dir, 'AGENTS.md')
  assert.ok(once.startsWith(own + '\n<!-- motionpad:begin '), once)

  // An older block with text the person changed inside the markers, and text of theirs after it.
  const stale = once.replace(`begin ${VERSION} `, 'begin 0.0.1 ').replace('## MotionPad mat game', '## edited inside') + '\nAfter the block: mine too.\n'
  writeFileSync(join(dir, 'AGENTS.md'), stale)
  const r = cli(['init', dir])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^updated: AGENTS\.md$/m)
  assert.equal(read(dir, 'AGENTS.md'), once + '\nAfter the block: mine too.\n')

  writeFileSync(join(dir, 'AGENTS.md'), once)
  assert.equal(cli(['init', dir, '--remove']).status, 0)
  assert.equal(read(dir, 'AGENTS.md'), own)
  assert.ok(!existsSync(join(dir, 'CLAUDE.md')))
})

test('init keeps Windows line ends in a file that has them', () => {
  const dir = temp('crlf')
  const own = '# Mine\r\n\r\nRules.\r\n'
  writeFileSync(join(dir, 'AGENTS.md'), own)
  assert.equal(cli(['init', dir]).status, 0)
  const text = read(dir, 'AGENTS.md')
  assert.ok(text.startsWith(own))
  assert.ok(!/[^\r]\n/.test(text), 'a bare line feed was added')
  assert.equal(cli(['init', dir]).status, 0)
  assert.equal(read(dir, 'AGENTS.md'), text)
  assert.equal(cli(['init', dir, '--remove']).status, 0)
  assert.equal(read(dir, 'AGENTS.md'), own)
})

test('broken or repeated markers stop init before any file is written', () => {
  const begin = `<!-- motionpad:begin ${VERSION} (managed by mpstudio init) -->`
  const end = '<!-- motionpad:end -->'
  for (const [name, text] of [['two-begins', `${begin}\na\n${begin}\nb\n${end}\n`], ['no-end', `${begin}\na\n`], ['end-first', `${end}\na\n${begin}\n`], ['two-blocks', `${begin}\n${end}\n${begin}\n${end}\n`]]) {
    const dir = temp(name)
    writeFileSync(join(dir, 'AGENTS.md'), text)
    for (const args of [['init', dir, '--mcp'], ['init', dir, '--remove']]) {
      const r = cli(args)
      assert.equal(r.status, 1, name)
      assert.match(r.stderr, /AGENTS\.md has \d motionpad:begin and \d motionpad:end/, name)
      assert.deepEqual(readdirSync(dir), ['AGENTS.md'], name)
      assert.equal(read(dir, 'AGENTS.md'), text, name)
    }
  }
})

test('CLAUDE.md: the person\'s text is kept, an existing import is not repeated, a link to AGENTS.md is left as it is', () => {
  const own = temp('claude-own')
  writeFileSync(join(own, 'CLAUDE.md'), 'Use British spelling.\n')
  assert.equal(cli(['init', own]).status, 0)
  assert.match(read(own, 'CLAUDE.md'), /^Use British spelling\.\n\n<!-- motionpad:begin .*-->\n@AGENTS\.md\n<!-- motionpad:end -->\n$/)

  const imported = temp('claude-imports')
  writeFileSync(join(imported, 'CLAUDE.md'), '@AGENTS.md\n')
  const r = cli(['init', imported])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /left alone: CLAUDE\.md \(CLAUDE\.md already imports AGENTS\.md\)/)
  assert.equal(read(imported, 'CLAUDE.md'), '@AGENTS.md\n')

  const linked = temp('claude-link')
  writeFileSync(join(linked, 'AGENTS.md'), '# Mine\n')
  symlinkSync('AGENTS.md', join(linked, 'CLAUDE.md'))
  const l = cli(['init', linked])
  assert.equal(l.status, 0, l.stderr)
  assert.equal(readlinkSync(join(linked, 'CLAUDE.md')), 'AGENTS.md')
  assert.equal((read(linked, 'AGENTS.md').match(/motionpad:begin/g) ?? []).length, 1)
})

test('init does not write through a link', () => {
  const dir = temp('link')
  const outside = temp('outside')
  writeFileSync(join(outside, 'rules.md'), 'theirs\n')
  symlinkSync(join(outside, 'rules.md'), join(dir, 'AGENTS.md'))
  const r = cli(['init', dir])
  assert.equal(r.status, 1)
  assert.match(r.stderr, /AGENTS\.md is a symbolic link/)
  assert.equal(readFileSync(join(outside, 'rules.md'), 'utf8'), 'theirs\n')
  assert.ok(!existsSync(join(dir, 'CLAUDE.md')))

  const mcp = temp('link-mcp')
  symlinkSync(join(outside, 'rules.md'), join(mcp, '.mcp.json'))
  assert.equal(cli(['init', mcp, '--mcp']).status, 1)
  assert.ok(!existsSync(join(mcp, 'AGENTS.md')))
})

test('init --mcp adds one server to an existing .mcp.json and keeps the other servers and settings; --remove takes out only that one', () => {
  const dir = temp('mcp')
  const theirs = { mcpServers: { notes: { command: 'notes-mcp', args: ['--x'] }, web: { type: 'http', url: 'https://example.com/mcp' } }, other: { keep: true } }
  writeFileSync(join(dir, '.mcp.json'), JSON.stringify(theirs, null, 2) + '\n')
  const r = cli(['init', dir, '--mcp'])
  assert.equal(r.status, 0, r.stderr)
  const merged = JSON.parse(read(dir, '.mcp.json'))
  assert.deepEqual(merged, { ...theirs, mcpServers: { ...theirs.mcpServers, [SERVER_NAME]: MCP_ENTRY } })
  assert.deepEqual(MCP_ENTRY, JSON.parse(readFileSync(fileURLToPath(new URL('../plugin/.mcp.json', import.meta.url)), 'utf8')).mcpServers[SERVER_NAME])
  assert.equal(read(dir, '.codex/config.toml'), codexTable)
  assert.match(r.stdout, /^mcp: /m)

  const again = snapshot(dir)
  assert.equal(cli(['init', dir, '--mcp']).status, 0)
  assert.deepEqual(snapshot(dir), again)

  assert.equal(cli(['init', dir, '--remove']).status, 0)
  assert.deepEqual(JSON.parse(read(dir, '.mcp.json')), theirs)
  assert.ok(!existsSync(join(dir, '.codex')))
  assert.deepEqual(readdirSync(dir), ['.mcp.json'])
})

test('init --mcp leaves a server of the same name alone, and refuses a .mcp.json it cannot read', () => {
  const same = temp('mcp-same')
  const theirs = { mcpServers: { [SERVER_NAME]: { command: 'node', args: ['my/own/bin.mjs'] } } }
  writeFileSync(join(same, '.mcp.json'), JSON.stringify(theirs))
  const r = cli(['init', same, '--mcp'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /unchanged: \.mcp\.json \(it already has a "motionpad-studio" entry of its own; left as it is\)/)
  assert.equal(read(same, '.mcp.json'), JSON.stringify(theirs))
  assert.equal(cli(['init', same, '--remove']).status, 0)
  assert.equal(read(same, '.mcp.json'), JSON.stringify(theirs))

  for (const [name, text] of [['bad-json', '{ "mcpServers": { '], ['array', '[]'], ['servers-list', '{ "mcpServers": [] }']]) {
    const dir = temp(name)
    writeFileSync(join(dir, '.mcp.json'), text)
    const bad = cli(['init', dir, '--mcp'])
    assert.equal(bad.status, 1, name)
    assert.match(bad.stderr, /\.mcp\.json is not/, name)
    assert.deepEqual(readdirSync(dir), ['.mcp.json'], name)
    assert.equal(read(dir, '.mcp.json'), text, name)
  }
})

test('init --mcp appends a table to the person\'s .codex/config.toml, gives it back on --remove, and refuses forms it cannot add to', () => {
  const dir = temp('codex')
  mkdirSync(join(dir, '.codex'))
  const own = 'model = "x"\n\n[mcp_servers.notes]\ncommand = "notes-mcp"\n'
  writeFileSync(join(dir, '.codex', 'config.toml'), own)
  assert.equal(cli(['init', dir, '--mcp']).status, 0)
  assert.equal(read(dir, '.codex/config.toml'), own + '\n' + codexTable)
  assert.equal(cli(['init', dir, '--mcp']).status, 0)
  assert.equal(read(dir, '.codex/config.toml'), own + '\n' + codexTable)
  assert.equal(cli(['init', dir, '--remove']).status, 0)
  assert.equal(read(dir, '.codex/config.toml'), own)

  for (const [name, text] of [['inline', 'mcp_servers = { notes = { command = "n" } }\n'], ['dotted', 'mcp_servers.notes.command = "n"\n'], ['table', '[mcp_servers]\nnotes = { command = "n" }\n']]) {
    const d = temp(`codex-${name}`)
    mkdirSync(join(d, '.codex'))
    writeFileSync(join(d, '.codex', 'config.toml'), text)
    const r = cli(['init', d, '--mcp'])
    assert.equal(r.status, 1, name)
    assert.match(r.stderr, /config\.toml defines mcp_servers in a form init cannot add to safely/, name)
    assert.deepEqual(readdirSync(d), ['.codex'], name)
    assert.equal(read(d, '.codex/config.toml'), text, name)
  }
})

test('init --dry-run writes nothing and shows the text; --json is one document', () => {
  const dir = temp('dry')
  writeFileSync(join(dir, 'AGENTS.md'), '# Mine\n')
  const r = cli(['init', dir, '--mcp', '--dry-run'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^would update: AGENTS\.md$/m)
  assert.match(r.stdout, /^would create: \.codex\/config\.toml$/m)
  assert.match(r.stdout, /^--- AGENTS\.md after init ---$/m)
  assert.deepEqual(readdirSync(dir), ['AGENTS.md'])
  assert.equal(read(dir, 'AGENTS.md'), '# Mine\n')

  const j = cli(['init', dir, '--json'])
  assert.equal(j.status, 0, j.stderr)
  const doc = JSON.parse(j.stdout)
  assert.equal(doc.command, 'init')
  assert.deepEqual(doc.files.map(f => [f.path, f.action]), [['AGENTS.md', 'update'], ['CLAUDE.md', 'create']])

  const missing = cli(['init', join(dir, 'nope'), '--json'])
  assert.equal(missing.status, 1)
  assert.equal(JSON.parse(missing.stdout).ok, false)
})

test('the MCP tools skill and init do what the commands do, and init stays inside the root', async () => {
  const root = temp('mcp-root')
  const tools = Object.fromEntries(createTools({ root, previews: new Map(), log() {} }).map(t => [t.name, t]))
  const ctx = { progress() {} }

  const list = await tools.skill.run({}, ctx)
  assert.ok(!list.isError, list.text)
  assert.ok(list.structured.skills.some(s => s.name === 'motionpad-game'))
  const entry = await tools.skill.run({ name: 'motionpad-game' }, ctx)
  assert.ok(entry.text.endsWith(`\n\n${readFileSync(join(SKILLS, 'motionpad-game', 'SKILL.md'), 'utf8')}`))
  const ref = await tools.skill.run({ name: 'motionpad-game', reference: 'saving.md' }, ctx)
  assert.ok(ref.text.endsWith(`\n\n${readFileSync(join(SKILLS, 'motionpad-game', 'references', 'saving.md'), 'utf8')}`))
  assert.equal((await tools.skill.run({ name: '../motionpad-game' }, ctx)).isError, true)

  const dry = await tools.init.run({ projectDir: root, mcp: true, dryRun: true }, ctx)
  assert.ok(!dry.isError, dry.text)
  assert.deepEqual(readdirSync(root), [])
  const made = await tools.init.run({ projectDir: root, mcp: true }, ctx)
  assert.ok(!made.isError, made.text)
  assert.deepEqual(made.structured.files.map(f => f.action), ['create', 'create', 'create', 'create'])
  assert.deepEqual(readdirSync(root).sort(), ['.codex', '.mcp.json', 'AGENTS.md', 'CLAUDE.md'])
  assert.match(made.text, /next: run `mpstudio skill motionpad-game`/)

  const outside = await tools.init.run({ projectDir: temp('mcp-outside') }, ctx)
  assert.equal(outside.isError, true)
  assert.match(outside.text, /outside the project folder/)
})

test('create runs init: the rules block and the CLAUDE.md import, and the MCP entries only with --mcp', () => {
  const plain = join(temp('create'), 'g')
  const a = cli(['create', plain, '--kit', 'webgl-2d'])
  assert.equal(a.status, 0, a.stderr)
  assert.match(a.stdout, /^init: created: CLAUDE\.md$/m)
  assert.equal(cli(['init', plain]).stdout.split('\n').filter(l => /^(created|updated):/.test(l)).length, 0, 'a second init changes nothing')
  assert.equal(existsSync(join(plain, '.mcp.json')), false)
  const withMcp = join(temp('create-mcp'), 'g')
  const b = cli(['create', withMcp, '--kit', 'webgl-2d', '--mcp'])
  assert.equal(b.status, 0, b.stderr)
  assert.deepEqual(JSON.parse(read(withMcp, '.mcp.json')).mcpServers[SERVER_NAME], MCP_ENTRY)
  assert.equal(read(withMcp, '.codex/config.toml'), codexTable)
  assert.match(read(withMcp, 'AGENTS.md'), /<!-- motionpad:end -->\n$/)
})

test('every `mpstudio skill <name> [file]` the skills and the kits name resolves to an installed skill file', async () => {
  const { readSkill } = await import('../src/core/skills.js')
  const roots = [SKILLS, fileURLToPath(new URL('../kits/', import.meta.url))]
  let count = 0
  for (const root of roots) {
    for (const e of readdirSync(root, { withFileTypes: true, recursive: true })) {
      if (!e.isFile() || !e.name.endsWith('.md') || e.parentPath.includes('node_modules')) continue
      const text = readFileSync(join(e.parentPath, e.name), 'utf8')
      for (const m of text.matchAll(/`mpstudio skill ([a-z-]+)(?: ([A-Za-z0-9/_.-]+))?`/g)) {
        assert.doesNotThrow(() => readSkill(m[1], m[2]), `${e.name}: ${m[0]}`)
        count++
      }
    }
  }
  assert.ok(count > 40, `${count} references`)
})
