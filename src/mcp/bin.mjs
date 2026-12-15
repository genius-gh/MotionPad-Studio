#!/usr/bin/env node
// mpstudio-mcp [--root <dir>] [--disable <tool,tool>]: the stdio MCP server.
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { runStdio } from './server.mjs'

export async function mcpMain(argv) {
  const { values } = parseArgs({ args: argv, options: { root: { type: 'string' }, disable: { type: 'string' } } })
  const root = values.root ?? process.env.MPSTUDIO_MCP_ROOT
  const disabled = (values.disable ?? process.env.MPSTUDIO_MCP_DISABLE ?? '').split(',').map(s => s.trim()).filter(Boolean)
  await runStdio({ root: root ? resolve(root) : undefined, disabled })
}

// A path is not a URL: `C:\x` parses as a URL with scheme `c:`. A bin symlink must resolve to this file.
const isMain = (() => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { return false }
})()

if (isMain) {
  mcpMain(process.argv.slice(2)).catch((error) => { process.stderr.write(`mpstudio-mcp: ${error.message}\n`); process.exitCode = 1 })
}
