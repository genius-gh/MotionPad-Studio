// `mpstudio listing` and the MCP `listing` tool: listing.json in the project folder, the listing
// texts that export packs into the game (listing-rules.js). The command writes a starting file
// once and never overwrites it; afterwards, and through MCP always, it only reports.
import { lstat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { LISTING_FILE, LISTING_NAME, readListingSource, readProjectConfig } from './package.js'
import { LISTING_LIMITS, LISTING_MAX_BYTES, listingFindings, listingTemplate, listingText, measureListing } from './listing-rules.js'
import { parseStrictJson } from './json-strict.js'

export { LISTING_FILE, LISTING_NAME }

const exists = (path) => lstat(path).then(() => true, (error) => { if (error.code === 'ENOENT') return false; throw error })

/** Per language, how long each text is against its limit; only for a file that parses. */
function textSizes(bytes) {
  let value
  try { value = parseStrictJson(bytes, 8) } catch { return [] }
  const texts = value?.texts
  if (texts === null || typeof texts !== 'object' || Array.isArray(texts)) return []
  return Object.entries(texts).slice(0, 32).map(([language, entry]) => ({
    language,
    fields: Object.entries(LISTING_LIMITS).map(([field, limit]) => {
      const text = entry !== null && typeof entry === 'object' ? entry[field] : undefined
      return { field, size: typeof text === 'string' && listingText(text) !== '' ? measureListing(field, text) : null, max: limit.max, mode: limit.mode }
    }),
  }))
}

/**
 * Creates listing.json when the project has none (unless create is false) and reports it.
 * Returns { file, exists, created, findings, texts, rating, legacyDraft }, and draft, what the file
 * would start with, when there is none.
 */
export async function listingReport(projectDir, { create = true } = {}) {
  const config = await readProjectConfig(projectDir)
  const path = join(config.projectDir, LISTING_NAME)
  let created = false
  if (create && !(await exists(path))) {
    try {
      await writeFile(path, `${JSON.stringify(listingTemplate(config), null, 2)}\n`, { flag: 'wx' })
      created = true
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  const source = await readListingSource(config.projectDir)
  if (source.present && source.bytes === null) throw new Error(`${LISTING_NAME} is not a regular file of at most ${LISTING_MAX_BYTES} bytes in the project folder`)
  const findings = listingFindings(source.present ? source.bytes : undefined, { languages: config.languages, project: true })
  let rating = null
  if (source.present) {
    try { const r = parseStrictJson(source.bytes, 8)?.rating; if (typeof r === 'string') rating = r.slice(0, 8) } catch { /* reported in findings */ }
  }
  return {
    file: LISTING_NAME,
    exists: source.present,
    ...(source.present ? {} : { draft: listingTemplate(config) }),
    created,
    findings,
    texts: source.present ? textSizes(source.bytes) : [],
    rating,
    legacyDraft: await exists(join(config.projectDir, LISTING_FILE)),
  }
}

/** The plain-text lines of a listingReport result. */
export function listingLines(r) {
  const lines = [r.created
    ? `created ${r.file} with the game's title in the first language it declares and an empty place for each other language of the catalogue; it is never overwritten`
    : r.exists ? `${r.file} already exists; it was not changed` : `${r.file} does not exist yet; "mpstudio listing" makes it once, in your own terminal or as a normal project edit`]
  for (const t of r.texts) {
    if (t.fields.every(f => f.size === null)) lines.push(`  ${String(t.language).slice(0, 40)}: not written yet (left out of the package)`)
    else lines.push(`  ${String(t.language).slice(0, 40)}: ${t.fields.map(f => `${f.field} ${f.size === null ? '-' : `${f.size}/${f.max}`}`).join(', ')}`)
  }
  if (r.exists) lines.push(`  rating: ${r.rating ?? 'not set'}`)
  for (const f of r.findings) lines.push(`${f.severity}: ${f.code} ${f.message}`)
  if (r.legacyDraft) lines.push(`${LISTING_FILE} is the older draft format: it stays in your project and is never packed. Copy its texts into ${LISTING_NAME}.`)
  lines.push(`${LISTING_NAME} goes into the package when you export, signed with the game, so a publishing service can fill in its form from it. Write each language for the people who read it, and leave a place empty rather than copy another language into it: zh-Hans (Simplified Chinese) is not a copy of zh-Hant. The rating is your choice.`)
  return lines
}
