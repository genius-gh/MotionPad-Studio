// Ed25519 author keys, the detached JWS in manifest.sig, the origin key and the fingerprint
// (contract proposal, part C).
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'

export const SIG_TYP = 'mpsg-sig+jws'

export function b64url(bytes) {
  return Buffer.from(bytes).toString('base64url')
}

/** Strict base64url: alphabet only, no padding, and the decoding re-encodes to the same text. */
export function fromB64url(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) return null
  const bytes = Buffer.from(text, 'base64url')
  return bytes.toString('base64url') === text ? bytes : null
}

export function generateKey() {
  return generateKeyPairSync('ed25519').privateKey
}

export function privateKeyToPem(key) {
  return key.export({ type: 'pkcs8', format: 'pem' })
}

export function privateKeyFromPem(pem) {
  const key = createPrivateKey(pem)
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('the author key is not an Ed25519 key')
  return key
}

export function privateKeyToDer(key) {
  return key.export({ type: 'pkcs8', format: 'der' })
}

export function privateKeyFromDer(der) {
  const key = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('the author key is not an Ed25519 key')
  return key
}

/** The raw 32-byte public key of a private or public KeyObject. */
export function rawPublicKey(key) {
  const pub = key.type === 'private' ? createPublicKey(key) : key
  return Buffer.from(pub.export({ format: 'jwk' }).x, 'base64url')
}

export function publicKeyFromRaw(raw) {
  return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64url(raw) }, format: 'jwk' })
}

/** The header exactly as the contract orders it, without whitespace. */
export function sigHeader(rawPub) {
  return `{"alg":"Ed25519","typ":"${SIG_TYP}","pub":"${b64url(rawPub)}"}`
}

/** manifest.sig for the given manifest bytes: BASE64URL(header)..BASE64URL(signature). */
export function signManifest(manifestBytes, privateKey) {
  const header = b64url(Buffer.from(sigHeader(rawPublicKey(privateKey)), 'ascii'))
  const input = Buffer.from(`${header}.${b64url(manifestBytes)}`, 'ascii')
  return `${header}..${b64url(sign(null, input, privateKey))}`
}

/**
 * Checks manifest.sig against the manifest bytes. Returns { ok: true, publicKey } or
 * { ok: false, reason }. Only the exact header of sigHeader() is accepted.
 */
export function verifyManifestSig(sigText, manifestBytes) {
  const parts = sigText.split('.')
  if (parts.length !== 3 || parts[1] !== '') return { ok: false, reason: 'not a detached JWS' }
  const headerBytes = fromB64url(parts[0])
  const signature = fromB64url(parts[2])
  if (!headerBytes || !signature) return { ok: false, reason: 'bad base64url' }
  if (signature.length !== 64) return { ok: false, reason: 'signature is not 64 bytes' }
  let header
  try { header = JSON.parse(headerBytes.toString('utf8')) } catch { return { ok: false, reason: 'header is not JSON' } }
  if (header === null || typeof header !== 'object' || typeof header.pub !== 'string') return { ok: false, reason: 'header has no pub' }
  const pub = fromB64url(header.pub)
  if (!pub || pub.length !== 32) return { ok: false, reason: 'pub is not 32 bytes' }
  if (headerBytes.toString('latin1') !== sigHeader(pub)) return { ok: false, reason: 'header is not the expected header' }
  const input = Buffer.from(`${parts[0]}.${b64url(manifestBytes)}`, 'ascii')
  let good = false
  try { good = verify(null, input, publicKeyFromRaw(pub), signature) } catch { good = false }
  return good ? { ok: true, publicKey: pub } : { ok: false, reason: 'signature does not verify' }
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function base32(bytes) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
    value &= (1 << bits) - 1
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out
}

/** base32(sha256(UTF8(id) || 0x00 || pub)), first 26 characters, lower case. */
export function originKey(id, rawPub) {
  const digest = createHash('sha256').update(Buffer.from(id, 'utf8')).update(Buffer.from([0])).update(rawPub).digest()
  return base32(digest).slice(0, 26)
}

/** First 16 bytes of sha256(pub) in hex, a space every 4 characters. */
export function fingerprint(rawPub) {
  const hex = createHash('sha256').update(rawPub).digest('hex').slice(0, 32)
  return hex.match(/.{4}/g).join(' ')
}
