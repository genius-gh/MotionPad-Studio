// `mpstudio clean`: removes what a build and a check leave in a project folder, so a repository
// holding the project (or a content check over it) sees only the author's own files.
import { rm, stat } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { assertOwned } from './output-folder.js'
import { readProjectConfig } from './package.js'

const inside = (root, path) => path !== root && path.startsWith(root + sep)

/**
 * What would go: the build output folder (only when game.json has a build step), .mpstudio/ (check reports and screenshots), and the
 * Godot project's .godot/ import cache. Packages (*.mpsg) and the author's sources stay.
 */
export async function cleanTargets(projectDir) {
  const config = await readProjectConfig(projectDir)
  const root = resolve(config.projectDir)
  // Same rule as the build: a dist that is, holds or sits inside a source folder is refused by readProjectConfig.
  const dist = resolve(config.distDir)
  // Without a build step the output folder is the game's own files, not build output.
  const targets = [join(root, '.mpstudio')]
  if (config.build !== undefined) targets.push(dist)
  if (config.build?.type === 'godot') targets.push(join(root, config.build.project ?? 'project', '.godot'))
  return { root, targets: targets.map(t => resolve(t)).filter(t => inside(root, t)) }
}

/** Returns { removed: [relative paths] }; a folder that is not there is skipped. */
export async function cleanProject(projectDir) {
  const { root, targets } = await cleanTargets(projectDir)
  // Refuse before anything is removed; the build output folder is the one target that may hold the author's files.
  const config = await readProjectConfig(projectDir)
  if (config.build !== undefined) await assertOwned(resolve(config.distDir), config.dist ?? 'dist')
  const removed = []
  for (const target of targets) {
    if (!(await stat(target).then(() => true, () => false))) continue
    await rm(target, { recursive: true, force: true })
    removed.push(relative(root, target).split(sep).join('/'))
  }
  return { removed }
}
