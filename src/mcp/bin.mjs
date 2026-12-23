#!/usr/bin/env node
// mpstudio-mcp [--root <dir>] [--disable <tool,tool>]: the stdio MCP server.
import { existsSync, realpathSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { runStdio } from './server.mjs'

// An app opened from the Dock has only the system's own folders on its PATH, not the ones npm (the
// installer from nodejs.org, Homebrew) and Godot are in.
const PLACES = process.platform === 'darwin' ? ['/usr/local/bin', '/opt/homebrew/bin', '/Applications/Godot.app/Contents/MacOS'] : []

export async function mcpMain(argv) {
  const { values } = parseArgs({ args: argv, options: { root: { type: 'string' }, disable: { type: 'string' } } })
  const root = values.root ?? process.env.MPSTUDIO_MCP_ROOT
  const disabled = (values.disable ?? process.env.MPSTUDIO_MCP_DISABLE ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const folder = root ? resolve(root) : undefined
  // A desktop app starts the server in / : doctor and the search for npm leave out what lies in the
  // current folder, and there that is everything. When the games folder is not there the tools say so.
  if (folder && existsSync(folder)) process.chdir(folder)
  const path = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  process.env.PATH = [...path, ...PLACES.filter(place => !path.includes(place) && existsSync(place))].join(delimiter)
  // The Claude app leaves this variable out on Windows, and an older Chrome lives in that folder.
  if (process.platform === 'win32') process.env['ProgramFiles(x86)'] ??= `${process.env.SystemDrive ?? 'C:'}\\Program Files (x86)`
  await runStdio({ root: folder, disabled })
}

// A path is not a URL: `C:\x` parses as a URL with scheme `c:`. A bin symlink must resolve to this file.
const isMain = (() => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { return false }
})()

if (isMain) {
  mcpMain(process.argv.slice(2)).catch((error) => { process.stderr.write(`mpstudio-mcp: ${error.message}\n`); process.exitCode = 1 })
}
