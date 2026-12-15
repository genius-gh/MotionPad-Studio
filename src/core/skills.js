// The skills that ship with the tools, read by name. A project names a skill (`mpstudio skill
// <name>`), never a path: the installed folder moves with every upgrade and every npx cache.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { StudioError } from './findings.js'

const SKILLS = fileURLToPath(new URL('../../skills/', import.meta.url))

function files(dir, sub = '') {
  const out = []
  for (const e of readdirSync(`${dir}${sub}`, { withFileTypes: true })) {
    const rel = `${sub}${e.name}`
    if (e.isDirectory()) out.push(...files(dir, `${rel}/`))
    else if (e.isFile() && e.name.endsWith('.md')) out.push(rel)
  }
  return out.sort()
}

function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  const field = (name) => {
    const line = m?.[1].split(/\r?\n/).find(l => l.startsWith(`${name}:`))
    return line ? line.slice(name.length + 1).trim().replace(/^"(.*)"$/, '$1') : ''
  }
  return { name: field('name'), description: field('description') }
}

/** The first sentence of a description, for a one-line list. */
const firstSentence = (text) => (/^(.*?\.)(\s|$)/.exec(text)?.[1] ?? text)

/** [{ name, purpose }] for every skill folder with a SKILL.md, sorted by name. */
export function listSkills() {
  const out = []
  for (const e of readdirSync(SKILLS, { withFileTypes: true })) {
    if (!e.isDirectory()) continue
    let text
    try { text = readFileSync(`${SKILLS}${e.name}/SKILL.md`, 'utf8') } catch { continue }
    out.push({ name: e.name, purpose: firstSentence(frontMatter(text).description) })
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1))
}

/** The reference files of a skill, as paths relative to its references/ folder. */
export function skillReferences(name) {
  try { return files(`${SKILLS}${name}/references/`) } catch { return [] }
}

/**
 * The text of a skill's SKILL.md, or of one of its references. Both are looked up in the listing of
 * the installed skills, so a name or reference that is not there (`..` included) is refused.
 */
export function readSkill(name, ref) {
  const known = listSkills().map(s => s.name)
  if (!known.includes(name)) throw new StudioError(`no skill named "${name}"`, 'E_ARGS', `Run \`mpstudio skill\` for the list; the names are: ${known.join(', ')}.`)
  if (ref === undefined) return { name, file: 'SKILL.md', text: readFileSync(`${SKILLS}${name}/SKILL.md`, 'utf8') }
  const refs = skillReferences(name)
  const want = String(ref).replace(/^references\//, '')
  const found = refs.find(r => r === want || r === `${want}.md`) ?? refs.find(r => r.split('/').at(-1) === want || r.split('/').at(-1) === `${want}.md`)
  if (!found) throw new StudioError(`skill "${name}" has no reference "${ref}"`, 'E_ARGS', refs.length ? `Its references include: ${refs.slice(0, 30).join(', ')}${refs.length > 30 ? `, and ${refs.length - 30} more` : ''}.` : 'This skill has no reference files.')
  return { name, file: `references/${found}`, text: readFileSync(`${SKILLS}${name}/references/${found}`, 'utf8') }
}
