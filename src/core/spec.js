// Constants of the .mpsg format and the host security settings (contract proposal, parts C and D).

export const FORMAT = 'motionpad-studio-game'
// 2 only for a package that needs a newer Play than the first (minPlay, pad-setup.js); raised once.
export const FORMAT_VERSIONS = [1, 2]
export const API_VERSIONS = [1]
// The runtime Studio serves, contracts/motionpad-web/motionpad.js, which says the same number.
export const RUNTIME_VERSION = '1.5.0'
// The newest runtime (major.minor) that every player app already out carries, so the highest
// "minRuntime" a game may ask for: an app refuses a package that asks for more than it has. Raise it
// only when no app with an older runtime is in use.
export const HOSTS_HAVE_RUNTIME = '1.3'

// The one id rule: the manifest reader, create, check and export all use it.
export const GAME_ID = /^[a-z0-9_-]{1,32}$/

// The one rule for the optional "languages" list (BCP 47 tags the game's text is written in): the
// manifest reader, check and export all use it. Tags are kept as written; duplicates are found
// without regard to case because BCP 47 tags are case-insensitive.
export const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/
export const MAX_LANGUAGES = 32

/** Why a "languages" value is not acceptable, or null. */
export function languagesProblem(languages) {
  if (!Array.isArray(languages) || languages.length < 1 || languages.length > MAX_LANGUAGES) return `languages must be a list of 1 to ${MAX_LANGUAGES} language tags`
  const seen = new Set()
  for (const tag of languages) {
    if (typeof tag !== 'string') return `languages: every entry must be a language tag such as "en", "zh-Hant" or "pt-BR" (one is ${tag === null ? 'null' : `of type ${typeof tag}`})`
    if (!LANGUAGE_TAG.test(tag)) return `languages: ${JSON.stringify(tag.slice(0, 40))} is not a language tag such as "en", "zh-Hant" or "pt-BR"`
    const key = tag.toLowerCase()
    if (seen.has(key)) return `languages: ${JSON.stringify(tag)} is listed twice`
    seen.add(key)
  }
  return null
}

/** Whether a valid "languages" list names English (a tag whose primary subtag is en). */
export const hasEnglish = (languages) => languages.some(tag => tag.split('-')[0].toLowerCase() === 'en')

export const MANIFEST_NAME = 'manifest.json'
export const SIG_NAME = 'manifest.sig'
// The optional listing texts (listing-rules.js). The manifest field "listing" may only name this
// file, at the top of the package and in "files", so the texts are signed with the game.
export const LISTING_NAME = 'listing.json'

export const LIMITS = Object.freeze({
  packageBytes: 256 * 1024 * 1024,
  unpackedBytes: 512 * 1024 * 1024,
  entries: 4096,
  fileBytes: 128 * 1024 * 1024,
  nameBytes: 200,
  manifestBytes: 1024 * 1024,
  compressionRatio: 200,
  // The ratio limit applies only to entries larger than this; small text files compress far
  // beyond 200x without being a decompression bomb.
  ratioMinBytes: 1024 * 1024,
  centralDirectoryBytes: 2 * 1024 * 1024,
  manifestDepth: 16,
  stringChars: 200,
})

/**
 * The limits one check or read applies: the built-in ones, with any of them lowered by the caller
 * (a host or distribution channel can publish stricter limits than the format maximum). A value
 * above the built-in one, an unknown key or a value that is not a positive integer throws, because
 * the built-in values are safety limits of the reader, not defaults to raise.
 * Returns { limits, tightened } where tightened lists { key, value, builtin } for what was lowered.
 */
export function resolveLimits(supplied) {
  if (supplied === undefined || supplied === null) return { limits: LIMITS, tightened: [] }
  if (typeof supplied !== 'object' || Array.isArray(supplied)) throw new Error('limits must be an object of limit names and numbers')
  const limits = { ...LIMITS }
  const tightened = []
  for (const [key, value] of Object.entries(supplied)) {
    if (!Object.hasOwn(LIMITS, key)) throw new Error(`limits: unknown limit "${key}"; known: ${Object.keys(LIMITS).join(', ')}`)
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`limits: ${key} must be a positive whole number (got ${JSON.stringify(value)})`)
    if (value > LIMITS[key]) throw new Error(`limits: ${key} ${value} is above the built-in ${LIMITS[key]}; limits can only be tightened`)
    if (value < LIMITS[key]) tightened.push({ key, value, builtin: LIMITS[key] })
    limits[key] = value
  }
  return { limits: Object.freeze(limits), tightened }
}

/** The line a report prints for the limits it applied. */
export function limitsLine(tightened) {
  return tightened.length === 0
    ? 'limits: the built-in format limits'
    : `limits: ${tightened.map(t => `${t.key}=${t.value} (built-in ${t.builtin})`).join(', ')}; the others are the built-in format limits`
}

export const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
})

// Text formats, WebAssembly and engine data packs shrink a lot under deflate (a Godot .wasm to
// about a quarter); already-compressed media is stored.
export const DEFLATE_EXTENSIONS = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.wasm', '.pck', '.wav'])

export const AUDIO_EXTENSIONS = new Set(['.wav', '.m4a', '.mp3'])

export const CODES = Object.freeze([
  'zip_structure', 'zip_zip64', 'zip_limits', 'zip_method', 'zip_header_mismatch', 'zip_name',
  'zip_symlink', 'zip_order', 'zip_files_mismatch', 'zip_content', 'zip_extension',
  'sig_missing', 'sig_invalid', 'manifest_json', 'manifest_field', 'manifest_version',
])

export const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"

export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), accelerometer=(), gyroscope=(), magnetometer=(), usb=(), bluetooth=(), payment=(), display-capture=()'

export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': CSP,
  'Permissions-Policy': PERMISSIONS_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
})

export function extensionOf(path) {
  const slash = path.lastIndexOf('/')
  const dot = path.lastIndexOf('.')
  return dot > slash ? path.slice(dot).toLowerCase() : ''
}

const RESERVED = new Set(['con', 'prn', 'aux', 'nul',
  ...Array.from({ length: 9 }, (_, i) => `com${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `lpt${i + 1}`)])

/** The host serves its own files (the runtime) under this folder, so a package may not hold one. */
export const HOST_PREFIX = '__motionpad'

/** Z6 for one path; returns a reason string or null. */
export function pathProblem(path, limits = LIMITS) {
  if (typeof path !== 'string' || path.length === 0) return 'empty'
  if (Buffer.byteLength(path, 'utf8') > limits.nameBytes) return 'too long'
  if (!/^[a-z0-9_./-]+$/.test(path)) return 'characters outside a-z 0-9 - _ . /'
  if (path.startsWith('/') || path.endsWith('/')) return 'leading or trailing /'
  if (path === HOST_PREFIX || path.startsWith(`${HOST_PREFIX}/`)) return 'reserved for the host'
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') return 'empty, . or .. segment'
    if (RESERVED.has(segment.split('.')[0])) return 'Windows reserved name'
  }
  return null
}

/** A lower-case kebab-case spelling of a package path ("Player Sprite.PNG" -> "player-sprite.png"). */
export function suggestPath(path) {
  return String(path).split('/').map((segment) => {
    const dot = segment.lastIndexOf('.')
    const stem = dot > 0 ? segment.slice(0, dot) : segment
    const ext = dot > 0 ? segment.slice(dot).toLowerCase().replace(/[^a-z0-9.]/g, '') : ''
    const kebab = stem.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9_.]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '')
    return (kebab || 'file') + ext
  }).join('/')
}

/** The sentence `check` and `export` give for a path that pathProblem refuses. */
export function pathAdvice(path, problem) {
  if (!problem.startsWith('characters outside')) return `${path}: file name is ${problem}`
  const fix = suggestPath(path)
  return `${path}: file names may only use lower-case a-z, 0-9, - _ . and /; rename it to "${fix}" (lower-case kebab-case) and update every reference to it in the game's files`
}
