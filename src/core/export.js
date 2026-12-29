// The export pipeline: build, check (with the whole-session sound run), manifest and the candidate
// package, a summary of exactly what will be signed, the person's yes, and only then the key: sign
// that same candidate, read it back with the import rules, write <id>.mpsg. The project's own code
// runs during build and check, so no key is loaded before the person has said yes.
import { createHash, randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { link, lstat, open, rename, rm } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { authorKeyInfo, keyDir, KEY_FILE, loadAuthorKey, noteAuthorKey } from './authorkey.js'
import { buildProject } from './build.js'
import { sessionSound } from './check.js'
import { buildPackage, collectPackage, PAD_SETUP_NAME, PROJECT_FILE, readProjectConfig } from './package.js'
import { fingerprint, originKey, rawPublicKey } from './keys.js'
import { candidateDigest, readHistory, recordExport } from './history.js'
import { isDefaultKeyFolder } from './key-folder.js'
import { readCapped } from './confine.js'
import { withLock } from './lockfile.js'
import { checkTarget, minPlayFindings } from './project-check.js'
import { coverAdvice } from './cover.js'
import { AUTO_PATH, judgePreviewVideo, placeVideo, recordAuto, videoNotices } from './export-video.js'
import { readPackage } from './zip-read.js'
import { findingFromError, StudioError } from './findings.js'
import { fingerprintText, plain, wrapped } from './terminal.js'
import { writeTrouble } from './whole-file.js'

export { candidateDigest, plain }

const statOrNull = (path) => lstat(path).then(s => s, (error) => { if (error.code === 'ENOENT') return null; throw error })

/** What makes a file this object and not another: checked again when the person's yes is acted on. */
const identityOf = (s) => ({ dev: s.dev, ino: s.ino, size: s.size, mtimeMs: s.mtimeMs })
const sameObject = (a, s) => s !== null && a.dev === s.dev && a.ino === s.ino && a.size === s.size && a.mtimeMs === s.mtimeMs

const CHANGED = 'the project changed while it was being checked; run export again'

const mib = (n) => `${(n / 1024 / 1024).toFixed(2)} MiB`

const NO_BACKUP_WARNING = 'this author key has never been backed up. If it is lost you cannot update games you have already shared.'

async function unlockKey(keyFolder, askPassphrase) {
  try {
    return await loadAuthorKey(keyFolder)
  } catch (error) {
    if (error.code !== 'KEY_PASSPHRASE_REQUIRED' || !askPassphrase) throw error
  }
  for (let attempt = 1; ; attempt++) {
    try {
      return await loadAuthorKey(keyFolder, { passphrase: await askPassphrase() })
    } catch (error) {
      if (error.code !== 'KEY_WRONG_PASSPHRASE' || attempt >= 3) throw error
    }
  }
}

const NOFOLLOW = (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
const MAX_PROJECT_FILE = 1024 * 1024

/** Records which key last signed the project, without disturbing the rest of game.json. */
export async function rememberSigner(projectDir, print) {
  await updateProjectFile(projectDir, (raw) => (raw.lastSignedBy === print ? null : { ...raw, lastSignedBy: print }))
}

/**
 * Rewrites game.json as change(raw) returns it (null: leave it). The update runs under a lock,
 * reads the file through a handle that is checked before it is read, writes a new file next to it
 * and renames that over it only when game.json is still the file that was read (otherwise it reads
 * again, a few times): a half-written game.json never exists, a link put in its place is replaced
 * and not written through, and an edit made meanwhile is not lost.
 */
export async function updateProjectFile(projectDir, change) {
  const path = join(projectDir, PROJECT_FILE)
  await withLock(path, async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = await lstat(path)
      if (!before.isFile()) throw new Error(`${PROJECT_FILE} is not a regular file`)
      const handle = await open(path, constants.O_RDONLY | NOFOLLOW)
      let raw
      let info
      try {
        info = await handle.stat()
        if (!info.isFile() || info.dev !== before.dev || info.ino !== before.ino || info.size > MAX_PROJECT_FILE) throw new Error(`${PROJECT_FILE} is not a regular file of at most 1 MiB`)
        const bytes = await readCapped(handle, MAX_PROJECT_FILE)
        if (bytes === null) throw new Error(`${PROJECT_FILE} is larger than 1 MiB`)
        raw = JSON.parse(bytes.toString('utf8'))
      } finally {
        await handle.close()
      }
      const next = change(raw)
      if (next === null) return
      const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
      let created = false
      try {
        const out = await open(tmp, 'wx', info.mode & 0o777)
        created = true
        try { await out.writeFile(`${JSON.stringify(next, null, 2)}\n`) } finally { await out.close() }
        const now = await lstat(path)
        if (!sameObject(identityOf(info), now)) continue
        await rename(tmp, path)
        return
      } finally {
        if (created) await rm(tmp, { force: true })
      }
    }
    throw new Error(`${PROJECT_FILE} kept changing while it was being updated`)
  })
}

/**
 * Writes the package to a new file in the destination folder first, then commits it under its
 * final name: without `replace` by a link that fails if the name exists, so nothing is ever
 * replaced and a failed write leaves no partial file at the final name; with `replace` by a rename,
 * only when the existing file is still the one the person was shown (`identity`).
 * Returns { leftover } when the package is in place but the temporary file could not be removed.
 */
export async function writePackage(path, bytes, { replace, identity, tempSuffix = () => randomBytes(4).toString('hex'), link: linkFile = link }) {
  const tmp = join(dirname(path), `.${basename(path)}.${tempSuffix()}.tmp`)
  let created = false
  try {
    const out = await open(tmp, 'wx', 0o666)
    created = true
    try { await out.writeFile(bytes); await out.sync() } finally { await out.close() }
    if (replace) {
      if (!sameObject(identity, await statOrNull(path))) throw new Error(`${plain(path, Infinity, { keepEdges: true })} is not the file you were shown (it was changed or replaced); nothing was replaced`)
      await rename(tmp, path)
      return {}
    }
    try {
      await linkFile(tmp, path)
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error(`${plain(path, Infinity, { keepEdges: true })} appeared while exporting; nothing was replaced`)
      throw new Error(`this file system cannot place the package safely (${error.code ?? error.message}); nothing was written. Choose another folder, on a file system that allows links`)
    }
  } catch (error) {
    if (created) await rm(tmp, { force: true })
    throw error
  }
  try {
    await rm(tmp)
    return {}
  } catch {
    return { leftover: tmp }
  }
}

/**
 * confirm(summaryLines, { replace, summary }) -> Promise<boolean> is the person's yes; `summary` is the same
 * content as separate fields ({ title, id, version, files, sizeBytes, output (file name), keyFingerprint, cover, tags, notes, replacing }); it is asked after the
 * checks passed and before any key is opened. log(line) reports progress.
 * overwrite: the person asked to replace an existing output; without it an existing output stops
 * the export before anything is built.
 * autoVideo: false leaves a game that can show itself, in a project without a video, without one.
 * stateFolder: where the export history is kept (default: MPSTUDIO_STATE_DIR, else beside the key folder).
 * askPassphrase() -> Promise<string> is called when the key is protected (a terminal only).
 * confirmNoBackup(lines) -> Promise<boolean> is asked before a key that was never backed up signs;
 * without it the warning is only added to the notices.
 * Returns { ok: true, path, size, sha256, fingerprint, originKey, reportPath, notices, video, recordFailed? }
 * (video: { state: 'none' | 'copied' | 'refused' | 'failed', path?, size?, codes?, auto? }, the preview video beside
 * the package, auto when the export recorded it; recordFailed: the package is written but game.json could not be updated) or
 * { ok: false, reason, errors? }.
 */
export async function exportGame({ projectDir, keyFolder, stateFolder, out, overwrite = false, autoVideo = true, confirm, askPassphrase, confirmNoBackup, log = () => {}, hooks = {} }) {
  const p = await prepareExport({ projectDir, keyFolder, stateFolder, out, overwrite, autoVideo, log, hooks })
  if (!p.ok) return p
  if (!(await confirm(p.summary, { replace: p.replacing, summary: p.facts }))) return { ok: false, reason: 'cancelled' }
  const opened = await openForSigning(p.folder, p.info, { prepared: [p], askPassphrase, confirm, confirmNoBackup, log })
  if (!opened.ok) return opened
  return p.finish(opened)
}

/**
 * Everything before the key: the existing-output rule, build, check, the candidate and its summary.
 * The project's own code runs here, so no key is open. Returns { ok: false, reason, errors? } or
 * { ok: true, summary, facts, replacing, info, folder, config, notices, unchanged(), finish(opened) }:
 * unchanged() collects the project again and says whether it still matches the candidate;
 * finish signs exactly the candidate with the key openForSigning opened, reads it back, writes it
 * and records it.
 */
export async function prepareExport({ projectDir, keyFolder, stateFolder, out, overwrite = false, autoVideo = true, log = () => {}, hooks = {} }) {
  const config = await readProjectConfig(projectDir)
  const folder = keyDir(keyFolder)
  const notices = []
  const path = resolve(out ?? join(projectDir, `${config.id}.mpsg`))
  const existing = await statOrNull(path)
  const replacing = existing !== null
  if (replacing && !overwrite) return { ok: false, reason: `${plain(path, Infinity, { keepEdges: true })} already exists; nothing was built or written. Pass --overwrite to replace it (you will be asked to confirm)` }
  const info = await authorKeyInfo(folder)
  if (!info.present) throw new Error(`no author key at ${join(folder, KEY_FILE)}; run "mpstudio keygen" first`)
  if (info.fingerprint && config.lastSignedBy && config.lastSignedBy !== info.fingerprint) notices.push(keyChangeWarning(config.lastSignedBy, info.fingerprint))
  for (const n of notices) log(n)

  log('1/5 build')
  const built = await buildProject(config)
  log(built.built ? `built ${built.files.length} files into ${plain(config.distDir, Infinity)}` : `no build step; using ${plain(config.distDir, Infinity)} as it is`)

  log('2/5 check (static scan, playtest per layout, sound files, then a second run that measures all sound the game plays)')
  // The candidate is read once, before the checks, and the checks (static, playtest, sound run) all
  // take their bytes and their configuration from it. The folder is collected again afterwards only to
  // notice an edit made while the export ran.
  let candidate = null
  let candidateError
  try { candidate = await collectPackage(config) } catch (error) { candidateError = error }
  const digest = candidate ? candidateDigest(candidate.manifest, candidate.data) : null
  await hooks.beforeCheck?.()
  const result = await checkTarget(projectDir, { sessionAudio: true, candidate, config })
  // Each error as one line with its code and what to do: whoever exports sees no other output of the check.
  const errors = result.findings.filter(f => f.severity === 'error').map(f => plain(`${f.code}: ${f.message} (next: ${f.next})`, 2000))
  for (const e of errors) log(`error: ${e}`)
  if (errors.length) return { ok: false, reason: 'the check failed; nothing was written', errors }
  if (!candidate) throw candidateError
  if (result.report.sessionHeard === false) notices.push(`warning: ${sessionSound(result.report).say}`)
  let video = await judgePreviewVideo(config.projectDir).catch(error => ({ state: 'failed', why: error.message }))
  if (video.state === 'none' && candidate.manifest.attract === true && autoVideo) {
    video = await recordAuto(config.projectDir, candidate, { log }).catch(error => ({ state: 'none', missed: [findingFromError(error)] }))
  }
  if (video.state !== 'none') log(`preview video: ${video.state === 'good' ? 'it can be used' : 'it cannot be used; the export goes on without it'}`)
  notices.push(...videoNotices(video))

  log('3/5 manifest and zip')
  const unchanged = async () => {
    const again = await collectPackage(config)
    return candidateDigest(again.manifest, again.data) === digest
  }
  if (!(await unchanged().catch(() => false))) return { ok: false, reason: CHANGED }
  const { manifest, data } = candidate
  for (const f of minPlayFindings(manifest.minPlay, manifest.padSetup !== undefined ? `it carries ${PAD_SETUP_NAME}` : undefined)) notices.push(`warning: ${f.message}`)
  for (const f of coverAdvice(manifest.cover, data)) notices.push(`warning: ${f.message}`)
  const total = manifest.files.reduce((s, f) => s + f.size, 0)
  const tags = Array.isArray(manifest.tags) && manifest.tags.length ? manifest.tags.map(t => plain(t, 40)).join(', ') : 'none'
  const last = (await readHistory(config.id, { folder: stateFolder, keyFolder: folder, projectDir: config.projectDir })).at(-1)
  if (last) notices.push(last.version === manifest.version && last.contentDigest !== digest
    ? `warning: version ${manifest.version} was already exported on ${last.date} with different content; bump "version" in game.json if this is an update people should receive.`
    : `last export: version ${last.version} on ${last.date}`)
  const summary = [
    `${plain(manifest.title)} (${plain(manifest.id, 64)}) ${plain(manifest.version, 64)}: ${manifest.files.length} files, ${mib(total)} unpacked`,
    `content digest: ${digest}`,
    `cover: ${manifest.cover ? plain(manifest.cover) : 'none'}; tags: ${tags}; listing: ${manifest.listing ? `${plain(manifest.listing)} (signed with the game)` : 'none'}`,
    ...wrapped(path).map((line, i, all) => `${i === 0 ? 'output: ' : ''}${line}${i === all.length - 1 ? ` (${replacing ? 'EXISTS and will be replaced' : 'new file'})` : ''}`),
    `file name: ${plain(basename(path), Infinity, { keepEdges: true })}`,
    `signing key: ${info.fingerprint ? fingerprintText(info.fingerprint) : 'not known until it is opened'}`,
    'The images and sounds in the package travel with the file when it is shared: make sure you have the right to share them.',
    ...notices.map(n => plain(n, 400)),
  ]
  if (!(await unchanged().catch(() => false))) return { ok: false, reason: CHANGED }
  const facts = {
    title: plain(manifest.title),
    id: plain(manifest.id, 64),
    version: plain(manifest.version, 64),
    files: manifest.files.length,
    sizeBytes: total,
    output: plain(basename(path), Infinity, { keepEdges: true }),
    keyFingerprint: info.fingerprint ? fingerprintText(info.fingerprint) : null,
    cover: manifest.cover ? plain(manifest.cover) : null,
    tags: Array.isArray(manifest.tags) ? manifest.tags.map(t => plain(t, 40)) : [],
    notes: notices.map(n => plain(n, 400)),
    replacing,
  }

  async function finish({ key, pub, print, notices: opened = [], recordNote }) {
    notices.push(...opened)
    if (!info.fingerprint) {
      const warning = config.lastSignedBy && config.lastSignedBy !== print ? keyChangeWarning(config.lastSignedBy, print) : null
      if (warning) notices.push(warning)
    }
    log('4/5 sign and read back')
    if (candidateDigest(manifest, data) !== digest) return { ok: false, reason: 'the package changed after its summary was shown; nothing was signed' }
    const bytes = buildPackage(manifest, data, key)
    const back = readPackage(bytes)
    if (!back.ok) throw new Error(`the package failed the import rules: ${back.code} ${back.detail}`)

    log('5/5 write')
    const written = await writePackage(path, bytes, { replace: replacing, identity: existing && identityOf(existing) })
    if (written.leftover) notices.push(`warning: the package was written, but a temporary file could not be removed: ${plain(written.leftover, Infinity)}; you can delete it`)
    if (recordNote) notices.push(recordNote)
    let recordFailed
    try {
      await rememberSigner(config.projectDir, print)
    } catch (error) {
      recordFailed = error.message
      notices.push(`warning: the package was written, but ${PROJECT_FILE} could not record the signing key (${plain(error.message, 300)}); the next export will not warn if the key changes`)
    }
    const beside = await videoBeside()
    let historyFailed
    try {
      await recordExport(config.id, { version: manifest.version, sha256: createHash('sha256').update(bytes).digest('hex'), contentDigest: digest, fingerprint: print, ...(isDefaultKeyFolder(folder) ? {} : { keyFolder: 'non-default' }) }, { folder: stateFolder, keyFolder: folder, projectDir: config.projectDir })
    } catch (error) {
      historyFailed = error.message
      notices.push(`warning: the package was written, but the export history could not be updated (${plain(error.message, 300)})`)
    }
    return {
      ok: true,
      path,
      size: bytes.length,
      unpacked: total,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      contentDigest: digest,
      fingerprint: print,
      originKey: originKey(manifest.id, pub),
      reportPath: join(result.outDir, 'report.json'),
      notices,
      video: beside,
      ...(recordFailed ? { recordFailed } : {}),
      ...(historyFailed ? { historyFailed } : {}),
    }
  }

  /** The judged video under the package's name. The package is written by then, so nothing here undoes it. */
  async function videoBeside() {
    const failed = (why) => {
      notices.push(`warning: the package was written, but the preview video could not be put beside it (${plain(why, 300)}); it is still in the project as ${video.auto ? AUTO_PATH : 'preview-video.mp4'}, and you can copy it there yourself`)
      return { state: 'failed' }
    }
    if (video.state === 'none') return { state: 'none' }
    if (video.state === 'failed') return failed(video.why)
    if (video.state === 'refused') return { state: 'refused', codes: video.findings.filter(f => f.severity === 'error').map(f => f.code) }
    try { return { state: 'copied', path: await placeVideo(video.bytes, path), size: video.bytes.length, ...(video.auto ? { auto: true } : {}) } } catch (error) { return failed(writeTrouble(error).text) }
  }

  return { ok: true, summary, facts, replacing, info, folder, config, notices, unchanged, finish }
}

/**
 * Opens the key once for the prepared packages, after the person's yes: the passphrase (if any), the
 * check that it is the key the summary named, the key's status record, a key the summary could not
 * name (the person confirms it, with a warning for each project last signed by another key) and the
 * never-backed-up warning. Returns { ok: true, key, pub, print, notices, recordNote } or
 * { ok: false, reason }. The caller drops `key` once it has signed.
 */
export async function openForSigning(folder, info, { prepared, askPassphrase, confirm, confirmNoBackup, log = () => {} }) {
  const notices = []
  const key = await unlockKey(folder, askPassphrase)
  const pub = rawPublicKey(key)
  const print = fingerprint(pub)
  if (info.fingerprint && info.fingerprint !== print) return { ok: false, reason: 'cancelled: the key that opened is not the one that was shown; nothing was signed' }
  let recordNote
  try {
    for (const w of (await noteAuthorKey(folder, key)).warnings ?? []) notices.push(`warning: ${plain(w, 400)}`)
  } catch (error) {
    recordNote = `warning: the key's status record could not be updated (${plain(error.message, 300)}); the package is signed anyway`
  }
  if (!info.fingerprint) {
    const warnings = prepared.map(p => (p.config.lastSignedBy && p.config.lastSignedBy !== print ? keyChangeWarning(p.config.lastSignedBy, print) : null)).filter(Boolean)
    for (const w of warnings) log(w)
    if (!(await confirm([...warnings.map(w => plain(w, 400)), `signing key: ${print}`, 'This key was not known when the summary was shown.'], { replace: prepared.some(p => p.replacing) }))) return { ok: false, reason: 'cancelled' }
  }
  if (!(await authorKeyInfo(folder)).backup) {
    const warning = [NO_BACKUP_WARNING, 'Make one with: mpstudio key export <file>']
    if (confirmNoBackup) {
      if (!(await confirmNoBackup(warning))) return { ok: false, reason: 'cancelled: back the key up first with mpstudio key export <file>' }
    } else {
      notices.push(`warning: ${NO_BACKUP_WARNING}`)
      log(`warning: ${NO_BACKUP_WARNING}`)
    }
  }
  return { ok: true, key, pub, print, notices, recordNote }
}

/** The most games one batch signs: the passphrase page lists every game it signs, and lists no more than this. */
export const MAX_BATCH_GAMES = 50

/** Throws when a batch has more games than the page can list. */
export function checkBatchSize(count) {
  if (count > MAX_BATCH_GAMES) throw new StudioError(`at most ${MAX_BATCH_GAMES} games are signed in one batch (the page lists each one); ${count} were named: split them into smaller batches`, 'E_ARGS')
}

/**
 * Several games signed with one opening of the key. projects: [{ projectDir, out }]; autoVideo: as for exportGame. Every package is
 * built and checked first (no key open while project code runs); if any fails, or two would write the
 * same file, or an output exists already, nothing is signed. Each candidate is compared with its
 * folder again just before the one confirm(lines, { items }) that lists them all (items: the summary
 * fields per package, as exportGame gives one). Then the key is opened once (askPassphrase at most
 * three tries), each candidate is signed, read back, written without replacing anything and recorded
 * in its history, and the key is let go.
 * Returns { ok: true, results: [per package as exportGame, or { ok: false, reason }] } or
 * { ok: false, reason, failed?: [{ projectDir, reason, errors? }] }.
 */
export async function exportMany({ projects, keyFolder, stateFolder, autoVideo = true, confirm, askPassphrase, confirmNoBackup, log = () => {} }) {
  if (!Array.isArray(projects) || projects.length === 0) throw new Error('exportMany needs at least one project')
  checkBatchSize(projects.length)
  const folder = keyDir(keyFolder)
  const info = await authorKeyInfo(folder)
  if (!info.present) throw new Error(`no author key at ${join(folder, KEY_FILE)}; several games are signed only with a key that exists (run "mpstudio keygen" first)`)
  const outputs = []
  for (const p of projects) {
    const config = await readProjectConfig(p.projectDir)
    const path = resolve(p.out ?? join(p.projectDir, `${config.id}.mpsg`))
    if (outputs.includes(path)) return { ok: false, reason: `two games would be written to ${plain(basename(path), Infinity, { keepEdges: true })}; nothing was built or signed` }
    if (await statOrNull(path)) return { ok: false, reason: `${plain(path, Infinity, { keepEdges: true })} already exists; nothing was built or signed. Several games are never written over an existing file: move it away, or leave that game out` }
    outputs.push(path)
  }
  const prepared = []
  const failed = []
  for (const [i, p] of projects.entries()) {
    log(`== ${i + 1}/${projects.length} ${plain(basename(resolve(p.projectDir)), 200)}`)
    const r = await prepareExport({ projectDir: p.projectDir, keyFolder: folder, stateFolder, out: outputs[i], autoVideo, log })
    if (r.ok) prepared.push(r)
    else failed.push({ projectDir: p.projectDir, reason: r.reason, ...(r.errors ? { errors: r.errors } : {}) })
  }
  if (failed.length) return { ok: false, reason: `${failed.length} of ${projects.length} games did not pass; nothing was signed`, failed }
  // Minutes can pass between the first game's check and the last one's: each is compared again now.
  for (const p of prepared) {
    if (!(await p.unchanged().catch(() => false))) return { ok: false, reason: `${p.facts.title} (${p.facts.id}): ${CHANGED}; nothing was signed`, failed: [{ projectDir: p.config.projectDir, reason: CHANGED }] }
  }
  const lines = prepared.flatMap((p, i) => [`${i + 1}/${prepared.length}`, ...p.summary])
  if (!(await confirm(lines, { items: prepared.map(p => p.facts) }))) return { ok: false, reason: 'cancelled' }
  const opened = await openForSigning(folder, info, { prepared, askPassphrase, confirm, confirmNoBackup, log })
  if (!opened.ok) return opened
  const results = []
  try {
    for (const p of prepared) {
      log(`== ${p.facts.title} (${p.facts.id})`)
      try {
        results.push(await p.finish({ ...opened, notices: [...opened.notices] }))
      } catch (error) {
        results.push({ ok: false, reason: plain(error.message, 1000) })
      }
    }
  } finally {
    // A key object cannot be wiped in Node; dropping the only reference is what closing it means here.
    opened.key = null
  }
  return { ok: true, results }
}

export const keyChangeWarning = (last, now) => `warning: this project was last signed by key ${fingerprintText(last)}; this key is ${fingerprintText(now)}. A package signed with a different key is a different game on a phone.`
