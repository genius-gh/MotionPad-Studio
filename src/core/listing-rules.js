// listing.json: the listing texts and the age rating a package can carry, so that a publishing
// service can fill in its upload form from the package (docs/tags-and-listing.md). The limits, the
// width rule and the ratings are the ones such a service applies to the same fields; the package
// reader only checks that the manifest points at the file, and `check` and `export` check the content.
import { makeFinding } from './findings.js'
import { parseStrictJson, StrictJsonError } from './json-strict.js'
import { LANGUAGE_TAG, LISTING_NAME, MAX_LANGUAGES, hasEnglish, languagesProblem } from './spec.js'

export const LISTING_FORMAT = 'motionpad-listing'
export const LISTING_FORMAT_VERSIONS = Object.freeze([1])
export const LISTING_MAX_BYTES = 64 * 1024

/** Per field: `width` counts East Asian wide characters as 2 and combining marks as 0; `chars` counts grapheme clusters. */
export const LISTING_LIMITS = Object.freeze({
  title: Object.freeze({ max: 40, mode: 'width' }),
  summary: Object.freeze({ max: 80, mode: 'width' }),
  description: Object.freeze({ max: 2000, mode: 'chars' }),
  updateNotes: Object.freeze({ max: 500, mode: 'chars' }),
})
export const LISTING_RATINGS = Object.freeze(['all', '7+', '12+'])
/** The language whose title a publishing service requires. */
export const LISTING_REQUIRED_LANGUAGE = 'zh-Hant'
/**
 * The languages the player app and its catalogue show a game's page in. The catalogue reads the
 * texts of a package under exactly these keys, so a draft has a place for each.
 */
export const CATALOGUE_LANGUAGES = Object.freeze(['zh-Hant', 'zh-Hans', 'en', 'ja'])

const TOP_KEYS = new Set(['format', 'formatVersion', 'texts', 'rating'])

// East Asian Wide and Fullwidth ranges (EastAsianWidth.txt W and F: Hangul, CJK, fullwidth forms,
// emoji blocks). The table is kept identical to the service's, not completed: a width that differs
// from the service's would let a title pass here and fail there.
const WIDE = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf],
  [0x4e00, 0xa4cf], [0xa960, 0xa97f], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe10, 0xfe19], [0xfe30, 0xfe6f], [0xff00, 0xff60],
  [0xffe0, 0xffe6], [0x1f300, 0x1f64f], [0x1f680, 0x1f6ff], [0x1f900, 0x1f9ff], [0x20000, 0x3fffd],
]
const isWide = (cp) => WIDE.some(([a, b]) => cp >= a && cp <= b)
const COMBINING = /^[\p{Mn}\p{Me}]$/u

/** Display width: wide and fullwidth code points 2, combining marks 0, every other code point 1. */
export function displayWidth(s) {
  let w = 0
  for (const ch of s) {
    if (COMBINING.test(ch)) continue
    w += isWide(ch.codePointAt(0)) ? 2 : 1
  }
  return w
}

const segmenter = new Intl.Segmenter('und', { granularity: 'grapheme' })

/** The number of grapheme clusters (what a reader counts as characters). */
export function graphemeCount(s) {
  let n = 0
  for (const _ of segmenter.segment(s)) n += 1 // eslint-disable-line no-unused-vars
  return n
}

/**
 * Why a text is not well-formed UTF-16, or null. Only a \u escape in the JSON can write such a text;
 * the player app then draws the whole of it as one replacement character.
 */
export function halfCharacter(text) {
  if (text.isWellFormed()) return null
  const at = text.search(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/)
  return `has half a character in it (an unpaired surrogate, \\u${text.charCodeAt(at).toString(16)}, at character ${at + 1}), which is not text`
}

/** A text as it is measured and stored: NFC, without leading and trailing white space. */
export const listingText = (s) => s.normalize('NFC').trim()

export const measureListing = (field, s) => (LISTING_LIMITS[field].mode === 'width' ? displayWidth(listingText(s)) : graphemeCount(listingText(s)))

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isEmptyPlace = (field, text) => Object.hasOwn(LISTING_LIMITS, field) && typeof text === 'string' && listingText(text) === ''

/**
 * A project's listing.json value as the package carries it: without the draft's "note" and without
 * the places still empty. A language with no text at all is left out and named in `unwritten`; one
 * with a summary and no title stays, for the rules to refuse. `changed` is false when there was
 * nothing to leave out.
 */
function writtenPart(value) {
  if (!isObject(value) || !isObject(value.texts)) return { value, unwritten: [], changed: false }
  const unwritten = []
  const texts = []
  let changed = typeof value.note === 'string'
  for (const [tag, entry] of Object.entries(value.texts)) {
    if (!isObject(entry)) { texts.push([tag, entry]); continue }
    const fields = Object.entries(entry)
    const kept = fields.filter(([field, text]) => !isEmptyPlace(field, text))
    if (kept.length < fields.length || kept.length === 0) changed = true
    if (kept.length === 0) unwritten.push(tag)
    else texts.push([tag, Object.fromEntries(kept)])
  }
  if (!changed) return { value, unwritten, changed }
  const top = Object.entries(value).filter(([key, v]) => !(key === 'note' && typeof v === 'string'))
  return { value: Object.fromEntries(top.map(([key, v]) => [key, key === 'texts' ? Object.fromEntries(texts) : v])), unwritten, changed }
}

/** The bytes export packs for a project's listing.json: the file itself when it has no empty place. */
export function packedListing(bytes) {
  let value
  try { value = parseStrictJson(bytes, 8) } catch { return bytes }
  const written = writtenPart(value)
  return written.changed ? Buffer.from(`${JSON.stringify(written.value, null, 2)}\n`, 'utf8') : bytes
}

const shown = (value) => JSON.stringify(typeof value === 'string' ? value.slice(0, 40) : value === null ? null : typeof value)

/**
 * The findings for a parsed listing.json value. `languages` is the game's declared "languages"
 * (game.json or the manifest), or undefined. `project`: the file in the project folder, which may
 * still have empty places (writtenPart); a packed file may not. Warnings are given only when there
 * is no error.
 */
export function listingValueFindings(given, { languages, file = LISTING_NAME, project = false } = {}) {
  const { value, unwritten } = project ? writtenPart(given) : { value: given, unwritten: [] }
  const found = []
  const add = (code, message, key) => found.push(makeFinding(code, message, { file, ...(key ? { key } : {}) }))
  if (!isObject(value)) {
    add('E_LISTING_FORMAT', `${file} must hold one JSON object`)
    return found
  }
  if (value.format !== LISTING_FORMAT) {
    add('E_LISTING_FORMAT', `${file}: "format" must be "${LISTING_FORMAT}" (got ${shown(value.format)})`)
    return found
  }
  if (!Number.isSafeInteger(value.formatVersion)) {
    add('E_LISTING_FORMAT', `${file}: "formatVersion" must be a whole number (got ${shown(value.formatVersion)})`)
    return found
  }
  if (!LISTING_FORMAT_VERSIONS.includes(value.formatVersion)) {
    add('E_LISTING_VERSION', `${file}: formatVersion ${value.formatVersion} is not one this Studio reads (${LISTING_FORMAT_VERSIONS.join(', ')})`)
    return found
  }
  for (const key of Object.keys(value)) if (!TOP_KEYS.has(key)) add('E_LISTING_UNKNOWN_KEY', `${file}: unknown field ${shown(key)}`, `key:${key}`)
  if (value.rating !== undefined && !LISTING_RATINGS.includes(value.rating)) add('E_LISTING_RATING', `${file}: "rating" must be one of ${LISTING_RATINGS.map(r => `"${r}"`).join(', ')} (got ${shown(value.rating)})`)
  const texts = value.texts
  const tags = isObject(texts) ? Object.keys(texts) : null
  if (tags?.length === 0 && unwritten.length > 0) {
    add('E_LISTING_TEXT', `${file}: no language has a title yet; write at least one, or remove the file to export without listing texts`)
    return found
  }
  if (tags === null || tags.length < 1 || tags.length > MAX_LANGUAGES) {
    add('E_LISTING_FORMAT', `${file}: "texts" must be an object of 1 to ${MAX_LANGUAGES} languages, each with its texts`)
    return found
  }
  const seen = new Set()
  for (const tag of tags) {
    if (!LANGUAGE_TAG.test(tag)) { add('E_LISTING_LANGUAGE', `${file}: ${shown(tag)} is not a language tag such as "en", "zh-Hant" or "pt-BR"`, `lang:${tag}`); continue }
    if (seen.has(tag.toLowerCase())) { add('E_LISTING_LANGUAGE', `${file}: ${shown(tag)} is in "texts" twice (language tags are not case-sensitive)`, `lang:${tag.toLowerCase()}`); continue }
    seen.add(tag.toLowerCase())
    const entry = texts[tag]
    if (!isObject(entry)) { add('E_LISTING_FORMAT', `${file}: texts.${tag} must be an object with "title" and optionally "summary", "description" and "updateNotes"`, `entry:${tag}`); continue }
    for (const key of Object.keys(entry)) if (!Object.hasOwn(LISTING_LIMITS, key)) add('E_LISTING_UNKNOWN_KEY', `${file}: texts.${tag}: unknown field ${shown(key)}`, `key:${tag}.${key}`)
    if (entry.title === undefined) add('E_LISTING_TEXT', `${file}: texts.${tag} has no "title"`, `text:${tag}.title`)
    for (const [field, limit] of Object.entries(LISTING_LIMITS)) {
      const text = entry[field]
      if (text === undefined) continue
      if (typeof text !== 'string' || listingText(text) === '') { add('E_LISTING_TEXT', `${file}: texts.${tag}.${field} must be text that is not empty (got ${typeof text === 'string' ? 'only white space' : shown(text)})`, `text:${tag}.${field}`); continue }
      const half = halfCharacter(text)
      if (half) { add('E_LISTING_TEXT', `${file}: texts.${tag}.${field} ${half}`, `text:${tag}.${field}`); continue }
      const size = measureListing(field, text)
      if (size > limit.max) add('E_LISTING_TEXT_LENGTH', `${file}: texts.${tag}.${field} is ${size} ${limit.mode === 'width' ? 'columns wide' : 'characters'}; at most ${limit.max}${limit.mode === 'width' ? ' (Chinese, Japanese and Korean characters count 2)' : ''}`, `text:${tag}.${field}`)
    }
  }
  if (found.some(f => f.severity === 'error')) return found
  if (!tags.includes(LISTING_REQUIRED_LANGUAGE)) add('W_LISTING_NO_ZH_HANT', `${file}: no "${LISTING_REQUIRED_LANGUAGE}" texts${tags.some(t => t.toLowerCase() === 'zh-hant') ? ` (the key must be written "${LISTING_REQUIRED_LANGUAGE}")` : ''}`)
  if (!hasEnglish(tags)) add('W_LISTING_NO_EN', `${file}: no English texts (en, en-US, ...)`)
  const waiting = unwritten.filter(tag => tag !== LISTING_REQUIRED_LANGUAGE && !hasEnglish([tag]))
  if (waiting.length > 0) add('W_LISTING_NOT_WRITTEN', `${file}: no texts yet in ${waiting.map(shown).join(', ')}; export leaves an empty language out of the package`)
  if (languages !== undefined && languagesProblem(languages) === null) {
    const declared = new Set(languages.map(l => l.toLowerCase()))
    // The catalogue's languages are the store page's, whatever languages the game itself is in, and
    // the draft has a place for each, so they never count as undeclared.
    const asked = (tag) => CATALOGUE_LANGUAGES.includes(tag) || hasEnglish([tag])
    for (const tag of tags) if (!declared.has(tag.toLowerCase()) && !asked(tag)) add('W_LISTING_LANG_NOT_DECLARED', `${file}: texts in ${shown(tag)}, which is not in the game's "languages" ${JSON.stringify(languages)}`, `lang:${tag.toLowerCase()}`)
  }
  return found
}

/** The findings for the bytes of listing.json, or for no file (undefined). */
export function listingFindings(bytes, options = {}) {
  const file = options.file ?? LISTING_NAME
  if (bytes === undefined || bytes === null) return [makeFinding('W_LISTING_MISSING', `no ${LISTING_NAME}: the game carries no listing texts`, { file })]
  if (bytes.length > LISTING_MAX_BYTES) return [makeFinding('E_LISTING_FILE', `${file} is ${bytes.length} bytes; at most ${LISTING_MAX_BYTES}`, { file })]
  let value
  try {
    value = parseStrictJson(bytes, 8)
  } catch (error) {
    if (!(error instanceof StrictJsonError)) throw error
    return [makeFinding('E_LISTING_JSON', `${file} is not strict JSON in UTF-8: ${error.message}`, { file })]
  }
  return listingValueFindings(value, options)
}

/** The error messages of listingFindings; for code that must refuse, not report. */
export const listingErrors = (bytes, options) => listingFindings(bytes, options).filter(f => f.severity === 'error').map(f => f.message)

/** The key the catalogue reads for a declared language: its own spelling of Chinese, English and Japanese, any other tag as it is. */
function catalogueKey(tag) {
  const primary = tag.split('-')[0].toLowerCase()
  if (primary === 'zh') return /-hans\b|^zh-(cn|sg)\b/i.test(tag) ? 'zh-Hans' : 'zh-Hant'
  return primary === 'en' || primary === 'ja' ? primary : tag
}

const DRAFT_NOTE = 'Write each language for the people who read it, and leave a place empty rather than copy another language into it: an empty place is not packed. zh-Hans (Simplified Chinese) is not a copy of zh-Hant (Traditional Chinese): the characters and many of the words are different. This note is not packed.'

/**
 * A listing.json a project starts from: a place for each language of the catalogue and each other
 * one the game declares. The game's title is in one language, so it is written once, in the first
 * declared one (English when none is declared).
 */
export function listingTemplate(config) {
  const declared = config.languages !== undefined && languagesProblem(config.languages) === null ? config.languages.map(catalogueKey) : ['en']
  const title = typeof config.title === 'string' ? config.title : ''
  const tags = [...new Set([...CATALOGUE_LANGUAGES, ...declared])].slice(0, MAX_LANGUAGES)
  return { format: LISTING_FORMAT, formatVersion: LISTING_FORMAT_VERSIONS.at(-1), note: DRAFT_NOTE, texts: Object.fromEntries(tags.map(tag => [tag, { title: tag === declared[0] ? title : '', summary: '', description: '' }])) }
}
