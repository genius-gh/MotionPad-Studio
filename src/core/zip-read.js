// Strict reader and validator for .mpsg (contract proposal, Z1–Z11). Written apart from
// zip-write.js on purpose: it parses the bytes itself and never calls the writer.
//
// Check order (another reader returns the same code for the same input only if it keeps it):
//   1 end record: size limits, ZIP64 or multi-volume, comment, counts, central directory bounds
//   2 each central entry, in order: signature, ZIP64 markers, flags, method, extra/comment,
//     name (Z6), extension (Z11), symlink (Z7), per-file limits and ratio
//   3 local headers: position (Z1), equality with the central entry (Z5); no gap before the
//     central directory
//   4 the two fixed entries (Z8): manifest.sig absent or empty -> sig_missing, misplaced -> zip_order
//   5 manifest.json size limit, CRC of the two fixed entries
//   6 signature over the raw manifest bytes
//   7 manifest JSON rules, then fields, then versions; minPlay against formatVersion right after
//     minRuntime, the padSetup pointer right after listing
//   8 entries against files (Z9), then every file: length, CRC, sha256 (Z10)
//   9 pad-setup.json, when the manifest names it (pad-setup.js), once its bytes are the signed ones
import { createHash } from 'node:crypto'
import { crc32, inflateRawSync } from 'node:zlib'
import { parseStrictJson, StrictJsonError } from './json-strict.js'
import { fingerprint, originKey, verifyManifestSig } from './keys.js'
import { API_VERSIONS, FORMAT, FORMAT_VERSIONS, GAME_ID, LIMITS, LISTING_NAME, MANIFEST_NAME, MIME, RUNTIME_VERSION, SIG_NAME, extensionOf, languagesProblem, pathProblem, resolveLimits } from './spec.js'
import { padProblem } from './pad.js'
import { minPlayProblem, PAD_SETUP_NAME, padSetupFieldProblem, validatePadSetup } from './pad-setup.js'

class Reject extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`)
    this.code = code
    this.detail = detail
  }
}

const reject = (code, detail) => { throw new Reject(code, detail) }

/**
 * Reads a whole package. Returns
 *   { ok: true, manifest, manifestBytes, publicKey, originKey, fingerprint, files: Map<path, Buffer>, padSetup, attract }
 * (padSetup: the parsed pad-setup.json the manifest names, or null; attract: whether the game says that it
 * can show itself, for which only `true` counts: no other value makes a package wrong)
 * or { ok: false, code, detail }. Never throws for any input bytes.
 * options.limits: limits lower than the built-in ones (see resolveLimits); an invalid object throws
 * before any byte is read. The result of a read carries `limits`, the values it applied.
 */
export function readPackage(bytes, { limits } = {}) {
  const { limits: applied } = resolveLimits(limits)
  try {
    return readOrThrow(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes), applied)
  } catch (error) {
    if (error instanceof Reject) return { ok: false, code: error.code, detail: error.detail }
    return { ok: false, code: 'zip_structure', detail: `unexpected: ${error.message}` }
  }
}

function readOrThrow(buf, limits) {
  const entries = readEntries(buf, limits)

  // Z8
  const sigIndex = entries.findIndex(e => e.name === SIG_NAME)
  if (sigIndex === -1) reject('sig_missing', 'no manifest.sig entry')
  if (entries[0]?.name !== MANIFEST_NAME) reject('zip_order', 'first entry is not manifest.json')
  if (sigIndex !== 1) reject('zip_order', 'second entry is not manifest.sig')
  for (const e of entries.slice(0, 2)) if (e.method !== 0) reject('zip_order', `${e.name} is compressed`)
  if (entries[1].uncompressedSize === 0) reject('sig_missing', 'manifest.sig is empty')

  const manifestEntry = entries[0]
  if (manifestEntry.uncompressedSize > limits.manifestBytes) reject('zip_limits', over('manifest.json', manifestEntry.uncompressedSize, 'manifestBytes', limits))
  const manifestBytes = storedData(buf, manifestEntry)
  const sigBytes = storedData(buf, entries[1])

  // Signature over the raw bytes, before anything parses them.
  if (!/^[\x21-\x7e]*$/.test(sigBytes.toString('latin1'))) reject('sig_invalid', 'manifest.sig is not printable ASCII')
  const sig = verifyManifestSig(sigBytes.toString('latin1'), manifestBytes)
  if (!sig.ok) reject('sig_invalid', sig.reason)

  let manifest
  try {
    manifest = parseStrictJson(manifestBytes, limits.manifestDepth)
  } catch (error) {
    if (error instanceof StrictJsonError) reject('manifest_json', error.message)
    throw error
  }
  validateManifest(manifest, limits)

  // Z9
  const rest = entries.slice(2)
  const listed = manifest.files
  if (rest.length !== listed.length) reject('zip_files_mismatch', `${rest.length} entries, ${listed.length} files`)
  for (let k = 0; k < rest.length; k++) {
    if (rest[k].name !== listed[k].path) reject('zip_files_mismatch', `entry ${k + 2} is ${rest[k].name}, files has ${listed[k].path}`)
  }

  // Z10
  const files = new Map()
  for (let k = 0; k < rest.length; k++) {
    const entry = rest[k]
    if (entry.uncompressedSize !== listed[k].size) reject('zip_content', `${entry.name}: size differs from manifest`)
    const data = entryData(buf, entry)
    const sha = createHash('sha256').update(data).digest('hex')
    if (sha !== listed[k].sha256) reject('zip_content', `${entry.name}: sha256 differs`)
    files.set(entry.name, data)
  }

  let padSetup = null
  if (manifest.padSetup !== undefined) {
    const judged = validatePadSetup({ manifest, gameLayouts: manifest.pad?.layouts, padSetup: files.get(PAD_SETUP_NAME) })
    if (!judged.ok) reject(judged.code, judged.reason)
    padSetup = judged.setup
  }

  return {
    ok: true,
    manifest,
    manifestBytes,
    publicKey: sig.publicKey,
    originKey: originKey(manifest.id, sig.publicKey),
    fingerprint: fingerprint(sig.publicKey),
    files,
    padSetup,
    attract: manifest.attract === true,
    limits,
  }
}

const over = (what, value, key, limits) => `${what}: ${value} is over the ${key} limit of ${limits[key]}${limits[key] < LIMITS[key] ? ` (built-in ${LIMITS[key]})` : ''}`

function readEntries(buf, limits) {
  const size = buf.length
  if (size > limits.packageBytes) reject('zip_limits', over('package', `${size} bytes`, 'packageBytes', limits))
  if (size < 22) reject('zip_structure', 'too short for an end record')
  const endAt = size - 22
  if (buf.readUInt32LE(endAt) !== 0x06054b50) {
    if (size >= 42 && buf.readUInt32LE(size - 42) === 0x07064b50) reject('zip_zip64', 'ZIP64 locator')
    reject('zip_structure', 'the last 22 bytes are not an end record without comment')
  }
  const disk = buf.readUInt16LE(endAt + 4)
  const cdDisk = buf.readUInt16LE(endAt + 6)
  const onDisk = buf.readUInt16LE(endAt + 8)
  const total = buf.readUInt16LE(endAt + 10)
  const cdSize = buf.readUInt32LE(endAt + 12)
  const cdOffset = buf.readUInt32LE(endAt + 16)
  const commentLength = buf.readUInt16LE(endAt + 20)
  if (total === 0xffff || onDisk === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) reject('zip_zip64', 'ZIP64 marker in end record')
  if (disk !== 0 || cdDisk !== 0 || onDisk !== total) reject('zip_zip64', 'multi-volume archive')
  if (commentLength !== 0) reject('zip_structure', 'archive comment')
  if (total > limits.entries) reject('zip_limits', over('entries', total, 'entries', limits))
  if (cdSize > limits.centralDirectoryBytes) reject('zip_limits', over('central directory', `${cdSize} bytes`, 'centralDirectoryBytes', limits))
  if (cdOffset + cdSize !== endAt) reject('zip_structure', 'central directory does not end at the end record')

  const entries = []
  const names = new Set()
  const folders = new Set()
  let p = cdOffset
  let totalUncompressed = 0
  for (let k = 0; k < total; k++) {
    if (p + 46 > endAt) reject('zip_structure', 'central directory overruns')
    if (buf.readUInt32LE(p) !== 0x02014b50) reject('zip_structure', 'bad central entry signature')
    const e = {
      flags: buf.readUInt16LE(p + 8),
      method: buf.readUInt16LE(p + 10),
      crc: buf.readUInt32LE(p + 16),
      compressedSize: buf.readUInt32LE(p + 20),
      uncompressedSize: buf.readUInt32LE(p + 24),
      nameLength: buf.readUInt16LE(p + 28),
      extraLength: buf.readUInt16LE(p + 30),
      commentLength: buf.readUInt16LE(p + 32),
      diskStart: buf.readUInt16LE(p + 34),
      externalAttributes: buf.readUInt32LE(p + 38),
      localOffset: buf.readUInt32LE(p + 42),
    }
    const varEnd = p + 46 + e.nameLength + e.extraLength + e.commentLength
    if (varEnd > endAt) reject('zip_structure', 'central entry overruns')
    const nameBytes = buf.subarray(p + 46, p + 46 + e.nameLength)
    e.nameBytes = nameBytes
    e.name = nameBytes.toString('latin1')
    p = varEnd

    if (e.compressedSize === 0xffffffff || e.uncompressedSize === 0xffffffff || e.localOffset === 0xffffffff) reject('zip_zip64', `${e.name}: ZIP64 marker`)
    if (e.diskStart !== 0) reject('zip_zip64', `${e.name}: on another volume`)
    if ((e.flags & ~0x0800) !== 0) reject('zip_method', `${e.name}: flags ${e.flags.toString(16)}`)
    if (e.method !== 0 && e.method !== 8) reject('zip_method', `${e.name}: method ${e.method}`)
    if (e.extraLength !== 0) reject('zip_header_mismatch', `${e.name}: extra field`)
    if (e.commentLength !== 0) reject('zip_structure', `${e.name}: file comment`)
    if (e.method === 0 && e.compressedSize !== e.uncompressedSize) reject('zip_header_mismatch', `${e.name}: stored sizes differ`)

    const problem = pathProblem(e.name, limits)
    if (problem) reject('zip_name', `${JSON.stringify(e.name)}: ${problem}`)
    if (names.has(e.name)) reject('zip_name', `${e.name}: duplicate`)
    names.add(e.name)
    const parts = e.name.split('/')
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join('/')
      if (names.has(folder)) reject('zip_name', `${e.name}: ${folder} is also a file`)
      folders.add(folder)
    }
    if (folders.has(e.name)) reject('zip_name', `${e.name}: also a folder`)
    if (e.name !== MANIFEST_NAME && e.name !== SIG_NAME && !Object.hasOwn(MIME, extensionOf(e.name))) reject('zip_extension', `${e.name}: extension not allowed`)
    if (((e.externalAttributes >>> 16) & 0o170000) === 0o120000) reject('zip_symlink', `${e.name}: symlink`)

    if (e.uncompressedSize > limits.fileBytes) reject('zip_limits', over(e.name, `${e.uncompressedSize} bytes`, 'fileBytes', limits))
    totalUncompressed += e.uncompressedSize
    if (totalUncompressed > limits.unpackedBytes) reject('zip_limits', over('unpacked size', `${totalUncompressed} bytes`, 'unpackedBytes', limits))
    if (e.uncompressedSize > limits.ratioMinBytes && e.uncompressedSize > e.compressedSize * limits.compressionRatio) reject('zip_limits', `${e.name}: compression ratio ${Math.ceil(e.uncompressedSize / Math.max(1, e.compressedSize))} is over the compressionRatio limit of ${limits.compressionRatio}${limits.compressionRatio < LIMITS.compressionRatio ? ` (built-in ${LIMITS.compressionRatio})` : ''}`)
    entries.push(e)
  }
  if (p !== endAt) reject('zip_structure', 'central directory size does not match its entries')

  let expected = 0
  for (const e of entries) {
    if (e.localOffset !== expected) reject('zip_structure', `${e.name}: entry not where the previous one ended`)
    if (expected + 30 > cdOffset) reject('zip_structure', `${e.name}: local header overruns`)
    if (buf.readUInt32LE(expected) !== 0x04034b50) reject('zip_structure', `${e.name}: bad local header signature`)
    const flags = buf.readUInt16LE(expected + 6)
    const method = buf.readUInt16LE(expected + 8)
    const crc = buf.readUInt32LE(expected + 14)
    const compressedSize = buf.readUInt32LE(expected + 18)
    const uncompressedSize = buf.readUInt32LE(expected + 22)
    const nameLength = buf.readUInt16LE(expected + 26)
    const extraLength = buf.readUInt16LE(expected + 28)
    if (flags !== e.flags || method !== e.method || crc !== e.crc || compressedSize !== e.compressedSize ||
        uncompressedSize !== e.uncompressedSize || nameLength !== e.nameLength || extraLength !== 0) {
      reject('zip_header_mismatch', `${e.name}: local header differs from central directory`)
    }
    if (expected + 30 + nameLength > cdOffset) reject('zip_structure', `${e.name}: local header overruns`)
    if (!buf.subarray(expected + 30, expected + 30 + nameLength).equals(e.nameBytes)) reject('zip_header_mismatch', `${e.name}: local name differs`)
    e.dataOffset = expected + 30 + nameLength
    expected = e.dataOffset + e.compressedSize
    if (expected > cdOffset) reject('zip_structure', `${e.name}: data overruns the central directory`)
  }
  if (expected !== cdOffset) reject('zip_structure', 'gap before the central directory')
  return entries
}

function storedData(buf, e) {
  const data = buf.subarray(e.dataOffset, e.dataOffset + e.compressedSize)
  if (crc32(data) !== e.crc) reject('zip_content', `${e.name}: CRC differs`)
  return data
}

function entryData(buf, e) {
  const raw = buf.subarray(e.dataOffset, e.dataOffset + e.compressedSize)
  let data = raw
  if (e.method === 8) {
    let result
    try {
      result = inflateRawSync(raw, { info: true, maxOutputLength: Math.max(1, e.uncompressedSize) })
    } catch (error) {
      reject('zip_content', `${e.name}: deflate stream ${error.code ?? error.message}`)
    }
    // Node stops at the end of the deflate stream and ignores what follows; bytesWritten is
    // the input it consumed.
    if (result.engine.bytesWritten !== raw.length) reject('zip_content', `${e.name}: data after the deflate stream`)
    data = result.buffer
  }
  if (data.length !== e.uncompressedSize) reject('zip_content', `${e.name}: length differs`)
  if (crc32(data) !== e.crc) reject('zip_content', `${e.name}: CRC differs`)
  return data
}

const SHA256 = /^[0-9a-f]{64}$/
const isInt = (v, min = 0) => Number.isSafeInteger(v) && v >= min
// C0/C1 controls and the bidirectional formatting characters.
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/

function field(ok, name) {
  if (!ok) reject('manifest_field', name)
}

function displayString(value, name, limits) {
  field(typeof value === 'string' && value.length >= 1 && value.length <= limits.stringChars && !UNSAFE_CHARS.test(value), name)
}

function validateManifest(m, limits) {
  field(m !== null && typeof m === 'object' && !Array.isArray(m), 'manifest is not an object')
  field(m.format === FORMAT, 'format')
  field(isInt(m.formatVersion), 'formatVersion')
  field(isInt(m.apiVersion), 'apiVersion')
  if (!FORMAT_VERSIONS.includes(m.formatVersion)) reject('manifest_version', `formatVersion ${m.formatVersion} not supported`)
  if (!API_VERSIONS.includes(m.apiVersion)) reject('manifest_version', `apiVersion ${m.apiVersion} not supported`)
  if (m.minRuntime !== undefined) {
    const mr = typeof m.minRuntime === 'string' && /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/.exec(m.minRuntime)
    field(mr, 'minRuntime')
    const [major, minor] = RUNTIME_VERSION.split('.').map(Number)
    if (Number(mr[1]) !== major || Number(mr[2]) > minor) reject('manifest_version', `minRuntime ${m.minRuntime} not supported`)
  }
  const versions = minPlayProblem(m)
  if (versions) reject('manifest_field', versions)
  field(typeof m.id === 'string' && GAME_ID.test(m.id), 'id')
  displayString(m.title, 'title', limits)
  displayString(m.version, 'version', limits)

  field(Array.isArray(m.files), 'files')
  const paths = new Set()
  for (const f of m.files) {
    field(f !== null && typeof f === 'object' && !Array.isArray(f), 'files[] entry')
    field(typeof f.path === 'string' && pathProblem(f.path, limits) === null, 'files[].path')
    if (f.path === MANIFEST_NAME || f.path === SIG_NAME) reject('zip_files_mismatch', `files lists ${f.path}`)
    field(!paths.has(f.path), 'files[].path duplicate')
    paths.add(f.path)
    field(isInt(f.size) && f.size <= limits.fileBytes, 'files[].size')
    field(typeof f.sha256 === 'string' && SHA256.test(f.sha256), 'files[].sha256')
  }
  // The runtime resolves manifest.json and asset paths against the page address.
  field(typeof m.entry === 'string' && paths.has(m.entry) && extensionOf(m.entry) === '.html' && !m.entry.includes('/'), 'entry')
  if (m.cover !== undefined) field(typeof m.cover === 'string' && paths.has(m.cover), 'cover')
  if (m.players !== undefined) {
    field(Array.isArray(m.players) && m.players.length >= 1 && m.players.every(p => p === 1 || p === 2) && new Set(m.players).size === m.players.length, 'players')
  }
  if (m.pad !== undefined) {
    const problem = padProblem(m.pad)
    if (problem) reject('manifest_field', problem)
  }
  if (m.languages !== undefined) {
    const problem = languagesProblem(m.languages)
    if (problem) reject('manifest_field', problem)
  }
  // Only the pointer and the file's presence: the texts are checked by `check` and by whoever reads them.
  if (m.listing !== undefined) field(m.listing === LISTING_NAME && paths.has(LISTING_NAME), 'listing')
  if (m.padSetup !== undefined) {
    const problem = padSetupFieldProblem(m)
    if (problem) reject('manifest_field', problem)
  }
  if (m.orientation !== undefined) field(m.orientation === 'landscape' || m.orientation === 'portrait', 'orientation')
  if (m.logicalSize !== undefined) {
    const s = m.logicalSize
    field(s !== null && typeof s === 'object' && isInt(s.width, 1) && isInt(s.height, 1) && s.width <= 8192 && s.height <= 8192, 'logicalSize')
  }
  if (m.assets !== undefined) {
    field(m.assets !== null && typeof m.assets === 'object' && !Array.isArray(m.assets), 'assets')
    if (m.assets.groups !== undefined) {
      const g = m.assets.groups
      field(g !== null && typeof g === 'object' && !Array.isArray(g), 'assets.groups')
      for (const [name, list] of Object.entries(g)) {
        field(/^[a-z0-9_-]{1,32}$/.test(name), 'assets.groups name')
        field(Array.isArray(list) && list.every(p => typeof p === 'string' && paths.has(p)), `assets.groups.${name}`)
      }
    }
  }
  if (m.studioVersion !== undefined) field(typeof m.studioVersion === 'string' && m.studioVersion.length <= 64, 'studioVersion')
}
