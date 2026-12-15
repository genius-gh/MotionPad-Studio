// A build owns its output folder only when it made it: the folder is absent, empty, or carries
// the stamp a previous build wrote. Anything else may hold work the build never saw (a .git
// folder, docs, an author's own folder), and the build and `clean` refuse to empty it.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const STAMP = '.mpstudio-build'

/** Throws unless `dir` is absent, empty or stamped. */
export async function assertOwned(dir, label = dir) {
  let names
  try {
    names = await readdir(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return
    if (error.code === 'ENOTDIR') throw new Error(`game.json: "dist" (${label}) is a file, not a folder`)
    throw error
  }
  if (names.length === 0 || names.includes(STAMP)) return
  throw new Error(`${label} is not empty and was not made by a build, so mpstudio will not empty it (it may hold your own files). Choose another "dist" folder in game.json, or empty ${label} yourself.`)
}

/** Empties the output folder (after assertOwned) and leaves a fresh stamp in it. */
export async function prepareOutput(dir, label = dir) {
  await assertOwned(dir, label)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, STAMP), 'made by mpstudio build; mpstudio build and clean may empty this folder\n')
}
