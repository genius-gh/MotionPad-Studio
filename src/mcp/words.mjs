// The words of the shared code (src/core, src/handoff) for an agent that has Studio's tools. Those
// texts are written for a terminal and name `mpstudio` commands; an agent in a desktop app has the
// tools and often no such command. This is the one place that turns one into the other: every answer
// of the server goes through it. test/mcp-words.test.mjs finds a command it does not know.
import { CODES } from '../core/findings.js'

// Where a tool's name in the command's place is not enough: what the terminal says, and what an agent
// is told instead.
const SENTENCES = [
  [CODES.E_ARGS.next, 'Change the call as the message says; the tool\'s input schema lists the arguments it takes.'],
  [CODES.E_INTERNAL.next, 'Call the doctor tool. If it finds nothing wrong with this computer, call the tool again, and report the message if it comes back.'],
  [CODES.E_PROJECT_CONFIG.next, 'Give the project folder as projectDir, or fix the field the message names.'],
  ['Run the command in the folder that holds game.json, or', 'Give the folder that holds game.json as projectDir, or'],
  // No tool writes listing.json: the listing tool gives the draft that the command would write.
  ['Run `mpstudio listing` to make listing.json, then write', 'Save the draft the listing tool gives as listing.json next to game.json, then write'],
  ['`mpstudio listing` makes a valid one when there is none', 'the listing tool gives a draft when there is none'],
  ['"mpstudio listing" makes it once, in your own terminal or as a normal project edit', 'save the draft in this answer as that file next to game.json, as you edit any other file of the game'],
  ['then run `mpstudio verify <file>` again', 'then call the tool again'],
  // The key tools never tell the folder, and none of them opens a damaged key.
  ['(`mpstudio key show` names it)', '(.config/motionpad-studio in their home folder, unless they set another)'],
  ['; `mpstudio key show` says more', ' (.config/motionpad-studio in their home folder, unless they set another)'],
  [' (mpstudio key show, in a terminal, reads it)', ''],
  ['restore it from a backup with key import, or replace it with mpstudio keygen --force in a terminal', 'restore it from a backup with the key_restore tool. Without a backup, the person can move the damaged file out of the key folder (.config/motionpad-studio in their home folder, unless they set another); the next export then makes a new key, which is another author'],
  ['replacing an existing file is not done without a person at a terminal: run mpstudio export with --overwrite yourself in a terminal (without it the package is written under the next free name)', 'what has the package\'s name in the project folder is not a package file, so it is not replaced: call export without overwrite and the package is written under the next free name'],
  [/For example `mpstudio playtest \. --play --who typical,masher --seconds 60`/g, 'For example play: true, who: ["typical", "masher"], seconds: 60'],
  ['; `mpstudio playtest --json` lists every step', '; a shots file with fewer steps shows every one'],
  [', run in the folder that holds the file, shows a code', ' shows a code'],
  ['Run doctor in a game project folder, or pass the folder: `mpstudio doctor <dir>`.', 'Make it plain JSON of at most 1 MB, then call doctor again.'],
  ['Run the command in a folder you can write to', 'Give a folder that can be written to as projectDir'],
  ['then run mpstudio again', 'then quit and reopen the app that runs this server'],
  ['Update the tools: run `npm install -g', 'Update the tools. In the Claude app: the person opens the motionpad-studio.mcpb of the newest release and installs it again. Everywhere else: run `npm install -g'],
  [', or add the block to the file it points to by hand (mpstudio init --dry-run prints it)', ', then call init again'],
  [' Without it the mpstudio commands do the same work.', ''],
  [/--host <address>/g, 'host'],
  [/`--no-sound`/g, '`sound: false`'],
  [/`--no-auto-video`/g, '`autoVideo: false`'],
  [/`--seconds (\d+)`/g, '`seconds: $1`'],
  [/`--who (\w+)`/g, '`who: "$1"`'],
  [/`--(from|after|shots) <[^>]+>`/g, '`$1`'],
  [' Use the MCP tools (playtest, check, preview), which the host usually starts outside the sandbox, or run the command outside the sandbox.', ' This server runs inside that environment: ask the person to let the app that starts it do so outside the sandbox.'],
  [' Run it without CI, where Studio opens a page for the person, or ask the person to run it in a terminal of their own.', ' Ask the person to start this server without CI in its environment; Studio then opens a page for them.'],
]

const SAME_NAME = ['skill', 'init', 'create', 'build', 'preview', 'playtest', 'video', 'check', 'status', 'upgrade', 'review', 'doctor', 'tags', 'listing', 'history', 'export', 'pair', 'dashboard', 'keygen']
const KEY_TOOLS = { show: 'key_show', backup: 'key_backup', export: 'key_backup', import: 'key_restore', protect: 'key_protect', unprotect: 'key_unprotect' }
// A flag as the tool's argument; null for one the tool does not need.
const FLAGS = { '--shots': 'shots', '--who': 'who', '--from': 'from', '--after': 'after', '--clip': 'clip', '--at': 'at', '--seconds': 'seconds', '--apply': 'apply: true', '--mcp': 'mcp: true', '--dry-run': 'dryRun: true', '--open': 'open: true', '--kit': 'kit', '--group': 'group', '--force': null, '--key-dir': null }

/** What stands for the command `words` (all after "mpstudio "), or null when no tool does the same. */
function toolFor(words) {
  const [name, ...rest] = words.match(/<[^>]*>|"[^"]*"|\S+/g) ?? []
  const tool = name === 'key' ? KEY_TOOLS[rest.shift()] : name === 'perf-report' ? 'perf_report' : SAME_NAME.includes(name) ? name : undefined
  if (!tool) return null
  const args = []
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i]
    if (word.startsWith('--')) {
      if (!(word in FLAGS)) return null
      const valued = ['--kit', '--group', '--key-dir', '--shots', '--who', '--from', '--after', '--clip', '--at', '--seconds'].includes(word) ? rest[++i] : undefined
      if (FLAGS[word]) args.push(valued === undefined ? FLAGS[word] : `${FLAGS[word]}: ${word === '--at' ? `[${valued.replaceAll(',', ', ')}]` : /^\d+$/.test(valued) ? valued : `"${valued}"`}`)
    } else if (tool === 'skill') args.push(`${word.endsWith('.md') ? 'reference' : 'name'}: ${word.startsWith('<') ? word : `"${word}"`}`)
    else if (tool === 'pair' && !word.startsWith('<')) args.push(`file: ${word.startsWith('"') ? word : `"${word}"`}`)
  }
  return `the ${tool} tool${args.length ? ` with ${args.join(', ')}` : ''}`
}

// `mpstudio x ...` and "mpstudio x ..." end at their quote; one that stands bare ends where its words
// stop looking like a command's.
const QUOTED = [/`mpstudio(?:\.cmd)? ([^`\n]+)`/g, /"mpstudio(?:\.cmd)? ([^"\n]+)"/g]
const BARE = /\bmpstudio(?:\.cmd)? ((?:key )?[a-z][a-z-]*(?: (?:--(?:kit|group) [\w-]+|--[a-z-]+|<[^>\n]+>|\.(?![\w/])))*)/g

/** A text of the shared code as an agent with Studio's tools gets it. */
export function inTools(text) {
  if (!/mpstudio|--|command/.test(text)) return text
  let out = text
  for (const [terminal, agent] of SENTENCES) out = out.replaceAll(terminal, agent)
  for (const command of [...QUOTED, BARE]) out = out.replace(command, (all, words) => toolFor(words) ?? all)
  return out
    .replace(/(`?)--apply\b/g, '$1apply: true')
    .replace(/\bPass --(kit|id|group) with\b/g, 'Give $1 as')
    // Some texts already name the tool beside the command.
    .replace(/\b(the (\w+) tool)(?:, or the \2 tool| \((?:or|after an export through MCP,) the \2 tool\))/g, '$1')
    .replace(/\bwith: (the \w+ tool)/g, 'with $1')
    .replace(/([.!?] )the (\w+ tool)/g, '$1The $2')
}

/** What stands above a skill: the skills are written for the command line, whole blocks of commands included. */
export const SKILL_NOTE = `(You have Studio's tools, so nothing has to be installed or typed for this. Where a skill says \`mpstudio <name> ...\`, call the tool <name>, with what follows as its arguments: \`--shots x.json\` is shots: "x.json", and a folder is projectDir. \`mpstudio skill <name> <file>\` is this tool with name and reference. The key commands are the tools key_show, key_backup, key_protect, key_unprotect and key_restore (for \`key import\`), and \`perf-report\` is perf_report. \`listing\` writes no file here: the tool gives a draft to save. \`clean\` and \`verify\` have no tool: leave them out, unless you can run commands on this computer.)`

/** The same for every text in a tool's structured answer. */
export function inToolsAll(value) {
  if (typeof value === 'string') return inTools(value)
  if (Array.isArray(value)) return value.map(inToolsAll)
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, v]) => [name, inToolsAll(v)]))
  return value
}
