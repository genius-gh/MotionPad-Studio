// The stdio MCP server of MotionPad Studio. stdout carries the protocol and nothing else; every
// log line goes to stderr.
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { VERSION } from '../core/package.js'
import { errorResult, StudioError } from '../core/findings.js'
import { plain } from '../core/terminal.js'
import { startBundler, stopBundler } from './bundler.mjs'
import { endChildrenWithUs } from './children.mjs'
import { createTools, errorText, validateArgs } from './tools.mjs'
import { inToolsAll } from './words.mjs'

const INSTRUCTIONS = 'MotionPad Studio: make floor-mat web games and export them as signed packages. These tools run on the person\'s own computer: what a tool does, never ask the person to do with a command or a script. projectDir is a game\'s name inside the games folder this server was started for ("my-game"), or its full path on this computer. Start with the tool skill, name "motionpad-game". Run build, then check, until it says PASS; show the person the screenshot; then export. An answer with state "working" has a run id: call the same tool again with it. A step that needs a person (a passphrase, a phone scan) answers waiting-for-person: tell the person what tellThePerson says, wait until they say they are done, then call handoff_status. The page lives only while this server runs: if the session ends first, the step is started again. Never ask for or handle a passphrase. Studio never uploads: the person publishes the exported file themselves. Adding or removing the passphrase of the author key, backing it up, restoring it and replacing it (key_protect, key_unprotect, key_backup, key_restore, key_replace) open a page where the person finishes the step; you get only the result.'

// The command line's names for two key operations; through MCP they have the page-first names.
const CALLED_HERE = new Map([['export', 'key_backup'], ['import', 'key_restore']].flatMap(([op, tool]) => [[`key_${op}`, tool], [`key-${op}`, tool], [`key ${op}`, tool]]))

/**
 * Options: root (every projectDir must be inside it), disabled (tool names to leave out),
 * answerMs (for tests: how long one call waits for a long step before it answers with a run id).
 * Returns { server, close() }; connect it to a transport with server.connect().
 */
export function createMotionPadServer({ root, disabled = [], answerMs } = {}) {
  const off = new Set(disabled)
  const state = { root, previews: new Map(), answerMs, log: (line) => process.stderr.write(`${plain(line, 300)}\n`) }
  const tools = createTools(state).filter(t => !off.has(t.name))
  const byName = new Map(tools.map(t => [t.name, t]))
  const server = new Server({ name: 'motionpad-studio', version: VERSION }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS })

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(t => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: { title: t.name, readOnlyHint: t.readOnly === true, destructiveHint: t.destructive === true, idempotentHint: false, openWorldHint: false },
    })),
  }))

  let queue = Promise.resolve()
  // Builds and checks share one browser and one esbuild service; they run one at a time.
  const inTurn = (job) => {
    const run = queue.then(() => { startBundler(); return job() })
    queue = run.then(() => {}, () => {})
    return run
  }

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const tool = byName.get(request.params.name)
    // Every failure an agent sees has the one shape of errorResult: a code, a sanitised message, a next step.
    const failure = (error, command = String(request.params.name).slice(0, 40)) => {
      const r = inToolsAll(errorResult(error, { command, roots: [state.root] }))
      return { isError: true, content: [{ type: 'text', text: errorText(r) }], structuredContent: r }
    }
    if (!tool && CALLED_HERE.has(request.params.name)) return failure(new StudioError(`there is no tool ${String(request.params.name).slice(0, 40)}: the tool is called ${CALLED_HERE.get(request.params.name)}; nothing was changed or opened`, 'E_ARGS'))
    if (!tool) return failure(new StudioError('unknown or disabled tool', 'E_ARGS', `Call one of these tools: ${[...byName.keys()].join(', ')}.`))
    const token = request.params._meta?.progressToken
    let step = 0
    const progress = (message) => {
      if (token === undefined) return
      step += 1
      extra.sendNotification({ method: 'notifications/progress', params: { progressToken: token, progress: step, message } }).catch(() => {})
    }
    try {
      const args = request.params.arguments ?? {}
      validateArgs(tool.inputSchema, args)
      const result = await tool.run(args, { progress, inTurn, signal: extra.signal })
      const words = (value) => (result.verbatim ? value : inToolsAll(value))
      // Where there is structuredContent, Codex gives its model nothing else (no picture, no text) and
      // Claude Code leaves the text out: an answer with a picture says everything in its text.
      const content = [{ type: 'text', text: words(result.text) }, ...(result.image ? [{ type: 'image', ...result.image }] : [])]
      return { content, ...(result.image || result.structured === undefined ? {} : { structuredContent: words(result.structured) }), ...(result.isError ? { isError: true } : {}) }
    } catch (error) {
      return failure(error, tool.name)
    }
  })

  const close = async () => {
    for (const running of state.previews.values()) {
      await running.sensorFlow?.close().catch(() => {})
      await running.served.close().catch(() => {})
    }
    state.previews.clear()
    await state.handoffs?.closeAll()
    for (const dashboard of state.dashboards?.values() ?? []) await dashboard.close().catch(() => {})
    state.dashboards?.clear()
    await stopBundler().catch(() => {})
    await server.close().catch(() => {})
  }
  return { server, close }
}

/** Serves on stdin and stdout until the host closes them. */
export async function runStdio(options) {
  const endChildren = endChildrenWithUs()
  // Without a handler a signal ends the process before anything it started is ended.
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => process.exit(0))
  const { server, close } = createMotionPadServer(options)
  await server.connect(new StdioServerTransport())
  const done = new Promise((ok) => { server.onclose = ok })
  // They go first: a host may give the server only a moment (two seconds) before it kills it.
  process.stdin.on('close', () => { endChildren(); void close().then(() => process.exit(0)) })
  await done
  await close()
}
