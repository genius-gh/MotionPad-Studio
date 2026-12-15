// Reads a game project (game.json) and builds a signed .mpsg from its output folder.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { lstat, readFile, readdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { confineProject, readConfinedFile, readRegularFile } from './confine.js'
import { signManifest } from './keys.js'
import { padProblem } from './pad.js'
import { tagErrors } from './tags.js'
import { LISTING_MAX_BYTES, listingErrors } from './listing-rules.js'
import { makeFinding, StudioError } from './findings.js'
import { API_VERSIONS, DEFLATE_EXTENSIONS, FORMAT, FORMAT_VERSIONS, GAME_ID, LIMITS, LISTING_NAME, MANIFEST_NAME, MIME, SIG_NAME, extensionOf, languagesProblem, pathAdvice, pathProblem, suggestPath } from './spec.js'
import { writeZip } from './zip-write.js'

export const PROJECT_FILE = 'game.json'
// The older plain-text listing draft; it never goes into a package, wherever the output folder is.
export const LISTING_FILE = 'LISTING.md'
export { LISTING_NAME }

// The one place the version is written is package.json.
export const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version
export const STUDIO_VERSION = `mpstudio ${VERSION}`

// Dotted numbers with an optional pre-release tag: 1, 1.2, 1.2.3, 1.2.3.4, 1.2.3-beta.1.
export const VERSION_PATTERN = /^\d{1,9}(?:\.\d{1,9}){0,3}(?:-[0-9A-Za-z][0-9A-Za-z.-]{0,30})?$/
export const COVER_EXTENSIONS = Object.freeze(['.png', '.jpg', '.webp'])

/** Why game.json's version is not acceptable, or null. */
export const versionProblem = (version) => (typeof version === 'string' && VERSION_PATTERN.test(version) ? null : `version ${JSON.stringify(version)} is not like 1.2.3 or 1.2.3-beta.1`)

/** Why game.json's title is not acceptable, or null. */
export const titleProblem = (title) => (typeof title === 'string' && title.length >= 1 && title.length <= LIMITS.stringChars ? null : `title must be 1 to ${LIMITS.stringChars} characters`)

/** The finding for a cover that is not in the file list or not an image type the stores take, or null. */
export function coverFinding(cover, files) {
  if (cover === undefined) return null
  if (typeof cover !== 'string' || !files.includes(cover)) return makeFinding('E_COVER_MISSING', `cover ${cover} is not in the output folder`, { file: typeof cover === 'string' ? cover : undefined })
  if (!COVER_EXTENSIONS.includes(extensionOf(cover))) return makeFinding('E_COVER_TYPE', `cover ${cover} is not a ${COVER_EXTENSIONS.join(', ')} image`, { file: cover })
  return null
}

/** Reads and checks <projectDir>/game.json. Returns the config with `distDir` resolved. */
export async function readProjectConfig(projectDir) {
  const path = join(projectDir, PROJECT_FILE)
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw new StudioError(`no ${PROJECT_FILE} in ${resolve(projectDir)}: this is not a game project folder`, 'E_PROJECT_MISSING', 'Run the command in the folder that holds game.json, or make a new project with `mpstudio create <dir>`.')
    throw new Error(`cannot read ${path}: ${error.message}`)
  }
  return parseProjectConfig(text, projectDir)
}

/** The checks of readProjectConfig on game.json text a caller has read itself (with its own limits). */
export async function parseProjectConfig(text, projectDir) {
  const path = join(projectDir, PROJECT_FILE)
  let config
  try {
    config = JSON.parse(text)
  } catch (error) {
    throw new Error(`cannot read ${path}: ${error.message}`)
  }
  for (const key of ['id', 'title', 'version', 'entry']) {
    if (typeof config[key] !== 'string' || config[key] === '') throw new Error(`${PROJECT_FILE}: "${key}" must be a non-empty string`)
  }
  if (config.entry.includes('/')) throw new Error(`${PROJECT_FILE}: "entry" must be a page at the top of the output folder, not in a subfolder (got ${JSON.stringify(config.entry)})`)
  if (!GAME_ID.test(config.id)) throw new Error(`${PROJECT_FILE}: "id" must be 1 to 32 characters: lower-case letters, digits, - and _ (got ${JSON.stringify(config.id)})`)
  await confineProject(projectDir, config)
  const pad = padProblem(config.pad)
  if (pad) throw new Error(`${PROJECT_FILE}: ${pad}`)
  return { ...config, projectDir: resolve(projectDir), distDir: resolve(projectDir, config.dist ?? 'dist') }
}

/** [code, message, extra] for a path pathProblem refuses; the same one `check` and `listFiles` give. */
export function pathFinding(path, why) {
  const message = pathAdvice(path, why)
  if (why.startsWith('characters outside')) return ['E_FILENAME_CASE', message, { file: path, key: path, next: `Rename it to "${suggestPath(path)}" and update every reference to it.` }]
  return [why === 'too long' ? 'E_FILENAME_LENGTH' : 'E_FILENAME_INVALID', message, { file: path, key: path }]
}

/**
 * The project's listing.json: { present: false }, { present: true, bytes } or, for a link, a
 * folder or a file over the cap, { present: true, bytes: null }. A budget ({ bytes }) is charged
 * for what is read.
 */
export async function readListingSource(projectDir, { budget } = {}) {
  const path = join(projectDir, LISTING_NAME)
  const present = await lstat(path).then(() => true, (error) => { if (error.code === 'ENOENT') return false; throw error })
  if (!present) return { present }
  const read = await readConfinedFile(projectDir, path, { maxBytes: LISTING_MAX_BYTES })
  if (read !== null && budget) {
    if (read.length > budget.bytes) throw new Error('the project is larger than the read budget')
    budget.bytes -= read.length
  }
  return { present, bytes: read }
}

/**
 * Every file under dir as a package path, sorted. Names starting with "." are skipped (editor
 * and OS litter), and so are LISTING.md and listing.json at the top: the package's listing.json
 * is taken from the project folder. A listing.json at the top of an output folder that is not
 * the project folder (`projectDir`) is reported. Returns { files: [path], problems: [message], findings }.
 */
export async function listFiles(dir, { projectDir } = {}) {
  const files = []
  const problems = []
  const findings = []
  const problem = (code, message, extra) => { problems.push(message); findings.push(makeFinding(code, message, extra)) }
  async function walk(sub) {
    const entries = await readdir(join(dir, sub), { withFileTypes: true })
    for (const entry of entries) {
      if (!sub && entry.name === LISTING_NAME && projectDir !== undefined && resolve(dir) !== resolve(projectDir)) {
        problem('E_LISTING_IN_OUTPUT', `${LISTING_NAME} is at the top of the output folder; the package's ${LISTING_NAME} is taken from the project folder, next to ${PROJECT_FILE}`, { file: LISTING_NAME })
      }
      if (entry.name.startsWith('.') || (!sub && (entry.name === LISTING_FILE || entry.name === LISTING_NAME))) continue
      const rel = sub ? `${sub}/${entry.name}` : entry.name
      if (entry.isSymbolicLink()) problem('E_SYMLINK', `${rel}: symbolic links are not packed`, { file: rel })
      else if (entry.isDirectory()) await walk(rel)
      else if (entry.isFile()) files.push(rel)
    }
  }
  await walk('')
  files.sort()
  for (const path of files) {
    const why = pathProblem(path)
    if (why) problem(...pathFinding(path, why))
    else if (!Object.hasOwn(MIME, extensionOf(path))) problem('E_EXTENSION', `${path}: extension ${extensionOf(path) || '(none)'} is not on the whitelist`, { file: path, key: path })
    if (path === MANIFEST_NAME || path === SIG_NAME) problem('E_RESERVED_NAME', `${path}: reserved name at the package root`, { file: path })
  }
  return { files, problems, findings }
}

/** Builds the manifest object and the data of every file, in package order (entry first). */
export async function collectPackage(config, { budget } = {}) {
  const { files, problems } = await listFiles(config.distDir, { projectDir: config.projectDir })
  if (problems.length) throw new Error(`cannot export:\n  ${problems.join('\n  ')}`)
  if (!files.includes(config.entry)) throw new Error(`entry ${config.entry} is not in ${config.distDir}`)
  {
    const cover = coverFinding(config.cover, files)
    if (cover) throw new Error(cover.message)
  }
  const tagProblems = tagErrors(config.tags)
  if (config.tags !== undefined && tagProblems.length) throw new Error(`cannot export: ${tagProblems.join('; ')}`)
  const languages = config.languages === undefined ? null : languagesProblem(config.languages)
  if (languages) throw new Error(`cannot export: ${PROJECT_FILE}: ${languages}`)
  const listing = await readListingSource(config.projectDir, { budget })
  if (listing.present && listing.bytes === null) throw new Error(`cannot export: ${LISTING_NAME} is not a regular file of at most ${LISTING_MAX_BYTES} bytes in the project folder`)
  if (listing.present) {
    const errors = listingErrors(listing.bytes, { languages: config.languages })
    if (errors.length) throw new Error(`cannot export: ${errors.join('; ')}`)
  }
  const ordered = [config.entry, ...files.filter(f => f !== config.entry)]
  if (listing.present) ordered.push(LISTING_NAME)
  ordered.splice(1, Infinity, ...ordered.slice(1).sort())
  const data = new Map()
  const list = []
  // With a budget ({ bytes }, shared with other readers) the sizes are summed first and each file is
  // read only up to the size it had then, so the whole read stays inside what the budget has left.
  const sizes = new Map()
  if (budget) {
    let sum = 0
    for (const path of ordered) { if (path === LISTING_NAME && listing.present) continue; const size = (await stat(join(config.distDir, path))).size; sizes.set(path, size); sum += size }
    if (sum > budget.bytes) throw new Error('the output folder is larger than the read budget')
    budget.bytes -= sum
  }
  for (const path of ordered) {
    let bytes
    if (path === LISTING_NAME && listing.present) {
      bytes = listing.bytes
    } else if (budget) {
      const read = await readRegularFile(join(config.distDir, path), { maxBytes: sizes.get(path) })
      if (read === null) throw new Error(`${path} changed or is not a plain file`)
      bytes = read.bytes
    } else {
      bytes = await readFile(join(config.distDir, path))
    }
    data.set(path, bytes)
    list.push({ path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  const manifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSIONS.at(-1),
    apiVersion: API_VERSIONS.at(-1),
    id: config.id,
    title: config.title,
    version: config.version,
    players: config.players ?? [1],
    ...(config.pad !== undefined ? { pad: config.pad } : {}),
    orientation: config.orientation ?? 'landscape',
    logicalSize: config.logicalSize ?? { width: 1920, height: 1080 },
    entry: config.entry,
    ...(config.cover !== undefined ? { cover: config.cover } : {}),
    ...(config.tags !== undefined ? { tags: [...config.tags] } : {}),
    ...(config.languages !== undefined ? { languages: [...config.languages] } : {}),
    ...(listing.present ? { listing: LISTING_NAME } : {}),
    ...(config.minRuntime !== undefined ? { minRuntime: config.minRuntime } : {}),
    assets: { groups: config.assets?.groups ?? {} },
    studioVersion: STUDIO_VERSION,
    files: list,
  }
  return { manifest, data }
}

/** Signs the manifest and writes the zip. Returns the archive bytes. */
export function buildPackage(manifest, data, privateKey) {
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  const sig = Buffer.from(signManifest(manifestBytes, privateKey), 'ascii')
  return writeZip([
    { name: MANIFEST_NAME, data: manifestBytes, method: 0 },
    { name: SIG_NAME, data: sig, method: 0 },
    ...manifest.files.map(f => ({ name: f.path, data: data.get(f.path), method: DEFLATE_EXTENSIONS.has(extensionOf(f.path)) ? 8 : 0 })),
  ])
}

/**
 * The /manifest.json that preview and an unpacked check serve: the fields the runtime reads
 * (files with sizes, assets.groups), built from the folder as it is now, problems or not.
 */
export async function devManifest(config) {
  const { files } = await listFiles(config.distDir)
  const list = []
  for (const path of files) list.push({ path, size: (await stat(join(config.distDir, path))).size })
  return Buffer.from(JSON.stringify({
    format: FORMAT, formatVersion: FORMAT_VERSIONS.at(-1), apiVersion: API_VERSIONS.at(-1),
    id: config.id, title: config.title, version: config.version, entry: config.entry,
    ...(config.pad !== undefined ? { pad: config.pad } : {}),
    ...(config.languages !== undefined ? { languages: config.languages } : {}),
    assets: { groups: config.assets?.groups ?? {} }, files: list,
  }))
}
