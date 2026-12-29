// The steps the command line and the MCP server share, so neither carries its own copy.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { buildProject } from './build.js'
import { normalizePad, padProblem } from './pad.js'
import { devManifest, judgePadSetup, PAD_SETUP_NAME, PROJECT_FILE, readPadSetupSource, readProjectConfig, usesPadSetup } from './package.js'
import { checkTarget, openProject, playtestProject } from './project-check.js'
import { answerStorage } from './preview-saves.js'
import { projectSource, RECORD_ROUTE, SETUP_ROUTE, startGameServer, watchPage } from './server.js'

/** Builds the project when it has a build step. Returns { config, build } (build is null without a game.json). */
export async function buildIfProject(dir) {
  if (!existsSync(join(dir, PROJECT_FILE))) return { config: null, build: null }
  const config = await readProjectConfig(dir)
  return { config, build: await buildProject(config) }
}

/** Build, then the whole check. Same result as checkTarget. */
export async function buildAndCheck(target, options) {
  await buildIfProject(target)
  return checkTarget(target, options)
}

/** Build, then one headless session. Same result as playtestProject. */
export async function buildAndPlaytest(dir, options) {
  await buildIfProject(dir)
  return playtestProject(dir, options)
}

/** `npm install` in a new project whose kit lists libraries. Resolves to the exit code. */
export function installKitLibraries(dir, { inherit = false } = {}) {
  return new Promise((ok) => {
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: dir, stdio: inherit ? 'inherit' : 'ignore', shell: process.platform === 'win32' })
    child.on('error', () => ok(1))
    child.on('close', (code) => ok(code ?? 1))
  })
}

/**
 * The page addresses a preview offers: one per declared layout, each opened with as many players
 * as the layout and the game allow (`players=<n>` in the address gives fewer). A layout in
 * `setupLayouts` (the ones pad-setup.json gives steps for) also gets `setup`, the address of the
 * set-up page that plays those steps before leading to the game. With `record` each has `record`, the
 * address of Studio's page with the same game in it and a button that keeps the last seconds as a video.
 */
export function previewAddresses(base, pad, setupLayouts = [], { record = false } = {}) {
  const normal = normalizePad(pad)
  const origin = new URL(base).origin
  const whole = (address) => ({
    ...address,
    ...(record ? { record: `${origin}${RECORD_ROUTE}${new URL(address.url).search}` } : {}),
    ...(setupLayouts.includes(address.layout) ? { setup: `${origin}${SETUP_ROUTE}?layout=${address.layout}&players=${address.players}` } : {}),
  })
  if (normal.layouts.length === 1 && normal.players.max === 1) return [whole({ layout: normal.layouts[0].id, players: 1, url: base })]
  return normal.layouts.map((layout) => {
    const players = Math.min(normal.players.max, layout.groups.length)
    return whole({ layout: layout.id, players, url: `${base}?layout=${layout.id}&players=${players}` })
  })
}

/**
 * What the preview's set-up page plays, read from the project folder each time the page asks:
 * { ok: true, entry, layouts: { <id>: { groups, steps } } } for the layouts pad-setup.json gives
 * steps for, judged as export judges the file; { ok: false, entry, reason } when export would
 * refuse it. A game.json without "padSetup" has no steps to play.
 */
export async function previewSetup(config) {
  const entry = config.entry
  if (!usesPadSetup(config)) return { ok: true, entry, layouts: {} }
  const source = await readPadSetupSource(config.projectDir)
  if (!source.present) return { ok: false, entry, reason: `${PROJECT_FILE} names ${PAD_SETUP_NAME} ("padSetup"), but the project folder has none` }
  if (source.bytes === null) return { ok: false, entry, reason: `${PAD_SETUP_NAME} is not a regular file of at most 64 KiB in the project folder` }
  if (padProblem(config.pad)) return { ok: false, entry, reason: `${PROJECT_FILE} pad: ${padProblem(config.pad)}` }
  const judged = judgePadSetup(source.bytes, config.pad?.layouts)
  if (!judged.ok) return { ok: false, entry, reason: judged.reason }
  const layouts = {}
  for (const layout of normalizePad(config.pad).layouts) {
    const steps = judged.setup.layouts[layout.id]?.steps
    if (steps) layouts[layout.id] = { groups: layout.groups, steps }
  }
  return { ok: true, entry, layouts }
}

/**
 * Serves the project's output folder on loopback. A project (not a bare folder) also gets
 * MotionPad.storage, kept under its game id in the state folder (stateFolder: MPSTUDIO_STATE_DIR or its default),
 * and the page that keeps the last seconds of play as preview-video.mp4.
 * page (a watchPage with eachLoad) tells how the game's page came up in the person's browser.
 * Returns { served, config, addresses, page }.
 */
export async function startPreview(dir, { port = 0, sensor = null, stateFolder, page = watchPage({ eachLoad: true }), log = () => {} } = {}) {
  const config = await openProject(dir)
  const isProject = existsSync(join(dir, PROJECT_FILE))
  // A bare folder has no game id of its own to keep data under, and no place for a video beside its game.json.
  const record = isProject ? async (mp4, played) => {
    const { videoFromPreview } = await import('./video-project.js')
    const answer = await videoFromPreview(config.projectDir, mp4, played)
    log(answer.kept ? `video: ${answer.file} kept from the preview (${answer.facts.seconds} s, ${(answer.facts.bytes / 1024 / 1024).toFixed(2)} MB)` : `video: one from the preview was not kept (${answer.findings.map(f => f.code).join(', ')})`)
    return answer
  } : null
  const storage = isProject ? (request) => answerStorage(config.id, request, { folder: stateFolder, projectDir: config.projectDir }) : null
  const setup = usesPadSetup(config) ? () => previewSetup(config) : null
  const served = await startGameServer({ sensor, storage, setup, record, page, source: projectSource(config), manifest: () => devManifest(config), entry: config.entry, port, log })
  let setupLayouts = []
  if (setup) {
    const now = await setup()
    if (now.ok) setupLayouts = Object.keys(now.layouts)
    else log(`set-up: ${PAD_SETUP_NAME} is not played (${now.reason}); mpstudio check names the step and the piece`)
  }
  const addresses = previewAddresses(served.url, config.pad, setupLayouts, { record: isProject })
  for (const a of addresses) if (a.setup) log(`set-up: ${a.setup}   (${a.layout}: the steps from ${PAD_SETUP_NAME} as a compatible app's lobby plays them, then the game)`)
  if (addresses.some(a => a.players > 1)) log('captain: add &captain=1 to an address to start with the player on seat 1 as the captain, as an app that names one does; keys 1 to 8 then change it, 0 names nobody')
  return { served, config, addresses, page }
}
