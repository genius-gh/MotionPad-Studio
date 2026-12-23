// Where the author's signing key lives: outside every repository, readable by the owner only,
// optionally under a passphrase. Backups are always encrypted. See docs/keys.md.
import { existsSync, realpathSync } from 'node:fs'
import { constants } from 'node:fs'
import { link, lstat, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { PROJECT_FILE } from './package.js'
import { fingerprint, generateKey, privateKeyFromDer, privateKeyFromPem, privateKeyToDer, rawPublicKey } from './keys.js'
import { withLock } from './lockfile.js'
import { checkPassphrase, classify, KeyError, MAX_FILE_BYTES, open as openSealed, seal, sealedPublic } from './keyvault.js'

export const KEY_FILE = 'author-ed25519.pem'
export const META_FILE = 'author-ed25519.meta.json'
export { KeyError }

const BACKUP_UNREADABLE = 'cannot open the backup; check the file and the passphrase'

export function keyDir(override) {
  return resolve(override ?? process.env.MPSTUDIO_KEY_DIR ?? join(homedir(), '.config', 'motionpad-studio'))
}

// The real path of p, resolving links in the nearest existing ancestor, so a link cannot hide a repository.
function realPath(p) {
  const abs = resolve(p)
  const rest = []
  let d = abs
  for (;;) {
    try { return join(realpathSync(d), ...rest.reverse()) } catch { /* climb */ }
    const up = dirname(d)
    if (up === d) return abs
    rest.push(basename(d))
    d = up
  }
}

/** The nearest folder at or above dir that has a .git entry, or null. */
export function enclosingRepo(dir) {
  let d = realPath(dir)
  for (;;) {
    if (existsSync(join(d, '.git'))) return d
    const up = dirname(d)
    if (up === d) return null
    d = up
  }
}

function refuseRepo(dir) {
  const repo = enclosingRepo(dir)
  if (repo) throw new Error(`the key folder ${dir} is inside the git repository ${repo}; keep the author key outside every repository`)
}

// POSIX mode bits and owners mean nothing on Windows, so these checks are skipped there and
// `status` says the permissions were not verified.
const modesApply = () => process.platform !== 'win32'
const ownedByMe = (st) => typeof process.getuid !== 'function' || st.uid === process.getuid()

async function checkKeyDir(dir) {
  if (!modesApply()) return
  const st = await stat(dir)
  if (!st.isDirectory()) throw new Error(`${dir} is not a folder`)
  if (!ownedByMe(st)) throw new Error(`the key folder ${dir} belongs to another user`)
  if (st.mode & 0o077) throw new Error(`the key folder ${dir} is accessible to others (mode ${(st.mode & 0o777).toString(8)}); run chmod 700 on it. An existing folder is not tightened automatically.`)
}

async function ensureKeyDir(dir) {
  refuseRepo(dir)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await checkKeyDir(dir)
}

/** Reads until `buf` is full or the file ends; returns the bytes actually read. */
export async function readFully(fh, buf, position = 0) {
  let total = 0
  while (total < buf.length) {
    const { bytesRead } = await fh.read(buf, total, buf.length - total, position + total)
    if (bytesRead === 0) break
    total += bytesRead
  }
  return total
}

// Reads a file through one descriptor and checks that same descriptor: a regular file (a link is
// refused; a FIFO cannot block the open), mine, and closed to others. `limit` caps the bytes read.
async function readChecked(file, { limit = MAX_FILE_BYTES * 2, head } = {}) {
  const fh = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const st = await fh.stat()
    if (!st.isFile() || (constants.O_NOFOLLOW === undefined && (await lstat(file)).isSymbolicLink())) throw new Error(`${file} is not a regular file`)
    const checks = { tooOpen: false }
    if (modesApply()) {
      if (!ownedByMe(st)) throw new Error(`${file} belongs to another user`)
      checks.tooOpen = (st.mode & 0o077) !== 0
      checks.mode = st.mode & 0o777
    }
    if (st.size > limit) throw new KeyError('KEY_CORRUPT', `${file} is too large to be a key file`)
    const buf = Buffer.alloc(Math.min(st.size, head ?? limit))
    const n = await readFully(fh, buf)
    const bytes = buf.subarray(0, n)
    return { text: bytes.toString('utf8'), bytes, ...checks }
  } finally {
    await fh.close()
  }
}

async function syncDir(folder) {
  if (!modesApply()) return
  try {
    const fh = await open(folder, constants.O_RDONLY)
    try { await fh.sync() } finally { await fh.close() }
  } catch { /* a folder that cannot be synced does not undo the write */ }
}

// The exclusive temporary file is ours only if this call created it; a name that is taken belongs
// to someone else and is never touched.
async function createTemp(file, hooks) {
  for (let i = 0; i < 4; i++) {
    const tmp = hooks?.tempName?.() ?? `${file}.${randomBytes(8).toString('hex')}.tmp`
    try {
      return { tmp, fh: await open(tmp, 'wx', 0o600) }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new Error(`could not create a temporary file next to ${file}`)
}

/**
 * Writes `data` complete to an exclusive temporary file beside `file`, flushes it, runs `verify`
 * on it, then publishes it. With `existsMessage` the publish never replaces a file already at
 * `file` (a hard link, then the temporary name is dropped); otherwise it renames over it. Any
 * failure removes only the temporary file this call created and leaves `file` as it was.
 */
async function replaceFile(file, data, { verify, existsMessage, hooks, guard } = {}) {
  const { tmp, fh } = await createTemp(file, hooks)
  let leftover
  try {
    try {
      await fh.writeFile(data)
      await fh.sync()
    } finally {
      await fh.close()
    }
    if (verify) await verify(tmp)
    await hooks?.beforeCommit?.()
    await guard?.()
    if (existsMessage) {
      try {
        await link(tmp, file)
      } catch (error) {
        if (error.code === 'EEXIST') throw new Error(existsMessage)
        throw error
      }
      leftover = await removePublishedTemp(tmp, hooks)
    } else {
      await rename(tmp, file)
    }
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {})
    throw error
  }
  await syncDir(dirname(file))
  return { leftover }
}

// After a successful no-clobber link the temporary name is a second copy of the file; one retry,
// then the name (never content) is handed back so the person can delete it.
async function removePublishedTemp(tmp, hooks) {
  const remove = hooks?.unlink ?? ((f) => rm(f, { force: true }))
  for (let i = 0; i < 2; i++) {
    try { await remove(tmp); return undefined } catch { /* retry once */ }
  }
  return basename(tmp)
}

const tempWarning = (name, folder, what) => `a temporary copy of the ${what} could not be removed: ${name} in ${folder}; delete that file`

// Where a sidecar's fingerprint came from: Studio read it off the real key when it made or opened it.
const SOURCES = ['recorded-at-create', 'recorded-at-import', 'recorded-at-sign', 'recorded-at-protect', 'recorded-at-export']
const FINGERPRINT = /^([0-9a-f]{4} ){7}[0-9a-f]{4}$/
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/
const validTime = (t) => typeof t === 'string' && ISO_TIME.test(t) && !Number.isNaN(Date.parse(t))

// Only values of the exact expected shape come out; anything else is treated as not recorded.
async function readMeta(dir) {
  try {
    const m = JSON.parse((await readChecked(join(dir, META_FILE), { limit: 4096 })).text)
    const out = {}
    if (m === null || typeof m !== 'object') return out
    if (typeof m.fingerprint === 'string' && FINGERPRINT.test(m.fingerprint)) out.fingerprint = m.fingerprint
    if (SOURCES.includes(m.source)) out.source = m.source
    const b = m.lastBackup
    if (b && typeof b === 'object' && validTime(b.at) && typeof b.fingerprint === 'string' && FINGERPRINT.test(b.fingerprint)) out.lastBackup = { at: b.at, fingerprint: b.fingerprint }
    return out
  } catch {
    return {}
  }
}

// A backup claim in a sidecar is believed only when the sidecar says Studio took its fingerprint
// from the real key (`source`); otherwise a file that merely agrees with itself would prove it.
function backupFromRecord(m) {
  if (!m.fingerprint || !m.lastBackup || m.lastBackup.fingerprint !== m.fingerprint) return { backup: null, backupKnown: true }
  return m.source ? { backup: { at: m.lastBackup.at }, backupKnown: true } : { backup: null, backupKnown: false }
}

/** What the sidecar says, validated: { fingerprint, backup: { at } | null, backupKnown }. Opens no key file. */
export async function authorKeyRecord(dir) {
  const m = await readMeta(dir)
  const { backup, backupKnown } = backupFromRecord(m)
  return { fingerprint: m.fingerprint ?? null, backup, ...(backupKnown ? {} : { backupKnown: false }) }
}

const KEY_TEMP = /^author-ed25519\.(pem|meta\.json)\.[0-9a-f]{16}\.tmp$/
export async function countLeftoverTemps(dir) {
  try { return (await readdir(dir)).filter(n => KEY_TEMP.test(n)).length } catch { return 0 }
}

/**
 * Status from the sidecar and the key file's directory entry only: the key file is never opened.
 * Whether it is protected is not known this way (`protected: null`). For the MCP tools.
 */
export async function authorKeyInfoFromRecord(dir) {
  const info = { present: false, readable: false, fingerprint: null, protected: null, backup: null, backupKnown: true, permissions: modesApply() ? 'ok' : 'not verified on this platform', leftoverTemps: await countLeftoverTemps(dir) }
  const st = await lstat(join(dir, KEY_FILE)).catch(() => null)
  if (!st) return { ...info, protected: false }
  info.present = true
  if (!st.isFile()) return info
  if (modesApply()) {
    if (!ownedByMe(st)) { info.permissions = 'owned by another user'; return info }
    if (st.mode & 0o077) { info.permissions = 'too open'; return info }
  }
  const rec = await authorKeyRecord(dir)
  return { ...info, readable: true, fingerprint: rec.fingerprint, backup: rec.backup, backupKnown: rec.backupKnown !== false }
}

// The sidecar holds only public facts: the fingerprint of the key and when that key was last backed up.
async function writeMeta(dir, meta) {
  await replaceFile(join(dir, META_FILE), `${JSON.stringify({ version: 1, ...meta }, null, 2)}\n`)
}

async function recordKey(dir, print, { keepBackup = false, source } = {}) {
  const old = await readMeta(dir)
  const lastBackup = keepBackup && old.lastBackup?.fingerprint === print ? old.lastBackup : undefined
  await writeMeta(dir, { fingerprint: print, source, ...(lastBackup ? { lastBackup } : {}) })
}

const RECORD_FAILED = 'the key was changed, but its status record could not be written; check it with "mpstudio key show" (the next export records it again)'
const BACKUP_RECORD_FAILED = 'the backup file was written and verified, but its status record could not be written, so status still says "never backed up"; check the folder of the key and run "mpstudio key show"'
const KEY_CHANGED = 'the key changed while this was running; nothing was replaced'
const BACKUP_KEY_CHANGED = 'the backup file was written and verified, but the stored key changed meanwhile, so the backup is not recorded for the new key; back up the key that is stored now with: mpstudio key export <file>'

class RecordRefused extends Error {}

// Runs after the key file was committed, inside the key lock: a failure here is reported, not
// thrown, because the key did change. `dropStale` removes a record that may describe another key,
// but never one that already names the key stored now (another operation wrote it).
async function record(dir, write, { message = RECORD_FAILED, dropStale = false, hooks } = {}) {
  try {
    await hooks?.beforeRecord?.()
    await hooks?.failRecord?.()
    await write()
    return undefined
  } catch (error) {
    if (dropStale) {
      const recorded = (await readMeta(dir)).fingerprint
      if (recorded !== undefined && recorded !== await storedFingerprint(dir)) await rm(join(dir, META_FILE), { force: true }).catch(() => {})
    }
    return error instanceof RecordRefused ? error.message : message
  }
}

// The public fingerprint of the key file as it is stored right now, or null when it is missing or unreadable.
async function storedFingerprint(dir) {
  try {
    const { text } = await readChecked(join(dir, KEY_FILE))
    return fingerprint(classify(text) === 'sealed' ? sealedPublic(text, 'key') : rawPublicKey(privateKeyFromPem(text)))
  } catch {
    return null
  }
}

// One operation at a time on the key folder: read the current key, write the new one, update the sidecar.
async function locked(dir, warnings, work) {
  if (!existsSync(dir)) return work()
  return withLock(join(dir, KEY_FILE), work, { onNote: (n) => warnings.push(n) })
}

const outcome = (recordFailed, warnings) => ({ ...(recordFailed ? { recordFailed } : {}), ...(warnings.length ? { warnings } : {}) })

function parseStored(text, passphrase) {
  if (classify(text) === 'pem') return privateKeyFromPem(text)
  const { der, pub } = openSealed(text, passphrase, 'key')
  const key = privateKeyFromDer(der)
  if (!rawPublicKey(key).equals(pub)) throw new KeyError('KEY_CORRUPT', 'the key file does not match its own public key')
  return key
}

async function storeKey(dir, key, passphrase, { existsMessage, hooks, replacing } = {}) {
  await ensureKeyDir(dir)
  const pub = rawPublicKey(key)
  const text = passphrase ? seal(privateKeyToDer(key), passphrase, { kind: 'key', pub }) : key.export({ type: 'pkcs8', format: 'pem' })
  return replaceFile(join(dir, KEY_FILE), text, {
    existsMessage,
    hooks,
    guard: replacing === undefined ? undefined : async () => { if ((await storedFingerprint(dir)) !== replacing) throw new Error(KEY_CHANGED) },
    verify: async (tmp) => {
      const back = parseStored((await readChecked(tmp)).text, passphrase)
      if (!rawPublicKey(back).equals(pub)) throw new Error('the new key file did not read back as the same key; the old one was kept')
    },
  })
}

const existsText = (file) => `${file} already exists; pass --force to replace it (packages signed with the old key become another game)`

/**
 * Returns { file, key, recordFailed?, warnings? }. Without `force` the key is never written over one that is there, even one that appears while this runs.
 * With `force` and `expect` (the fingerprint the person confirmed) only that key is replaced.
 */
export async function createAuthorKey(dir, { force = false, passphrase, expect, _hooks } = {}) {
  refuseRepo(dir)
  const file = join(dir, KEY_FILE)
  if (existsSync(file) && !force) throw new Error(existsText(file))
  if (passphrase) checkPassphrase(passphrase)
  await ensureKeyDir(dir)
  const warnings = []
  const done = await locked(dir, warnings, async () => {
    if (existsSync(file) && !force) throw new Error(existsText(file))
    const replacing = force ? await storedFingerprint(dir) : undefined
    if (force && expect !== undefined && replacing !== expect) throw new Error(KEY_CHANGED)
    const key = generateKey()
    const stored = await storeKey(dir, key, passphrase, { existsMessage: force ? undefined : existsText(file), hooks: _hooks, replacing })
    if (stored.leftover) warnings.push(tempWarning(stored.leftover, dir, 'key'))
    const recordFailed = await record(dir, () => recordKey(dir, fingerprint(rawPublicKey(key)), { source: 'recorded-at-create' }), { dropStale: true, hooks: _hooks })
    return { key, recordFailed }
  })
  return { file, key: done.key, ...outcome(done.recordFailed, warnings) }
}

/** Opens the stored key. A protected key without `passphrase` throws KEY_PASSPHRASE_REQUIRED. */
export async function loadAuthorKey(dir, { passphrase } = {}) {
  refuseRepo(dir)
  const file = join(dir, KEY_FILE)
  if (!existsSync(file)) throw new Error(`no author key at ${file}; run "mpstudio keygen" first`)
  await checkKeyDir(dir)
  const read = await readChecked(file)
  if (read.tooOpen) throw new Error(`${file} is readable by others (mode ${read.mode.toString(8)}); run chmod 600 on it`)
  const kind = classify(read.text)
  if (kind === 'pem') {
    try { return privateKeyFromPem(read.text) } catch { throw new KeyError('KEY_CORRUPT', `${file} is damaged; restore it from your backup with: mpstudio key import <backup file> --force`) }
  }
  if (kind !== 'sealed') throw new KeyError('KEY_CORRUPT', `${file} is not an mpstudio key file; restore it from your backup with: mpstudio key import <backup file> --force`)
  sealedPublic(read.text)
  if (passphrase === undefined) throw new KeyError('KEY_PASSPHRASE_REQUIRED', 'the author key is protected by a passphrase; run mpstudio export, which opens a page for the person to type it')
  return parseStored(read.text, passphrase)
}

/**
 * What can be said about the stored key without unlocking it. It reads the sidecar, the first
 * bytes of a plain key file (to tell the formats apart) or the whole public header of a protected
 * one; it does not decrypt, and it does not parse a private key for signing. Sidecar values are
 * taken only in their exact expected shape. A key file others can read is present but not usable.
 * Never throws and never returns key material.
 */
export async function authorKeyInfo(dir) {
  const info = { present: false, readable: false, fingerprint: null, protected: false, backup: null, backupKnown: true, permissions: modesApply() ? 'ok' : 'not verified on this platform', leftoverTemps: await countLeftoverTemps(dir) }
  const file = join(dir, KEY_FILE)
  if (!existsSync(file)) return info
  info.present = true
  const meta = await readMeta(dir)
  try {
    const head = await readChecked(file, { head: 16 })
    if (head.tooOpen) info.permissions = 'too open'
    const kind = classify(head.text)
    if (kind === 'pem') {
      info.readable = !head.tooOpen
      info.fingerprint = meta.fingerprint ?? null
    } else if (kind === 'sealed') {
      info.protected = true
      info.fingerprint = fingerprint(sealedPublic((await readChecked(file)).text, 'key'))
      info.readable = !head.tooOpen
    }
  } catch {
    return { ...info, readable: false, fingerprint: null, protected: false }
  }
  // A protected key's fingerprint comes from its own header, so a sidecar that agrees with it proves
  // something; a plain key's fingerprint comes from the sidecar itself, so it needs a recorded source.
  const claimed = backupFromRecord(meta)
  if (info.protected) {
    const last = meta.lastBackup
    if (info.fingerprint && last && last.fingerprint === info.fingerprint) info.backup = { at: last.at }
  } else {
    info.backup = claimed.backup
    info.backupKnown = claimed.backupKnown
  }
  return info
}

/** The fingerprint of the stored key, or null when there is none or it is not known without opening it. */
export async function authorKeyFingerprint(dir) {
  return (await authorKeyInfo(dir)).fingerprint
}

/**
 * After a key was opened for signing: makes the sidecar agree with the real key. Throws when the
 * stored key is no longer the one that was opened. Returns { warnings? }.
 */
export async function noteAuthorKey(dir, key) {
  const print = fingerprint(rawPublicKey(key))
  const warnings = []
  await locked(dir, warnings, async () => {
    if ((await storedFingerprint(dir)) !== print) throw new Error('the stored key changed after it was opened; its status record was not updated')
    const meta = await readMeta(dir)
    if (meta.fingerprint !== print || !meta.source) await recordKey(dir, print, { keepBackup: true, source: 'recorded-at-sign' })
  })
  return outcome(undefined, warnings)
}

/** Adds a passphrase to the stored key, or changes it (then `currentPassphrase` is needed). Returns { recordFailed?, warnings? }. */
export async function protectAuthorKey(dir, { passphrase, currentPassphrase, _hooks }) {
  checkPassphrase(passphrase)
  return rewriteKey(dir, currentPassphrase, passphrase, _hooks)
}

/** Stores the key without a passphrase again. */
export async function unprotectAuthorKey(dir, { passphrase, _hooks }) {
  return rewriteKey(dir, passphrase, undefined, _hooks)
}

async function rewriteKey(dir, current, next, hooks) {
  refuseRepo(dir)
  const warnings = []
  const recordFailed = await locked(dir, warnings, async () => {
    const key = await loadAuthorKey(dir, { passphrase: current })
    const print = fingerprint(rawPublicKey(key))
    const stored = await storeKey(dir, key, next, { hooks, replacing: print })
    if (stored.leftover) warnings.push(tempWarning(stored.leftover, dir, 'key'))
    return record(dir, () => recordKey(dir, print, { keepBackup: true, source: 'recorded-at-protect' }), { hooks })
  })
  return outcome(recordFailed, warnings)
}

function insideDir(file, folder) {
  const rel = relative(realPath(folder), file)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** Reads a sealed backup back and returns the key it holds, or throws. */
function openBackup(text, backupPassphrase) {
  const { der, pub } = openSealed(text, backupPassphrase, 'backup')
  const key = privateKeyFromDer(der)
  if (!rawPublicKey(key).equals(pub)) throw new Error('public key mismatch')
  return key
}

// A folder at or above `folder` that holds a game.json is a game project; a backup does not go there.
function refuseProjectAbove(folder) {
  for (let d = folder; ;) {
    if (existsSync(join(d, PROJECT_FILE))) throw new Error(`${folder} is inside the project folder ${d}; keep the backup outside every project`)
    const up = dirname(d)
    if (up === d) return
    d = up
  }
}

/**
 * Writes an encrypted backup of the key to `file`: written to an exclusive temporary file in the
 * destination folder, read back and opened, and only then published under its name without
 * replacing anything. Never inside a repository, a folder at or above which there is a game.json,
 * one of `projectDirs`, or a folder others can write to or that another user owns. The backup
 * counts (sidecar: time and fingerprint, not the path) as "written and verified then". Returns
 * { fingerprint, recordFailed? }.
 */
export async function exportAuthorKey(dir, file, { passphrase, backupPassphrase, projectDirs = [], _hooks } = {}) {
  const parent = realPath(dirname(resolve(file)))
  const target = join(parent, basename(file))
  refuseRepo(parent)
  refuseProjectAbove(parent)
  for (const p of projectDirs) if (insideDir(target, p)) throw new Error(`${target} is inside the project folder ${resolve(p)}; keep the backup outside every project`)
  if (modesApply()) {
    const st = await stat(parent).catch(() => null)
    if (!st?.isDirectory()) throw new Error(`${parent} is not a folder`)
    if (!ownedByMe(st)) throw new Error(`${parent} belongs to another user; choose a private folder for the backup`)
    if (st.mode & 0o022) throw new Error(`${parent} can be written by other users; choose a private folder for the backup`)
  }
  if (existsSync(target)) throw new Error(`${target} already exists`)
  checkPassphrase(backupPassphrase)
  const key = await loadAuthorKey(dir, { passphrase })
  const pub = rawPublicKey(key)
  const print = fingerprint(pub)
  const written = await replaceFile(target, seal(privateKeyToDer(key), backupPassphrase, { kind: 'backup', pub }), {
    existsMessage: `${target} already exists`,
    hooks: _hooks,
    verify: async (tmp) => {
      try {
        if (!rawPublicKey(openBackup((await readChecked(tmp)).text, backupPassphrase)).equals(pub)) throw new Error('different key')
      } catch {
        throw new Error('the backup did not read back correctly and was removed; nothing was recorded')
      }
    },
  })
  const warnings = []
  if (written.leftover) warnings.push(tempWarning(written.leftover, parent, 'backup'))
  const recorded = await recordAuthorKeyBackup(dir, print, { _hooks })
  return { fingerprint: print, ...outcome(recorded.recordFailed, [...warnings, ...(recorded.warnings ?? [])]) }
}

/**
 * Records in the sidecar that the key with fingerprint `print` was backed up now, under the key lock
 * and only if that is still the stored key. Returns { recordFailed?, warnings? }; throws only when the lock cannot be had.
 */
export async function recordAuthorKeyBackup(dir, print, { _hooks } = {}) {
  const warnings = []
  const recordFailed = await locked(dir, warnings, () => record(dir, async () => {
    if ((await storedFingerprint(dir)) !== print) throw new RecordRefused(BACKUP_KEY_CHANGED)
    await writeMeta(dir, { fingerprint: print, source: 'recorded-at-export', lastBackup: { at: new Date().toISOString(), fingerprint: print } })
  }, { message: BACKUP_RECORD_FAILED, hooks: _hooks }))
  return outcome(recordFailed, warnings)
}

/**
 * An encrypted backup of the stored key, made in memory: sealed under `backupPassphrase`, opened
 * again with it and compared with the key before it is returned. Nothing is written and nothing is
 * recorded (recordAuthorKeyBackup does that once the backup has left Studio). Returns { text, fingerprint }.
 */
export async function sealAuthorKeyBackup(dir, { passphrase, backupPassphrase }) {
  checkPassphrase(backupPassphrase)
  const key = await loadAuthorKey(dir, { passphrase })
  const pub = rawPublicKey(key)
  const text = seal(privateKeyToDer(key), backupPassphrase, { kind: 'backup', pub })
  let same = false
  try { same = rawPublicKey(openBackup(text, backupPassphrase)).equals(pub) } catch { /* reported below */ }
  if (!same) throw new Error('the backup did not read back correctly; nothing was recorded')
  return { text, fingerprint: fingerprint(pub) }
}

/**
 * Stores the key in `file` as the author key. The file is opened once, through the checked and
 * capped reader, and the same bytes decide between a plain PEM and an encrypted backup. An
 * encrypted backup needs `backupPassphrase` (or `askBackupPassphrase()`, called only then) and any
 * failure to read or open it is one generic error; a plain PEM from an older version is accepted
 * and reported as `plaintext: true`. `passphrase` (or `askPassphrase()`, called after the backup
 * opened) protects the stored key. Nothing is written unless the file held an Ed25519 key. Returns
 * { key, plaintext, recordFailed? }.
 */
export async function importAuthorKey(dir, file, { force = false, backupPassphrase, passphrase, askBackupPassphrase, askPassphrase, _hooks } = {}) {
  refuseRepo(dir)
  const target = join(dir, KEY_FILE)
  if (existsSync(target) && !force) throw new Error(existsText(target))
  if (passphrase) checkPassphrase(passphrase)
  const read = await readChecked(file, { limit: MAX_FILE_BYTES * 2 }).catch(() => { throw new KeyError('KEY_BACKUP_UNREADABLE', BACKUP_UNREADABLE) })
  let key
  let plaintext = false
  try {
    ({ key, plaintext } = await openKeyText(read.text, { backupPassphrase, askBackupPassphrase }))
  } finally {
    read.bytes.fill(0)
  }
  const stored = passphrase ?? (askPassphrase ? await askPassphrase() : undefined)
  if (stored) checkPassphrase(stored)
  await ensureKeyDir(dir)
  const warnings = []
  const recordFailed = await locked(dir, warnings, async () => {
    if (existsSync(target) && !force) throw new Error(existsText(target))
    const replacing = force ? await storedFingerprint(dir) : undefined
    const written = await storeKey(dir, key, stored, { existsMessage: force ? undefined : existsText(target), hooks: _hooks, replacing })
    if (written.leftover) warnings.push(tempWarning(written.leftover, dir, 'key'))
    const print = fingerprint(rawPublicKey(key))
    // An imported encrypted backup is a backup of this key; an old plaintext one is not recorded as one.
    return record(dir, () => writeMeta(dir, { fingerprint: print, source: 'recorded-at-import', ...(plaintext ? {} : { lastBackup: { at: new Date().toISOString(), fingerprint: print } }) }), { dropStale: true, hooks: _hooks })
  })
  return { key, plaintext, ...outcome(recordFailed, warnings) }
}

const unreadable = () => new KeyError('KEY_BACKUP_UNREADABLE', BACKUP_UNREADABLE)

/**
 * The key held by the text of a backup file: an encrypted backup (opened with `backupPassphrase`,
 * or `askBackupPassphrase()`, called only then) or a plain PEM of an older version
 * (`plaintext: true`). Every failure to read or open it is the one generic KEY_BACKUP_UNREADABLE.
 * Returns { key, plaintext }.
 */
export async function openKeyText(text, { backupPassphrase, askBackupPassphrase } = {}) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES * 2) throw unreadable()
  const kind = classify(text)
  if (kind === 'pem') {
    try { return { key: privateKeyFromPem(text), plaintext: true } } catch { throw unreadable() }
  }
  if (kind !== 'sealed') throw unreadable()
  const given = backupPassphrase ?? (askBackupPassphrase ? await askBackupPassphrase() : undefined)
  if (given === undefined) throw new KeyError('KEY_PASSPHRASE_REQUIRED', 'this backup is encrypted; its passphrase is needed')
  try { return { key: openBackup(text, given), plaintext: false } } catch { throw unreadable() }
}

/**
 * What a key page needs to know before it changes anything, read from the key itself (the stored
 * key is parsed for its public key; a protected key is not decrypted). fingerprint is null when
 * there is no key or it cannot be read; backedUp says the sidecar records a backup of exactly this key.
 * Returns { present, readable, fingerprint, protected, backedUp, backupAt }.
 */
export async function authorKeyState(dir) {
  const file = join(dir, KEY_FILE)
  if (!existsSync(file)) return { present: false, readable: false, fingerprint: null, protected: false, backedUp: false, backupAt: null }
  let kind = 'unknown'
  try { kind = classify((await readChecked(file, { head: 16 })).text) } catch { /* unreadable below */ }
  const print = await storedFingerprint(dir)
  const meta = await readMeta(dir)
  const backedUp = print !== null && meta.lastBackup?.fingerprint === print
  return { present: true, readable: print !== null, fingerprint: print, protected: print !== null && kind === 'sealed', backedUp, backupAt: backedUp ? meta.lastBackup.at : null }
}

/**
 * Stores `key` (from openKeyText) as the author key, optionally under `passphrase`. `replacing` is
 * the fingerprint of the key the person agreed to replace, or null when the folder had no usable
 * key: the store stops when the key there is not that one. An encrypted backup is recorded as a
 * backup of this key; a plain one is not. Returns { recordFailed?, warnings? }.
 */
export async function restoreAuthorKey(dir, key, { plaintext, passphrase, replacing, _hooks }) {
  refuseRepo(dir)
  if (passphrase) checkPassphrase(passphrase)
  await ensureKeyDir(dir)
  const target = join(dir, KEY_FILE)
  const warnings = []
  const recordFailed = await locked(dir, warnings, async () => {
    if ((await storedFingerprint(dir)) !== replacing) throw new Error(KEY_CHANGED)
    const fresh = !existsSync(target)
    const written = await storeKey(dir, key, passphrase, { existsMessage: fresh ? existsText(target) : undefined, hooks: _hooks, replacing: fresh ? undefined : replacing })
    if (written.leftover) warnings.push(tempWarning(written.leftover, dir, 'key'))
    const print = fingerprint(rawPublicKey(key))
    return record(dir, () => writeMeta(dir, { fingerprint: print, source: 'recorded-at-import', ...(plaintext ? {} : { lastBackup: { at: new Date().toISOString(), fingerprint: print } }) }), { dropStale: true, hooks: _hooks })
  })
  return outcome(recordFailed, warnings)
}

/** The lines `status` and `key show` print about the key; public facts only. */
export function describeAuthorKey(info) {
  if (!info.present) return ['author key: none (export or keygen creates one)']
  if (info.permissions === 'too open') return ['author key: present, but its file is readable by others, so Studio will not use it; run chmod 600 on the key file']
  if (!info.readable) return ['author key: present but not readable (damaged or not an mpstudio key); restore it with: mpstudio key import <backup file> --force']
  const lines = [
    info.fingerprint ? `author key: present, fingerprint ${info.fingerprint}` : 'author key: present (its fingerprint is unknown until it next signs, with mpstudio export)',
    info.protected === null ? 'passphrase: not read here (mpstudio key show, in a terminal, reads it)' : `passphrase: ${info.protected ? 'protected' : 'not protected (add one with: mpstudio key protect)'}`,
  ]
  if (info.backupKnown === false) lines.push('backed up: unknown (the status record next to the key was not taken from the key by this version of Studio; it is trusted again after the next export or signing)', 'If you have no backup, make one now with: mpstudio key backup (it opens a page)')
  else if (info.backup) lines.push(`backed up: yes (${info.backup.at}; a backup was written and verified then, Studio cannot tell whether the file still exists)`)
  else lines.push('backed up: never', 'If the key is lost you cannot update games you have already shared. Back it up now with: mpstudio key backup (it opens a page)')
  lines.push(info.permissions === 'ok' ? 'file permissions: owner only' : `file permissions: ${info.permissions}`)
  if (info.leftoverTemps > 0) lines.push(`warning: ${info.leftoverTemps} leftover temporary file(s) in the key folder (names ending in .tmp, from an interrupted or partly failed key write); they can hold a copy of the key, so delete them`)
  return lines
}
