// Whether a person is at this terminal. The key commands ask there when one is, and open a local
// page for the person otherwise (an agent's shell: stdin is not a terminal there, and the hosts mark
// their shells in the environment). This is a best-effort guess, not a security boundary.
const HOST_MARKERS = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CODEX_CI', 'CODEX_THREAD_ID', 'CI']

export function refusalReason(env = process.env, stdin = process.stdin, stdout = process.stdout) {
  if (!stdin.isTTY || !stdout.isTTY) return 'it is not running in an interactive terminal'
  const marker = HOST_MARKERS.find(name => env[name] !== undefined && env[name] !== '')
  if (marker) return `it is running inside a coding agent or CI environment (${marker} is set)`
  return null
}
