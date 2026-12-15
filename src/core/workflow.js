// The steps the command line and the MCP server share, so neither carries its own copy.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { buildProject } from './build.js'
import { normalizePad } from './pad.js'
import { devManifest, PROJECT_FILE, readProjectConfig } from './package.js'
import { checkTarget, openProject, playtestProject } from './project-check.js'
import { answerStorage } from './preview-saves.js'
import { folderSource, startGameServer } from './server.js'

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
 * as the layout and the game allow (`players=<n>` in the address gives fewer).
 */
export function previewAddresses(base, pad) {
  const normal = normalizePad(pad)
  if (normal.layouts.length === 1 && normal.players.max === 1) return [{ layout: normal.layouts[0].id, players: 1, url: base }]
  return normal.layouts.map((layout) => {
    const players = Math.min(normal.players.max, layout.groups.length)
    return { layout: layout.id, players, url: `${base}?layout=${layout.id}&players=${players}` }
  })
}

/**
 * Serves the project's output folder on loopback. A project (not a bare folder) also gets
 * MotionPad.storage, kept under its game id in the state folder (stateFolder: MPSTUDIO_STATE_DIR or its default). Returns { served, config, addresses }.
 */
export async function startPreview(dir, { port = 0, sensor = null, stateFolder, log = () => {} } = {}) {
  const config = await openProject(dir)
  // A bare folder has no game id of its own to keep data under.
  const storage = existsSync(join(dir, PROJECT_FILE)) ? (request) => answerStorage(config.id, request, { folder: stateFolder, projectDir: config.projectDir }) : null
  const served = await startGameServer({ sensor, storage, source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry, port, log })
  return { served, config, addresses: previewAddresses(served.url, config.pad) }
}
