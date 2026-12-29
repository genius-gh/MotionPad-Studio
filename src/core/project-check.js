// Check and playtest for a project folder or a .mpsg file, and the status of a project.
import { existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { lstat, mkdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { normalizePad, padProblem, playersListProblem } from './pad.js'
import { extensionOf, hasEnglish, languagesProblem } from './spec.js'
import { coverFinding, devManifest, judgePadSetup, LISTING_NAME, listFiles, minRuntimeFinding, PAD_SETUP_NAME, PROJECT_FILE, readListingSource, readPadSetupSource, readProjectConfig, titleProblem, usesPadSetup, versionProblem } from './package.js'
import { BASE_PLAY, compareVersions } from './pad-setup.js'
import { listingFindings } from './listing-rules.js'
import { coverAdvice } from './cover.js'
import { titleTextProblem } from './package.js'
import { CODES, consolidate, errorMessages, makeFinding, packageRejectedFinding, StudioError } from './findings.js'
import { checkerInfo } from './check.js'
import { readRegularFile } from './confine.js'
import { seatShots } from './shots.js'
import { tagFindings } from './tags.js'
import { exportState } from './history.js'
import { mapSource, projectSource, startGameServer } from './server.js'
import { readPackage } from './zip-read.js'
import { authorKeyInfo, authorKeyInfoFromRecord, keyDir } from './authorkey.js'

/** A project folder with game.json, or a bare folder served as it is (entry index.html). */
/** A report larger than this is not one this tool wrote: status treats it as "never checked". */
const REPORT_READ_CAP = 32 * 1024 * 1024

export async function openProject(dir) {
  if (existsSync(join(dir, PROJECT_FILE))) return readProjectConfig(dir)
  return { id: 'preview', title: basename(resolve(dir)), version: '0', entry: 'index.html', projectDir: resolve(dir), distDir: resolve(dir) }
}

/** Where a project keeps what its checks write. */
export const stateDir = (projectDir) => join(projectDir, '.mpstudio', 'check')

// What a check or a playtest makes in that folder, each before what is in it.
const CHECK_FOLDERS = ['shots', 'session', join('session', 'shots')]

/** Makes the folder a project keeps its check results in, or another one of that kind. A link in the place of `.mpstudio`, of that folder or of one in it is refused, so nothing is written outside the project. */
export async function prepareStateDir(projectDir, name = 'check') {
  const dir = join(projectDir, '.mpstudio', name)
  const inside = name === 'check' ? CHECK_FOLDERS.map(folder => join(dir, folder)) : []
  for (const at of [dirname(dir), dir, ...inside]) {
    const info = await lstat(at).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
    if (info === null && inside.includes(at)) continue
    if (info === null) await mkdir(at)
    else if (info.isSymbolicLink() || !info.isDirectory()) throw new StudioError(`${at} is ${info.isSymbolicLink() ? 'a symbolic link' : 'not a folder'}; ${name === 'check' ? 'the check results are not' : 'nothing is'} written through it`, 'E_SYMLINK', `Remove it (the folder is made again by the next ${name === 'check' ? 'check' : 'export'}).`)
  }
  return dir
}

const THIRD_PARTY_EXTENSIONS = new Set(['.woff2', '.m4a', '.mp3', '.wav'])

/**
 * What game.json and the output folder say about the cover, version, runtime, title and licences, before
 * export has to. Interpretation: "third-party assets" are fonts and sound files in the output
 * (the cover is the author's own listing image, so images do not count) and "dependencies" are
 * the project's package.json dependencies or the godot kit.
 */
export async function metadataFindings(config, files) {
  const found = []
  const title = titleProblem(config.title)
  const titleText = titleTextProblem(config.title)
  if (titleText) found.push(makeFinding('E_TITLE_TEXT', `${PROJECT_FILE}: ${titleText}`, { file: PROJECT_FILE }))
  else if (title) found.push(makeFinding('E_TITLE_LENGTH', `${PROJECT_FILE}: ${title}`, { file: PROJECT_FILE }))
  const version = versionProblem(config.version)
  if (version) found.push(makeFinding('E_VERSION_FORMAT', `${PROJECT_FILE}: ${version}`, { file: PROJECT_FILE }))
  const cover = coverFinding(config.cover, files)
  if (cover) found.push(cover)
  const minRuntime = minRuntimeFinding(config.minRuntime)
  if (minRuntime) found.push(minRuntime)
  let dependencies = config.kit === 'godot' || config.build?.type === 'godot'
  try {
    const pkg = JSON.parse(await readFile(join(config.projectDir, 'package.json'), 'utf8'))
    if (Object.keys(pkg.dependencies ?? {}).length > 0) dependencies = true
  } catch { /* no package.json */ }
  const assets = files.some(f => THIRD_PARTY_EXTENSIONS.has(extensionOf(f)))
  if ((dependencies || assets) && !files.includes('licenses/third_party.txt')) {
    found.push(makeFinding('W_NO_LICENSES', `no licenses/third_party.txt in the output folder, but the game ships ${dependencies ? 'libraries or an engine' : 'fonts or sound files'}`, { file: 'licenses/third_party.txt' }))
  }
  return found
}

/**
 * The findings for a "languages" value (undefined when there is none). Both warnings are advice:
 * a game may be in one language, and that language need not be English.
 */
export function languageFindings(languages, { file } = {}) {
  const where = file ?? 'the manifest'
  if (languages === undefined) return [makeFinding('W_LANG_UNDECLARED', `${where} has no "languages"`, { file })]
  const problem = languagesProblem(languages)
  if (problem) return [makeFinding('E_LANGUAGES_FORMAT', `${where}: ${problem}`, { file })]
  if (!hasEnglish(languages)) return [makeFinding('W_LANG_NO_EN', `${where}: "languages" ${JSON.stringify(languages)} has no English tag (en, en-US, ...)`, { file })]
  return []
}

/**
 * The findings for the project's listing.json. With a candidate they are about the bytes that will
 * be signed; without one, about the file in the project folder.
 */
async function projectListingFindings(config, candidate) {
  const options = { languages: config.languages }
  if (candidate) return listingFindings(candidate.manifest.listing === undefined ? undefined : candidate.data.get(LISTING_NAME), options)
  const source = await readListingSource(config.projectDir)
  if (source.present && source.bytes === null) return [makeFinding('E_LISTING_FILE', `${LISTING_NAME} is not a regular file of at most 64 KiB in the project folder`, { file: LISTING_NAME })]
  return listingFindings(source.present ? source.bytes : undefined, { ...options, project: true })
}

/**
 * W_MIN_PLAY for a package whose minPlay is newer than the first Play; `why` says what needs it.
 * A reminder, not a fault: older versions of the app refuse such a package or do not list it.
 */
export function minPlayFindings(minPlay, why) {
  if (minPlay === undefined || compareVersions(minPlay, BASE_PLAY) <= 0) return []
  return [makeFinding('W_MIN_PLAY', `the package needs MotionPad Play ${minPlay} or newer${why ? ` because ${why}` : ''}: older versions of the app do not show this game`)]
}

/**
 * W_PAD_SETUP_MISSING for each custom layout of `pad` that `setup` (the parsed pad-setup.json, or
 * null) gives no steps for; `none` says why there is no file.
 */
export function missingStepsFindings(pad, setup, { none = 'the package has none', file } = {}) {
  const custom = (pad?.layouts ?? []).filter(l => typeof l !== 'string' && !Object.hasOwn(setup?.layouts ?? {}, l.id))
  return custom.map(l => makeFinding('W_PAD_SETUP_MISSING', `custom layout ${l.id} has no steps in ${PAD_SETUP_NAME}${setup ? '' : ` (${none})`}: a compatible app lays the mats out for it on its own`, { file }))
}

/**
 * The findings for the project's pad-setup.json. source: null when game.json names none
 * ("padSetup"), else { present, bytes } as readPadSetupSource gives it; pad: game.json's pad,
 * already valid. A named file that is missing or that the package reader would refuse is an error;
 * a custom layout without steps and the newer Play a valid file needs are warnings, so a project
 * without the file still exports.
 */
export function padSetupFindings(source, pad) {
  if (source === null) return missingStepsFindings(pad, null, { none: `${PROJECT_FILE} has no "padSetup"`, file: PROJECT_FILE })
  if (!source.present) return [makeFinding('E_PAD_SETUP_FILE', `${PROJECT_FILE} names ${PAD_SETUP_NAME} ("padSetup"), but the project folder has no ${PAD_SETUP_NAME} next to ${PROJECT_FILE}`, { file: PROJECT_FILE })]
  if (source.bytes === null) return [makeFinding('E_PAD_SETUP_FILE', `${PAD_SETUP_NAME} is not a regular file of at most 64 KiB in the project folder`, { file: PAD_SETUP_NAME })]
  const judged = judgePadSetup(source.bytes, pad?.layouts)
  if (!judged.ok) return [makeFinding('E_PAD_SETUP', judged.reason, { file: PAD_SETUP_NAME })]
  return [...missingStepsFindings(pad, judged.setup, { file: PAD_SETUP_NAME }), ...minPlayFindings(judged.minPlay, `it carries ${PAD_SETUP_NAME}`)]
}

/** padSetupFindings on the candidate's bytes when there is one, else on the project folder. */
async function projectPadSetupFindings(config, candidate) {
  if (!candidate) return padSetupFindings(usesPadSetup(config) ? await readPadSetupSource(config.projectDir) : null, config.pad)
  const present = candidate.manifest.padSetup !== undefined
  return padSetupFindings(present ? { present, bytes: candidate.data.get(PAD_SETUP_NAME) } : null, config.pad)
}

/** The /manifest.json a preview serves (see devManifest), made from the candidate's own manifest. */
export function candidateDevManifest(manifest) {
  const { format, formatVersion, apiVersion, id, title, version, entry, pad, languages, assets, files } = manifest
  return Buffer.from(JSON.stringify({ format, formatVersion, apiVersion, id, title, version, entry, ...(pad !== undefined ? { pad } : {}), ...(languages !== undefined ? { languages } : {}), assets, files: files.map(f => ({ path: f.path, size: f.size })) }))
}

/**
 * The whole check on a project folder or a .mpsg. Returns { errors, report, outDir } or, for a
 * package the reader rejects, { rejected: true, errors }.
 */
export async function checkTarget(target, { outDir, sessionAudio = false, sessionShots, limits, candidate, config: given } = {}) {
  let files
  let serve
  let attract
  const pre = []
  if (!existsSync(target)) throw new StudioError(`${resolve(target)} does not exist`, 'E_PROJECT_MISSING', CODES.E_PROJECT_MISSING.next)
  const isFile = statSync(target).isFile()
  outDir ??= isFile ? join(tmpdir(), `mpstudio-check-${process.pid}`) : stateDir(resolve(target))
  if (!isFile && outDir === stateDir(resolve(target))) await prepareStateDir(resolve(target))
  if (isFile) {
    const r = readPackage(await readFile(target), { limits })
    if (!r.ok) {
      const rejected = packageRejectedFinding(r)
      return { errors: [rejected.message], findings: [rejected], report: null, outDir, rejected: true, checker: checkerInfo(limits) }
    }
    files = r.files
    attract = r.attract
    pre.push(...languageFindings(r.manifest.languages))
    pre.push(...listingFindings(r.manifest.listing === undefined ? undefined : r.files.get(LISTING_NAME), { languages: r.manifest.languages }))
    pre.push(...coverAdvice(r.manifest.cover, r.files))
    pre.push(...missingStepsFindings(r.manifest.pad, r.padSetup))
    pre.push(...minPlayFindings(r.manifest.minPlay, r.manifest.padSetup !== undefined ? `it carries ${PAD_SETUP_NAME}` : undefined))
    serve = { source: mapSource(r.files), manifest: () => r.manifestBytes, entry: r.manifest.entry }
  } else {
    // The configuration the caller already read is the one to check; game.json is not read a second time.
    const config = given ?? await openProject(target)
    attract = config.attract === true
    const playersProblem = playersListProblem(config.players, config.pad)
    if (playersProblem) pre.push(makeFinding('E_PLAYERS_LIST', playersProblem, { file: PROJECT_FILE }))
    // With a candidate (export) the checks, the playtest and the sound run all use the bytes that
    // will be signed, not a second read of the output folder.
    const listed = candidate ? { files: candidate.manifest.files.map(f => f.path), findings: [] } : await listFiles(config.distDir, { projectDir: config.projectDir, padSetup: usesPadSetup(config) })
    pre.push(...listed.findings)
    files = candidate ? new Map(candidate.data) : new Map()
    if (!candidate) for (const path of listed.files) files.set(path, await readFile(join(config.distDir, path)))
    if (existsSync(join(config.projectDir, PROJECT_FILE))) {
      if (!listed.files.includes(config.entry)) pre.push(makeFinding('E_ENTRY_MISSING', `entry ${config.entry} is not in the output folder`, { file: config.entry }))
      pre.push(...await metadataFindings(config, listed.files))
      pre.push(...tagFindings(config.tags))
      pre.push(...languageFindings(config.languages, { file: PROJECT_FILE }))
      pre.push(...await projectListingFindings(config, candidate))
      pre.push(...await projectPadSetupFindings(config, candidate))
      pre.push(...coverAdvice(config.cover, files))
    }
    serve = candidate
      ? { source: mapSource(candidate.data), manifest: () => candidateDevManifest(candidate.manifest), entry: config.entry }
      : { source: projectSource(config), manifest: () => devManifest(config), entry: config.entry }
  }
  const { runCheck } = await import('./check.js')
  const report = await runCheck({ files, serve, outDir, sessionAudio, sessionShots, limits, attract, extraFindings: pre })
  return { errors: report.errors, findings: report.findings, report, outDir, checker: report.checker }
}

/**
 * One headless session on a project folder, nothing else: no static scan, no sound files.
 * shots: steps from shots.js; the session then follows them and writes <outDir>/shots/<name>.png.
 * The result also has `evidence` (what each step did, see evidence.js) and `overview` (the session's
 * pictures in one, see overview.js; null when it could not be drawn).
 */
export async function playtestProject(dir, { outDir, shots, layoutId } = {}) {
  const config = await openProject(dir)
  if (layoutId !== undefined && !normalizePad(config.pad).layouts.some(l => l.id === layoutId)) {
    throw new Error(`layout "${layoutId}" is not declared in ${PROJECT_FILE}; declared: ${normalizePad(config.pad).layouts.map(l => l.id).join(', ')}`)
  }
  const seated = shots && seatShots(shots, padProblem(config.pad) ? undefined : config.pad, layoutId)
  outDir ??= stateDir(resolve(dir))
  if (outDir === stateDir(resolve(dir))) await prepareStateDir(resolve(dir))
  else await mkdir(outDir, { recursive: true })
  const served = await startGameServer({ source: projectSource(config), manifest: () => devManifest(config), entry: config.entry })
  try {
    const { playtest } = await import('./check.js')
    const result = await playtest(served, { outDir, shots: seated, layoutId, evidence: true, ...(shots ? { timeoutMs: 180000 } : {}) })
    const found = [...result.findings]
    const pictures = [...result.pictures ?? []]
    // A shots script is a keyboard script; without one the session also runs the way a compatible app runs it.
    if (!shots && !padProblem(config.pad)) {
      const { devicePasses, keyboardSummary } = await import('./host-session.js')
      const id = layoutId ?? normalizePad(config.pad).layouts[0].id
      const device = await devicePasses(served, { pad: config.pad, layoutIds: [id], outDir, keyboard: new Map([[id, keyboardSummary(result)]]) })
      found.push(...device.findings)
      result.notes.push(...device.notes)
      Object.assign(result, { host: device.host, screens: device.screens })
      pictures.push(...device.host.map(h => ({ label: 'as an app runs it', file: h.screenshot })), ...device.screens.map(s => ({ label: `${s.name}, ${s.width}x${s.height}`, file: s.screenshot })))
    }
    const { writeOverview } = await import('./overview.js')
    result.overview = await writeOverview(pictures, join(outDir, `overview${layoutId ? `-${layoutId}` : ''}.jpg`))
    const findings = consolidate(found)
    return { ...result, findings, errors: errorMessages(findings), outDir, checker: checkerInfo() }
  } finally {
    await served.close()
  }
}

/** What a person or an agent needs to know about a project right now. */
/** `keyAccess: 'record-only'` reads the key's sidecar and directory entry and never opens the key file (the MCP tools use it). */
export async function projectStatus(dir, { keyFolder, keyAccess } = {}) {
  const config = await readProjectConfig(dir)
  const dist = await stat(config.distDir).then(s => s.isDirectory(), () => false)
  let distFiles = 0
  let distBytes = 0
  if (dist) {
    const { files } = await listFiles(config.distDir, { padSetup: usesPadSetup(config) })
    distFiles = files.length
    for (const f of files) distBytes += (await stat(join(config.distDir, f))).size
  }
  let lastCheck = null
  try {
    const path = join(stateDir(config.projectDir), 'report.json')
    const read = await readRegularFile(path, { maxBytes: REPORT_READ_CAP })
    const report = JSON.parse(read.bytes.toString('utf8'))
    if (typeof report.ok !== 'boolean' || !Array.isArray(report.errors) || !Array.isArray(report.warnings)) throw new Error('not a check report')
    lastCheck = { ok: report.ok, errors: report.errors.length, warnings: report.warnings.length, at: read.info.mtime.toISOString() }
  } catch { /* never checked */ }
  const folder = keyDir(keyFolder)
  const authorKey = keyAccess === 'record-only' ? await authorKeyInfoFromRecord(folder) : await authorKeyInfo(folder)
  const exported = await exportState(config, { keyFolder: folder })
  return {
    id: config.id,
    title: config.title,
    version: config.version,
    kit: config.kit ?? null,
    hasBuildStep: config.build !== undefined,
    buildType: config.build === undefined ? null : (config.build.type ?? 'esbuild'),
    dist: { exists: dist, files: distFiles, bytes: distBytes },
    lastCheck,
    authorKeyPresent: authorKey.present,
    authorKey,
    lastSignedBy: config.lastSignedBy ?? null,
    tags: Array.isArray(config.tags) ? config.tags.filter(t => typeof t === 'string').slice(0, 10) : null,
    lastExport: exported.last,
    changedSinceExport: exported.changedSinceExport,
    versionBumpedSinceExport: exported.versionBumped,
  }
}
