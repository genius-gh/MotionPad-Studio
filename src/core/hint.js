// The command a person or agent can paste to run mpstudio the way it was started.
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../cli/mpstudio.mjs', import.meta.url))

function onPath(env) {
  const names = process.platform === 'win32' ? ['mpstudio.cmd', 'mpstudio.exe', 'mpstudio'] : ['mpstudio']
  return (env.PATH ?? '').split(delimiter).filter(Boolean).some((d) => names.some((n) => existsSync(join(d, n))))
}

const quote = (p) => (/[^\w@%+=:,./\\-]/.test(p) ? `"${p.replaceAll('"', '\\"')}"` : p)

/**
 * `mpstudio` when it is on the PATH, otherwise the node form of this checkout's command line. On
 * Windows the name is `mpstudio.cmd`: PowerShell picks the `.ps1` shim first, and Windows' default
 * script policy refuses to run it.
 */
export function mpstudioCommand(env = process.env, platform = process.platform) {
  if (!onPath(env)) return `node ${quote(CLI)}`
  return platform === 'win32' ? 'mpstudio.cmd' : 'mpstudio'
}

/**
 * What to add when starting a program failed because the environment does not allow it: an agent's
 * sandbox often blocks it, and the error otherwise reads like a missing program. Empty otherwise.
 */
export function startBlockedNote(error) {
  return error?.code === 'EPERM' || error?.code === 'EACCES' || /\bspawn (EPERM|EACCES)\b/.test(error?.message ?? '')
    ? ' (this environment does not allow starting programs, which an agent sandbox often blocks: allow the agent to run programs, or run the command outside the sandbox)'
    : ''
}
