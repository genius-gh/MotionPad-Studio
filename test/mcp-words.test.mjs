// What an agent that only has the tools is told: in a desktop app there is no `mpstudio` command.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describeAuthorKey } from '../src/core/authorkey.js'
import { CODES } from '../src/core/findings.js'
import { defaultKeyFolder } from '../src/core/key-folder.js'
import { keyCreatedNotice, keyReplacedNotice, leftToDo, nextLines } from '../src/handoff/flows.js'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { inTools, inToolsAll, SKILL_NOTE } from '../src/mcp/words.mjs'
import { run } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-words-${name}-`))

const SRC = new URL('../src/', import.meta.url)
// Every command the command line has, from its own help: a new one is looked for from the day it is there.
const HELP = run(['--help']).stdout
const KEY_COMMANDS = /^ {2}mpstudio key (\S+(?: <file>\S*)*)/m.exec(HELP)[1].split('|').map(word => word.split(' ')[0])
const COMMANDS = [...new Set([...HELP.matchAll(/^ {2}mpstudio ([a-z-]+)/gm)].map(m => m[1]).filter(name => name !== 'key'))]
const COMMAND = new RegExp(`\\bmpstudio(?:\\.cmd)? (?:--[a-z]|(?:${COMMANDS.join('|')}|key (?:${KEY_COMMANDS.join('|')}))(?![\\w-]))`)
const namesNone = (value, what) => assert.doesNotMatch(typeof value === 'string' ? value : JSON.stringify(value), COMMAND, what)

async function connect(options = {}) {
  const [here, there] = InMemoryTransport.createLinkedPair()
  const { server, close } = createMotionPadServer(options)
  await server.connect(there)
  const client = new Client({ name: 'test', version: '0' }, {})
  await client.connect(here)
  return { client, call: (name, args = {}) => client.callTool({ name, arguments: args }), close: async () => { await client.close(); await close() } }
}

test('a wrong call says what to change in the call, and names no command', async () => {
  const { call, close } = await connect({ root: temp('args') })
  try {
    for (const [name, args, message, next] of [
      ['status', { projectDir: 'x', bogus: 1 }, /unknown argument "bogus"/, /input schema/],
      ['status', {}, /"projectDir" is required/, /input schema/],
      ['playtest', { projectDir: 'x', seconds: 'a' }, /"seconds" must be an integer/, /input schema/],
      ['skill', { reference: 'x.md' }, /reference needs a skill name/, /input schema/],
      ['nope', {}, /unknown or disabled tool/, /^Call one of these tools: skill, .*\bcheck\b/],
      ['handoff_status', { handoff: 'x' }, /no such handoff/, /call its own tool again/],
      ['check', { projectDir: 'x', run: 'check-9' }, /no such run of check/, /without run/],
    ]) {
      const r = await call(name, args)
      const { code, message: said, next: todo } = r.structuredContent.error
      assert.deepEqual([r.isError, code], [true, 'E_ARGS'], `${name}: ${said}`)
      assert.match(said, message)
      assert.match(todo, next)
      assert.equal(r.content[0].text, `${code}: ${said} (next: ${todo})`)
      assert.doesNotMatch(r.content[0].text, /mpstudio/)
    }
  } finally { await close() }
})

test('the terminal keeps its own words for the same two codes', () => {
  assert.equal(CODES.E_ARGS.next, 'Run `mpstudio --help` and call the command as shown.')
  assert.equal(CODES.E_INTERNAL.next, 'Run `mpstudio doctor`; if the environment is fine, run the command again and report the message.')
  assert.match(run(['playtest', temp('none'), '--seed', '4']).stderr, /next: Run `mpstudio --help` and call the command as shown\./)
})

test('the command line\'s help names the commands this file looks for', () => {
  assert.ok(COMMANDS.length > 20 && ['clean', 'verify', 'listing', 'mcp'].every(name => COMMANDS.includes(name)), COMMANDS.join())
  assert.deepEqual(KEY_COMMANDS, ['show', 'backup', 'protect', 'unprotect', 'export', 'import'])
  for (const text of ['run `mpstudio key show`', 'mpstudio.cmd check .', 'run mpstudio --help']) assert.match(text, COMMAND)
  for (const text of ['mpstudio 0.3.0', 'not an mpstudio key file', '.mpstudio/check/play.jpg', 'mpstudio is on the PATH']) assert.doesNotMatch(text, COMMAND)
})

// A text in the shared code that a tool can answer with. A new one with a command in it fails here
// until words.mjs has the tool, or a sentence, for it.
test('no text in the shared code still names a command once an agent gets it', () => {
  // What no answer carries: the rules block that init writes into AGENTS.md.
  const RULES = /^ {2}'(This folder holds a floor-mat game|- At the start of a session)|managed by mpstudio init/
  const left = []
  let seen = 0
  for (const folder of ['core/', 'handoff/', 'mcp/']) {
    for (const file of readdirSync(new URL(folder, SRC)).filter(name => /\.m?js$/.test(name) && name !== 'words.mjs')) {
      readFileSync(new URL(folder + file, SRC), 'utf8').split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\/?\*)/.test(line) || RULES.test(line)) return
        const text = line.replaceAll(/\\([`'])/g, '$1').replaceAll('${MPSTUDIO}', 'mpstudio')
        if (!COMMAND.test(text)) return
        seen++
        if (COMMAND.test(inTools(text))) left.push(`${folder}${file}:${i + 1} ${inTools(text).trim()}`)
      })
    }
  }
  assert.ok(seen > 50, `only ${seen} texts found: is the scan broken?`)
  assert.deepEqual(left, [])
})

test('what is put together at run time names tools too, for the default key folder and another one', () => {
  for (const folder of [undefined, '/keys/of the person']) {
    const next = leftToDo({ info: { backup: null }, folder: folder ?? defaultKeyFolder(), files: ['my game.mpsg'] })
    const lines = nextLines(next).map(inTools)
    assert.match(lines[0], /updated as the same author\. The key_backup tool opens a page for it\.$/)
    assert.equal(lines[1], 'Try it on a phone with a compatible app: the pair tool with file: "my game.mpsg" shows a code to scan.')
    for (const text of [...lines, inTools(keyCreatedNotice('aa', folder ? { folder } : {})), inTools(keyReplacedNotice('aa'))]) namesNone(text, text)
  }
  assert.match(inTools(keyCreatedNotice('aa')), /Back it up now: the key_backup tool opens a page .* The key_protect tool opens a page where the person adds a passphrase\./)
  const key = { present: true, readable: true, fingerprint: 'aa', protected: null, backup: null, backupKnown: true, permissions: 'ok' }
  for (const info of [{ present: false }, { ...key, readable: false }, key, { ...key, fingerprint: null, protected: false, backupKnown: false }]) for (const line of describeAuthorKey(info).map(inTools)) namesNone(line, line)
  for (const { next, summary } of Object.values(CODES)) for (const text of [next, summary].map(inTools)) namesNone(text, text)
})

test('a command becomes the tool with its arguments; what only looks like one is left alone', () => {
  for (const [terminal, agent] of [
    ['Run `mpstudio skill`.', 'Run the skill tool.'],
    ['`mpstudio skill export-game cover.md` says how', 'the skill tool with name: "export-game", reference: "cover.md" says how'],
    ['see `mpstudio.cmd tags --group kind`', 'see the tags tool with group: "kind"'],
    ['Run `mpstudio upgrade --apply .`', 'Run the upgrade tool with apply: true'],
    ['run mpstudio init --mcp again', 'run the init tool with mcp: true again'],
    ['back it up first (mpstudio key backup, or the key_backup tool), then', 'back it up first (the key_backup tool), then'],
    ['restore it with: mpstudio key import <backup file> --force', 'restore it with the key_restore tool'],
    ['`mpstudio clean .` and `mpstudio check --no-such-flag`', '`mpstudio clean .` and `mpstudio check --no-such-flag`'],
    ['mpstudio 0.3.0, .mpstudio/check, git diff --no-index a b', 'mpstudio 0.3.0, .mpstudio/check, git diff --no-index a b'],
  ]) assert.equal(inTools(terminal), agent)
  assert.deepEqual(inToolsAll({ a: ['`mpstudio check`', 1, null], b: { c: true } }), { a: ['the check tool', 1, null], b: { c: true } })
})

test('the draft of a listing keeps the words of the author, commands among them', async () => {
  const root = temp('root')
  const { call, close } = await connect({ root })
  try {
    await call('create', { projectDir: 'game' })
    const file = join(root, 'game', 'game.json')
    const title = 'Run `mpstudio check` --apply'
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), title }))
    const { structuredContent, content: [{ text }] } = await call('listing', { projectDir: 'game' })
    assert.ok(JSON.stringify(structuredContent.draft).includes(title), JSON.stringify(structuredContent.draft.texts))
    assert.ok(text.includes(JSON.stringify(structuredContent.draft, null, 2)))
  } finally {
    await close()
  }
})

test('every tool, on a computer with only the tools: no description and no answer names a command', async () => {
  const root = temp('root')
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state'), PATH: '' }
  const before = { ...process.env }
  Object.assign(process.env, env)
  const { client, call, close } = await connect({ root })
  const bare = await connect()
  try {
    const { tools } = await client.listTools()
    for (const tool of tools) namesNone(tool, tool.name)
    namesNone(client.getInstructions(), 'the instructions')
    const made = await call('create', { projectDir: 'game' })
    assert.equal(made.isError, undefined, made.content[0].text)
    mkdirSync(join(root, 'plain'))
    mkdirSync(join(root, 'linked'))
    writeFileSync(join(root, 'linked', '.mcp.json'), '{')
    writeFileSync(join(root, 'game', 'game.mpsg'), 'no package')
    const file = join(root, 'game', 'game.json')
    const config = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...config, tags: ['coop', 'no-such-tag'], studio: { ...config.studio, version: '99.0.0' } }))
    const answers = [made]
    for (const [name, args] of [
      ['init', { projectDir: 'plain', mcp: true }], ['init', { projectDir: 'linked', mcp: true }], ['skill', {}], ['skill', { name: 'nope' }],
      ['status', { projectDir: 'game' }], ['status', { projectDir: 'plain' }], ['doctor', { projectDir: 'game', skillsVersion: '0.0.1' }], ['doctor', { projectDir: 'plain', skillsVersion: '99.0.0' }],
      ['tags', { projectDir: 'game' }], ['tags', { projectDir: 'game', group: 'kind' }], ['listing', { projectDir: 'game' }], ['history', { projectDir: 'game' }],
      ['upgrade', { projectDir: 'game' }], ['upgrade', { projectDir: 'game', apply: true }], ['preview', { projectDir: 'game', action: 'stop' }],
      ['pair', { projectDir: 'game', file: 'game.mpsg' }], ['review', { projectDir: 'game', file: 'none.json' }], ['perf_report', { projectDir: 'game', file: 'none.json' }],
      ['playtest', { projectDir: 'game', play: true, who: ['x'] }], ['create', { projectDir: 'game' }], ['create', { projectDir: 'new', id: 'Not One' }],
      ['key_show', {}], ['key_protect', {}], ['key_replace', {}], ['export_many', { projectDirs: ['game'] }],
      ['keygen', {}], ['keygen', {}], ['key_show', {}], ['key_unprotect', {}], ['key_replace', {}], ['doctor', { projectDir: 'game' }],
    ]) answers.push(await call(name, args))
    for (const name of ['review', 'perf_report']) answers.push(await bare.call(name, { projectDir: join(root, 'game'), file: 'x.json' }))
    for (const r of answers) namesNone(r, r.content[0].text)
    const listing = answers.find(r => r.structuredContent?.draft)
    assert.equal(listing.structuredContent.draft.format, 'motionpad-listing')
    assert.ok(listing.content[0].text.includes(JSON.stringify(listing.structuredContent.draft, null, 2)))
    writeFileSync(join(root, 'game', 'listing.json'), JSON.stringify(listing.structuredContent.draft))
    const saved = await call('listing', { projectDir: 'game' })
    assert.deepEqual([saved.structuredContent.exists, saved.structuredContent.draft, saved.structuredContent.findings.filter(f => f.severity === 'error')], [true, undefined, []], 'the draft is a listing.json as it is')
  } finally {
    await close()
    await bare.close()
    for (const name of Object.keys(env)) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name]
  }
})

test('a skill comes as it is, with the tools for its commands said above it, and in the part of the answer that a host shows its model', async () => {
  const { call, close } = await connect()
  try {
    const r = await call('skill', { name: 'export-game' })
    assert.equal(r.structuredContent, undefined)
    assert.equal(r.content[0].text, `${SKILL_NOTE}\n\n${readFileSync(new URL('../skills/export-game/SKILL.md', SRC), 'utf8')}`)
    const { client } = await connect()
    const names = (await client.listTools()).tools.map(t => t.name)
    for (const name of SKILL_NOTE.match(/\b(?:key|perf)_\w+/g)) assert.ok(names.includes(name), name)
  } finally { await close() }
})

test('the diff of an upgrade shows the project\'s own lines as they are', async () => {
  const root = temp('diff')
  const { call, close } = await connect({ root })
  try {
    await call('create', { projectDir: 'game' })
    const file = join(root, 'game', 'src', 'main.js')
    writeFileSync(file, `// \`mpstudio build .\` makes this\n${readFileSync(file, 'utf8')}`)
    const config = join(root, 'game', 'game.json')
    const { studio, ...rest } = JSON.parse(readFileSync(config, 'utf8'))
    assert.ok(studio)
    writeFileSync(config, JSON.stringify(rest))
    const r = await call('upgrade', { projectDir: 'game' })
    assert.match(r.content[0].text, /^ *-\/\/ `mpstudio build \.` makes this$/m)
    assert.ok(r.structuredContent.files.find(f => f.path === 'src/main.js').diff.includes('-// `mpstudio build .` makes this'))
  } finally { await close() }
})
