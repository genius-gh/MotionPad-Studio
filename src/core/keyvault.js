// The container that holds an author key under a passphrase. Choices and parameters are written
// down in docs/keys.md.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { b64url, fromB64url } from './keys.js'

export const FORMAT = 'mpstudio-key'
export const VERSION = 1
export const SCRYPT = { N: 131072, r: 8, p: 1 }
export const MIN_PASSPHRASE = 8
const KEY_BYTES = 32
const SALT_BYTES = 16
const IV_BYTES = 12
const TAG_BYTES = 16
export const MAX_FILE_BYTES = 4096
const MAX_CT_BYTES = 256
const MAXMEM = 256 * 1024 * 1024

export class KeyError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

// NFKC so the same typed passphrase gives the same bytes on every keyboard and platform; the
// minimum length applies to what is actually used.
const normalised = (passphrase) => passphrase.normalize('NFKC')

export function checkPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || [...normalised(passphrase)].length < MIN_PASSPHRASE) throw new KeyError('KEY_PASSPHRASE_SHORT', `a passphrase needs at least ${MIN_PASSPHRASE} characters`)
}

function derive(passphrase, salt, { N, r, p }) {
  const bytes = Buffer.from(normalised(passphrase), 'utf8')
  try {
    return scryptSync(bytes, salt, KEY_BYTES, { N, r, p, maxmem: MAXMEM })
  } finally {
    bytes.fill(0)
  }
}

// The authenticated header: field order is fixed so the same bytes are rebuilt when reading.
function headerText(h) {
  return JSON.stringify({ format: FORMAT, version: VERSION, kind: h.kind, kdf: 'scrypt', N: h.N, r: h.r, p: h.p, salt: h.salt, cipher: 'aes-256-gcm', iv: h.iv, pub: h.pub })
}

const checkOf = (header, ct, tag) => createHash('sha256').update(`${header}\n${ct}\n${tag}`).digest('hex')

/** Seals the PKCS#8 DER bytes under the passphrase. kind is "key" (stored key) or "backup". pub is the raw public key. */
export function seal(der, passphrase, { kind, pub }) {
  checkPassphrase(passphrase)
  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const h = { kind, ...SCRYPT, salt: b64url(salt), iv: b64url(iv), pub: b64url(pub) }
  const header = headerText(h)
  const cipher = createCipheriv('aes-256-gcm', derive(passphrase, salt, SCRYPT), iv, { authTagLength: TAG_BYTES })
  cipher.setAAD(Buffer.from(header, 'utf8'))
  const ct = b64url(Buffer.concat([cipher.update(der), cipher.final()]))
  const tag = b64url(cipher.getAuthTag())
  return `${JSON.stringify({ ...JSON.parse(header), ct, tag, check: checkOf(header, ct, tag) }, null, 2)}\n`
}

/** 'pem' for a plain PEM, 'sealed' for a container, 'unknown' for anything else. */
export function classify(text) {
  const t = text.trimStart()
  if (t.startsWith('-----BEGIN')) return 'pem'
  if (t.startsWith('{')) return 'sealed'
  return 'unknown'
}

const KNOWN_FIELDS = new Set(['format', 'version', 'kind', 'kdf', 'N', 'r', 'p', 'salt', 'cipher', 'iv', 'pub', 'ct', 'tag', 'check'])

const corrupt = (why) => new KeyError('KEY_CORRUPT', `the key file is damaged or is not an mpstudio key file (${why}); restore it from your backup with: mpstudio key import <backup file> --force`)

// Structure and bounds, checked before any key derivation so a damaged file never costs memory.
function parse(text, kind) {
  if (Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES) throw corrupt('too large')
  let o
  try { o = JSON.parse(text) } catch { throw corrupt('not readable') }
  if (o === null || typeof o !== 'object') throw corrupt('not an object')
  if (o.format !== FORMAT || o.version !== VERSION) throw corrupt('unknown format or version')
  if (o.kind !== 'key' && o.kind !== 'backup') throw corrupt('unknown kind')
  if (kind !== undefined && o.kind !== kind) throw new KeyError('KEY_WRONG_KIND', `this file is the wrong kind of mpstudio file here (expected a ${kind} file); a backup is restored with: mpstudio key import <backup file>`)
  for (const name of Object.keys(o)) if (!KNOWN_FIELDS.has(name)) throw corrupt('unknown field')
  if (o.kdf !== 'scrypt' || o.cipher !== 'aes-256-gcm') throw corrupt('unknown algorithm')
  if (o.N !== SCRYPT.N || o.r !== SCRYPT.r || o.p !== SCRYPT.p) throw corrupt('unsupported parameters')
  const salt = fromB64url(o.salt)
  const iv = fromB64url(o.iv)
  const pub = fromB64url(o.pub)
  const ct = fromB64url(o.ct)
  const tag = fromB64url(o.tag)
  if (!salt || salt.length !== SALT_BYTES || !iv || iv.length !== IV_BYTES || !pub || pub.length !== 32 || !ct || ct.length < 1 || ct.length > MAX_CT_BYTES || !tag || tag.length !== TAG_BYTES) throw corrupt('bad field')
  const header = headerText(o)
  if (typeof o.check !== 'string' || o.check !== checkOf(header, o.ct, o.tag)) throw corrupt('checksum does not match')
  return { o, header, salt, iv, pub, ct, tag }
}

/** The raw public key stored in the header of a container of the given kind (public, readable without the passphrase). */
export function sealedPublic(text, kind = 'key') {
  return parse(text, kind).pub
}

/**
 * Returns { der, pub }. KEY_CORRUPT: the file does not hold together (checksum or structure).
 * KEY_WRONG_PASSPHRASE: the file is intact but the passphrase does not open it.
 */
export function open(text, passphrase, kind) {
  const { o, header, salt, iv, pub, ct, tag } = parse(text, kind)
  const decipher = createDecipheriv('aes-256-gcm', derive(passphrase, salt, o), iv, { authTagLength: TAG_BYTES })
  decipher.setAAD(Buffer.from(header, 'utf8'))
  decipher.setAuthTag(tag)
  try {
    return { der: Buffer.concat([decipher.update(ct), decipher.final()]), pub }
  } catch {
    throw new KeyError('KEY_WRONG_PASSPHRASE', 'wrong passphrase')
  }
}
