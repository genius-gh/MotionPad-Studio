// The preview video (preview-video.mp4) beside an exported package. It is judged while the export checks
// the game and copied when the package is written, under the package's name. It never stops an export,
// and nothing of it goes into the package: a catalogue takes it as a file of its own. A game that can
// show itself, in a project without a video, is recorded for it; that one never becomes the project's
// preview-video.mp4, which is the person's own and always comes first.
import { createHash } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readRegularFile } from './confine.js'
import { makeFinding } from './findings.js'
import { LISTING_NAME, PAD_SETUP_NAME, VIDEO_FILE } from './package.js'
import { candidateDevManifest, prepareStateDir } from './project-check.js'
import { ATTRACT_FILE, mapSource, RUNTIME_FILE } from './server.js'
import { checkVideo } from './video-check.js'
import { VIDEO_RULES } from './video-mp4.js'
import { recordGame } from './video-project.js'
import { gone, renameNew, writeAside, writeWhole } from './whole-file.js'

const statOrNull = (path) => lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })

/**
 * Judges the project's video. Returns { state: 'none' }, { state: 'good', bytes, findings } or
 * { state: 'refused', findings }; findings of a good one are the things to look at.
 */
export async function judgePreviewVideo(projectDir) {
  const path = join(projectDir, VIDEO_FILE)
  const info = await statOrNull(path)
  if (!info) return { state: 'none' }
  const refused = (code, message) => ({ state: 'refused', findings: [makeFinding(code, message)] })
  if (!info.isFile()) return refused(info.isSymbolicLink() ? 'E_SYMLINK' : 'E_VIDEO_FILE', `${VIDEO_FILE} is ${info.isSymbolicLink() ? 'a symbolic link' : 'no file'}`)
  if (info.size > VIDEO_RULES.bytes) return refused('E_VIDEO_TOO_BIG', `the video is ${(info.size / 1024 / 1024).toFixed(2)} MB, over the 4 MB a preview may be`)
  const read = await readRegularFile(path, { maxBytes: VIDEO_RULES.bytes })
  if (!read) return refused('E_VIDEO_FILE', `${VIDEO_FILE} could not be read`)
  const { findings } = await checkVideo(read.bytes, { stills: 0 })
  return findings.some(f => f.severity === 'error') ? { state: 'refused', findings } : { state: 'good', bytes: read.bytes, findings }
}

// Beside what a check leaves: git and `clean` treat both alike, and no package takes a folder with a dot.
const AUTO_FOLDER = 'auto-video'
const AUTO_VIDEO = 'recorded-by-export.mp4'
const AUTO_RECORD = 'recorded-by-export.json'
/** Where in a project the video is that an export recorded, for a text. */
export const AUTO_PATH = `.mpstudio/${AUTO_FOLDER}/${AUTO_VIDEO}`
// Another number has every game recorded again: for a change of how a game that shows itself is recorded.
const RECIPE = 1
const RECORD_BYTES = 64 * 1024

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/**
 * What decides how a candidate looks when it shows itself, as one digest: the game's files, its mat, and what plays it.
 * Its version, title, tags and listing are not in it, for with another one of these it plays the same.
 */
export async function playDigest({ manifest, data }) {
  const files = manifest.files.map(f => f.path).filter(path => ![LISTING_NAME, PAD_SETUP_NAME].includes(path)).sort()
  const played = await Promise.all([RUNTIME_FILE, ATTRACT_FILE].map(file => readFile(file).then(sha256)))
  return sha256(JSON.stringify([RECIPE, played, manifest.entry, manifest.pad ?? null, manifest.assets, files.map(path => [path, sha256(data.get(path))])]))
}

/** The video that an earlier export recorded of the same play, { bytes, findings }, or null: none, another play, or not the whole of it. */
async function readAuto(projectDir, play) {
  const [record, video] = await Promise.all([[AUTO_RECORD, RECORD_BYTES], [AUTO_VIDEO, VIDEO_RULES.bytes]].map(([name, maxBytes]) => readRegularFile(join(projectDir, '.mpstudio', AUTO_FOLDER, name), { maxBytes }).catch(() => null)))
  if (!record || !video) return null
  try {
    const kept = JSON.parse(record.bytes.toString('utf8'))
    return kept.play === play && kept.sha256 === sha256(video.bytes) ? { bytes: video.bytes, findings: kept.warnings.map(([code, message]) => makeFinding(code, message)) } : null
  } catch { return null }
}

async function keepAuto(projectDir, play, bytes, findings) {
  const dir = await prepareStateDir(projectDir, AUTO_FOLDER)
  // A project of an older kit, or of none, may not leave .mpstudio out of git.
  await writeWhole(join(dir, '.gitignore'), '*\n')
  const record = `${JSON.stringify({ what: `${AUTO_VIDEO} was recorded by mpstudio export, which records it again when the game has changed. Both files may be deleted.`, play, sha256: sha256(bytes), warnings: findings.map(f => [f.code, f.message]) }, null, 2)}\n`
  await writeWhole(join(dir, AUTO_VIDEO), bytes)
  await writeWhole(join(dir, AUTO_RECORD), record)
}

/**
 * The preview video of a candidate that can show itself, for a project without one of its own: the one an
 * earlier export recorded while the game plays the same, or a new recording. Runs the game, so no key is open yet.
 * Returns { state: 'good', auto: true, bytes, findings, again (whether it was there already) } or { state: 'none', missed: findings }.
 */
export async function recordAuto(projectDir, candidate, { log = () => {}, record = recordGame } = {}) {
  const { manifest, data } = candidate
  const play = await playDigest(candidate)
  const there = await readAuto(projectDir, play)
  if (there) return { state: 'good', auto: true, again: true, ...there }
  log(`recording ${VIDEO_RULES.seconds.usual} s of the game showing itself, for a preview video`)
  const { mp4, findings } = await record({ source: mapSource(data), manifest: () => candidateDevManifest(manifest), entry: manifest.entry, pad: manifest.pad, attract: true })
  if (!mp4) return { state: 'none', missed: findings.filter(f => f.severity === 'error') }
  await keepAuto(projectDir, play, mp4, findings).catch(error => log(`the recorded video could not be kept, so the next export records the game again: ${error.message}`))
  return { state: 'good', auto: true, again: false, bytes: mp4, findings }
}

/**
 * Puts a judged video beside the package at `packagePath`: x.mpsg gets x.mp4, or x-2.mp4 and so on when
 * another file has that name, for no file is ever replaced; one that is this video already is it.
 * Returns the path. When it cannot be written, nothing of it is left there. write: see writeAside.
 */
export async function placeVideo(bytes, packagePath, { write } = {}) {
  const base = packagePath.replace(/\.mpsg$/i, '')
  let aside = null
  try {
    for (let n = 1; n < 1000; n++) {
      const path = `${base}${n === 1 ? '' : `-${n}`}.mp4`
      const there = await statOrNull(path)
      if (there?.isFile() && there.size === bytes.length && (await readFile(path)).equals(bytes)) return path
      if (there) continue
      aside ??= await writeAside(path, bytes, { write })
      try {
        await renameNew(aside, path)
        return path
      } catch (error) { if (error.code !== 'EEXIST') throw error }
    }
    throw new Error(`every name from ${basename(base)}.mp4 to ${basename(base)}-999.mp4 is taken`)
  } finally { if (aside) await gone(aside) }
}

const OWN = `Yours comes first: put it next to game.json as ${VIDEO_FILE} (\`mpstudio video .\` records one, \`mpstudio preview . --open\` keeps your own play). \`--no-auto-video\` records none.`

/** What an export says of a video that is not there as it should be, one line for each finding, and of one that it recorded itself. */
export function videoNotices({ state, findings = [], auto, again, missed }) {
  if (missed) return [`warning: no preview video could be recorded of the game showing itself; the game is exported without one. ${missed.map(f => `${f.code}: ${f.message}. ${f.next}`).join(' ')}`]
  if (auto) {
    return [
      `preview video: Studio recorded it of the game showing itself, since the project has none${again ? '; it is the same one as last time, for the game has not changed' : ''}. Look at it before you upload it. ${OWN}`,
      ...findings.map(f => `warning: ${f.message}. ${f.next}`),
      ...(findings.length ? [`preview video: to have the game recorded again as it is, delete .mpstudio/${AUTO_FOLDER} and export once more.`] : []),
    ]
  }
  if (state === 'good') return findings.map(f => `warning: ${f.message}. ${f.next}`)
  if (state !== 'refused') return []
  return findings.filter(f => f.severity === 'error').map(f => `warning: ${VIDEO_FILE} was not put beside the package; the game is exported without it. ${f.code}: ${f.message}. ${f.next}`)
}
