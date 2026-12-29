// `mpstudio video` for a project folder or an MP4: reads what is asked, records or judges, writes the video next
// to game.json and one picture of it to look at, and tells it. The command line and the MCP server share it.
import { existsSync } from 'node:fs'
import { lstat, mkdir, readdir, readFile, realpath, rename, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { checkerInfo } from './check.js'
import { findingLines, machineResult, makeFinding, relativeInProject, sanitizeText, StudioError } from './findings.js'
import { OVERVIEW_PICTURES, writeOverview } from './overview.js'
import { devManifest, VIDEO_FILE, VIDEO_FOLDER } from './package.js'
import { bootConfig, normalizePad } from './pad.js'
import { playPlan } from './play-project.js'
import { PLAYERS } from './players.js'
import { openProject, prepareStateDir } from './project-check.js'
import { projectSource, startGameServer } from './server.js'
import { seatShots, shotsView } from './shots.js'
import { LANGUAGE_TAG } from './spec.js'
import { checkVideo } from './video-check.js'
import { cutVideo } from './video-cut.js'
import { VIDEO_RULES } from './video-mp4.js'
import { ANYWHERE, BEGIN_SHOT, BETTER_PLAY, recordVideo } from './video-record.js'
import { TAP_ROUTE, TAP_WORKLET } from './video-tap.js'
import { gone, renameNew, writeAside, writeTrouble } from './whole-file.js'

export { VIDEO_FILE, VIDEO_FOLDER }
export const VIDEO_SECONDS = VIDEO_RULES.seconds
/** What one recording may keep as clips: each one's seconds, how many, and the seconds of all of them, which stand in memory until the game is over. */
export const CLIP_RULES = Object.freeze({ seconds: Object.freeze({ min: 1, max: VIDEO_SECONDS.max, usual: 5 }), most: 8, all: 40 })
/** The simulated players that make something to look at. */
export const VIDEO_PLAYERS = Object.freeze(Object.keys(PLAYERS).filter(name => name !== 'idle'))
const USUAL_PLAYER = 'sharp'
const AFTER = Object.freeze({ min: 0, max: 60 })
const CLIP_NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/
// No video that could pass is near this; a longer file is not read.
const READ_BYTES = 64 * 1024 * 1024
// What the videos that were there before are called, each with its number. No clip gets such a name: CLIP_NAME has no "_".
const EARLIER = 'earlier_video_'
// A file that Studio put into the folder. With one there and no .gitignore, the person took that away.
const NUMBERED = /(?:^earlier_video_|-)\d+\.mp4$/i

/** What to look for in the pictures, said with every recording. */
export const LOOK_AT = 'Look at the pictures before you use the video: is it play, and does it show the best of the game? A phone cuts off about 9% at the top and at the bottom, and the texts of the app stand over the lower left and the right side: what matters should happen in the middle.'

/** The same for clips. */
export const CUT_NEXT = 'Look at the pictures for the moments worth showing, then write the script that cuts them: `mpstudio skill export-game preview-cut.md` has one to begin with.'

const wrong = (message) => new StudioError(message, 'E_ARGS', 'For example `mpstudio video . --from play --after 3`: the simulated player `sharp` plays, and the recording begins 3 seconds after window.__probe() says that its state is "play".')
const wrongClip = (message) => new StudioError(message, 'E_ARGS', 'For example `mpstudio video . --clip run --from play --at 3,20,38 --seconds 4`: one game is played, and what is seen 3, 20 and 38 seconds after its state is "play" is kept as preview-video/run-1.mp4, run-2.mp4 and run-3.mp4.')

/**
 * What is asked for, checked: what recordVideo takes. shots: steps from parseShots. clip: the name of the clips to keep in place of a video, and `at` the seconds at which each begins.
 * attract: the game says that it can show itself; it does, with the fewest players it takes, unless somebody
 * else is asked for: a player, a player's seed, the steps of a file, or clips.
 */
export function videoPlan(pad, { attract = false, who, shots, from, after, at, clip, seconds = clip === undefined ? VIDEO_SECONDS.usual : CLIP_RULES.seconds.usual, sound = true, layoutId, players, seed, language } = {}) {
  if (at !== undefined) {
    if (clip === undefined || after !== undefined) throw wrongClip(clip === undefined ? 'at is for clips: name them with clip, or say with after when the video begins' : 'at and after both say when to begin: give one of them')
    if (!(Array.isArray(at) && at.length && at.every(s => Number.isInteger(s) && s >= AFTER.min && s <= AFTER.max))) throw wrongClip(`at is a list of whole numbers from ${AFTER.min} to ${AFTER.max}`)
  }
  after ??= 0
  if (language !== undefined && !(typeof language === 'string' && LANGUAGE_TAG.test(language))) throw wrong('language is a language tag such as "en" or "zh-Hant"')
  if (clip !== undefined) {
    if (!CLIP_NAME.test(clip)) throw wrongClip('clip is a name of letters, digits and "-", such as "run"')
    const { seconds: long, most, all } = CLIP_RULES
    if (!(Number.isInteger(seconds) && seconds >= long.min && seconds <= long.max)) throw wrongClip(`seconds of a clip is a whole number from ${long.min} to ${long.max}`)
    const count = shots?.filter(step => step.shot === BEGIN_SHOT).length || (at?.length ?? 1)
    if (count > most || count * seconds > all) throw wrongClip(`one recording keeps at most ${most} clips and ${all} seconds in all, not ${count} of ${seconds} s: record twice`)
  }
  if (who !== undefined && !VIDEO_PLAYERS.includes(who)) throw wrong(`who is one of ${VIDEO_PLAYERS.join(', ')}`)
  if (clip === undefined && !(Number.isInteger(seconds) && seconds >= VIDEO_SECONDS.min && seconds <= VIDEO_SECONDS.max)) throw wrong(`seconds is a whole number from ${VIDEO_SECONDS.min} to ${VIDEO_SECONDS.max}`)
  if (!(Number.isInteger(after) && after >= AFTER.min && after <= AFTER.max)) throw wrong(`after is a whole number from ${AFTER.min} to ${AFTER.max}`)
  if (from !== undefined && (typeof from !== 'string' || from === '')) throw wrong('from is a state of the game as window.__probe() reports it, such as "play"')
  const begins = shots?.some(step => step.shot === BEGIN_SHOT) ?? false
  shots?.forEach((step, i) => { if ('reload' in step || ('open' in step && i > 0)) throw wrong(`shots step ${i + 1}: a video shows one page from beginning to end, so its file cannot load or open it again on the way`) })
  if (begins && (from !== undefined || after || at)) throw wrong(`the shots file says where to begin with { "shot": "${BEGIN_SHOT}" }: leave out from and ${at ? 'at' : 'after'}`)
  if (shots && !begins && who === undefined) throw wrong(`nobody would play while the video is recorded: put { "shot": "${BEGIN_SHOT}" } before the steps to be seen, or name a simulated player who goes on after them (who)`)
  const view = shotsView(shots)
  const itself = attract && [who, shots, clip, seed].every(asked => asked === undefined)
  const player = who ?? (shots || itself ? null : USUAL_PLAYER)
  const plan = playPlan(pad, { who: [player ?? 'idle'], layoutId, players: players ?? (itself ? bootConfig(pad, { layoutId, players: normalizePad(pad).players.min }).seats.length : view.players), seed })
  return {
    ...(itself ? { attract: true } : { seed: plan.seed }),
    who: player, layoutId: plan.layoutId, seats: plan.seats, players: plan.players, seconds, from, after: at ? [...new Set(at)].sort((a, b) => a - b) : after, sound,
    ...(clip === undefined ? {} : { clip }),
    ...(shots ? { steps: seatShots(shots, pad, plan.layoutId) } : {}),
    ...((language ?? view.language) === undefined ? {} : { language: language ?? view.language }),
  }
}

const statOrNull = (path) => lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })

/** An error with `why`, by which the preview's page chooses its words: 'taken' (with `named`), 'full', 'denied' or 'other'. */
const taken = (name, info, wanted) => Object.assign(new StudioError(`${name} is ${info.isSymbolicLink() ? 'a symbolic link' : `no ${wanted}`}; nothing is written through it`, 'E_SYMLINK', 'Move it away, then do it again.'), { why: 'taken', named: name })
const notWritten = (what, error, rest) => {
  if (error.studioCode) return error
  const { why, text } = writeTrouble(error)
  const next = { full: 'Make room on the disk, then do it again.', denied: 'Let Studio write in the project folder and close the program that shows the video, then do it again.' }[why]
  return Object.assign(new StudioError(`${what} could not be written: ${text}${rest ? `. ${rest}` : ''}`, 'E_VIDEO_WRITE', next), { why })
}

/**
 * Where the next files called `name` and a number go in the project's folder for clips and earlier videos, which is
 * made when it is missing: a function that gives the path of the i-th of them. None that is there has such a number.
 */
async function nextIn(projectDir, name) {
  const dir = join(projectDir, VIDEO_FOLDER)
  const info = await statOrNull(dir)
  if (info && !info.isDirectory()) throw taken(VIDEO_FOLDER, info, 'folder')
  if (!info) await mkdir(dir)
  const there = await readdir(dir)
  const ignore = join(dir, '.gitignore')
  if (!there.some(file => file === '.gitignore' || NUMBERED.test(file))) await rename(await writeAside(ignore, '# The videos are large. Without the next line git keeps them too.\n*.mp4\n'), ignore)
  const last = Math.max(0, ...there.map(file => Number(new RegExp(`^${name}(\\d+)\\.mp4$`, 'i').exec(file)?.[1] ?? 0)))
  return (i) => join(dir, `${name}${last + 1 + i}.mp4`)
}

/**
 * Writes a video that can be used next to game.json. The one that was there goes into the folder for clips, which
 * `clean` leaves alone, under the next free number. All of them are kept, whoever made them: Studio cannot tell a
 * person's own film or a rare moment of play from one it could make again, and one takes 4 MB at the most.
 * The new one is written first, so when it cannot be, nothing has changed. Returns { file, before }. write: see writeAside.
 */
export async function keepVideo(projectDir, mp4, { write } = {}) {
  const file = join(projectDir, VIDEO_FILE)
  const there = await statOrNull(file)
  if (there && !there.isFile()) throw taken(VIDEO_FILE, there, 'file')
  let aside = null
  let before = null
  try {
    aside = await writeAside(file, mp4, { write })
    if (there) {
      const free = (await nextIn(projectDir, EARLIER))(0)
      await renameNew(file, free)
      before = free
    }
    await rename(aside, file)
    return { file, before }
  } catch (error) {
    if (aside) await gone(aside)
    const back = !before || (await rename(before, file).then(() => true, () => false))
    throw notWritten('the video', error, there && (back ? 'The one that was there is unchanged' : `The one that was there is now ${VIDEO_FOLDER}/${basename(before)}`))
  }
}

/**
 * Writes each clip into the project's folder for what a video is cut from, under the next free number,
 * so that none that is there is ever replaced. Returns their paths. When one cannot be written, the ones before it stay.
 */
export async function keepClips(projectDir, name, clips, { write } = {}) {
  const nth = await nextIn(projectDir, `${name}-`).catch((error) => { throw notWritten('the clips', error) })
  const files = clips.map((_, i) => nth(i))
  for (const [i, file] of files.entries()) {
    let aside = null
    try {
      aside = await writeAside(file, clips[i].mp4, { write })
      await renameNew(aside, file)
    } catch (error) {
      if (aside) await gone(aside)
      throw notWritten(`the clip ${basename(file)}`, error, i ? `${files.slice(0, i).map(f => basename(f)).join(', ')} of the same game ${i === 1 ? 'is' : 'are'} there` : '')
    }
  }
  return files
}

const film = (pictures, outDir) => writeOverview(pictures, join(outDir, 'video.jpg')).catch((error) => { throw notWritten('the picture to look at', error) })
const timed = (stills) => stills.map(({ at, data }) => ({ label: `${at.toFixed(1)} s`, data }))

/**
 * Plays a game, records it and judges the video: all of recordProject that needs no project folder. The game is
 * { source(path), manifest(), entry } as startGameServer takes them, with pad and attract as its manifest has them;
 * of a package read by zip-read.js these are mapSource(r.files), () => r.manifestBytes, r.manifest.entry, r.manifest.pad and r.attract.
 * asked: as for videoPlan. When nobody names a player and the game does not report what the usual one
 * steps by, as a new one does not, the one who needs nothing plays. onStart(plan) when the game is served and a player begins.
 * Returns recordVideo's answer with { plan, judged (checkVideo's answer or null), findings (of both), mp4: the video if it can be used, or null }.
 */
export async function recordGame({ source, manifest, entry, pad, attract = false }, { onStart = () => {}, encoding, leadMs, ...asked } = {}) {
  let plan = videoPlan(pad, { attract, ...asked })
  const served = await startGameServer({ source: withTap(source), manifest, entry })
  const record = () => {
    onStart(plan)
    return recordVideo(served, { ...plan, clips: plan.clip !== undefined, encoding, leadMs }, (browser, { mp4, played }) => checkVideo(mp4, { browser, played }))
  }
  let done
  try {
    done = await record()
    if (done.lacks && asked.who === undefined) {
      const note = `the first screen of the game does not report \`${done.lacks}\` (every screen has to, an empty list where nothing would help), by which ${plan.who} would play, so ${ANYWHERE} played, who steps on any tile. ${BETTER_PLAY}`
      plan = videoPlan(pad, { ...asked, who: ANYWHERE })
      done = await record()
      done.notes.unshift(note)
    }
  } finally {
    await served.close()
  }
  const { made, used: judged } = done
  const findings = [...done.findings, ...judged?.findings ?? []]
  return { ...done, plan, judged, findings, mp4: made && !findings.some(f => f.severity === 'error') ? made.mp4 : null }
}

/**
 * Records the project as it was last built (recordGame).
 * Returns { findings, checker, projectDir, outDir, notes, plan, states, file, before, facts, film }; without a
 * video that can be used, file is null and what was there before is left as it was. With `clip` there is no
 * video, and clips: [{ file, seconds, bytes, sound, gameFramesPerSecond }].
 */
export async function recordProject(dir, asked = {}) {
  const projectDir = resolve(dir)
  const config = await openProject(projectDir)
  const attract = config.attract === true
  // Refuses what cannot be recorded before the folder is made.
  videoPlan(config.pad, { attract, ...asked })
  const outDir = await prepareStateDir(projectDir)
  const done = await recordGame({ source: projectSource(config), manifest: () => devManifest(config), entry: config.entry, pad: config.pad, attract }, asked)
  const { plan, made, judged, findings, mp4 } = done
  if (plan.clip !== undefined) {
    const files = done.clips.length ? await keepClips(projectDir, plan.clip, done.clips) : []
    const clips = done.clips.map(({ mp4, sound, framesPerSecond }, i) => ({ file: files[i], seconds: plan.seconds, bytes: mp4.length, sound, gameFramesPerSecond: framesPerSecond }))
    const each = Math.floor(OVERVIEW_PICTURES / Math.max(1, clips.length))
    const pictures = done.clips.flatMap((clip, i) => clip.stills(each).map(({ at, data }) => ({ label: `${basename(files[i], '.mp4')}, ${at.toFixed(1)} s`, data })))
    return { findings: done.findings, checker: checkerInfo(), projectDir, outDir, plan, states: done.states, file: null, before: null, facts: null, clips, notes: done.notes, film: pictures.length ? await film(pictures, outDir) : null }
  }
  // The picture comes first: when the disk has no room for it, the project still has the video it had.
  const pictures = judged?.stills.length ? await film(timed(judged.stills), outDir) : null
  const kept = mp4 ? await keepVideo(projectDir, mp4) : { file: null, before: null }
  return {
    findings, checker: checkerInfo(), projectDir, outDir, plan, states: done.states, began: done.began, ...kept,
    notes: [...done.notes, ...judged?.notes ?? []],
    facts: judged?.facts ? { ...judged.facts, ...(made.framesPerSecond === null ? {} : { gameFramesPerSecond: made.framesPerSecond }) } : null,
    film: pictures,
  }
}

/**
 * Makes the video that the script at `script` (a path, from here or from the project) describes, out of
 * clips (video-cut.js), and judges it. The same answer as recordProject, with `cut`: the script's path in the project.
 */
export async function cutProject(dir, script, { encoding } = {}) {
  const projectDir = resolve(dir)
  await openProject(projectDir)
  const at = [resolve(script), resolve(projectDir, script)].find(existsSync)
  if (at === undefined || !(await stat(at)).isFile()) throw new StudioError(`there is no script ${basename(script)}`, 'E_ARGS', '`mpstudio skill export-game preview-cut.md` has one to begin with: save it there and change it.')
  const cut = relative(await realpath(projectDir), await realpath(at))
  if (cut.startsWith('..') || isAbsolute(cut)) throw new StudioError('the script of the cut has to be in the project folder', 'E_ARGS', `Put it into ${VIDEO_FOLDER}/ next to game.json, beside the clips.`)
  const outDir = await prepareStateDir(projectDir)
  const { findings: failed, made, used: judged } = await cutVideo(projectDir, cut, { encoding }, (browser, { mp4 }) => checkVideo(mp4, { browser }))
  const findings = [...failed, ...judged?.findings ?? []]
  const good = made && !findings.some(f => f.severity === 'error')
  const pictures = judged?.stills.length ? await film(timed(judged.stills), outDir) : null
  const kept = good ? await keepVideo(projectDir, made.mp4) : { file: null, before: null }
  const quiet = made?.quiet.length ? [`there is no sound in ${made.quiet.join(', ')}, so nothing is heard where the script plays it`] : []
  return { findings, checker: checkerInfo(), projectDir, outDir, notes: [...quiet, ...judged?.notes ?? []], plan: null, cut: cut.replaceAll('\\', '/'), states: [], ...kept, facts: judged?.facts ?? null, film: pictures }
}

/**
 * A video that a person made of their own play in the preview (src/web/record-page.js). played: { steps, changed }.
 * It is judged first: one that cannot be used is not kept, and what was there before stays.
 * Returns what the page is told: { kept, file, before, facts, findings: [{ code, severity, message }] }.
 */
export async function videoFromPreview(projectDir, mp4, played) {
  const { findings, facts } = await checkVideo(mp4, { played, stills: 0 })
  const good = !findings.some(f => f.severity === 'error')
  const kept = good ? await keepVideo(projectDir, mp4) : { file: null, before: null }
  return { kept: good, file: kept.file && relativeInProject(kept.file, projectDir), before: kept.before && relativeInProject(kept.before, projectDir), facts, findings: findings.map(({ code, severity, message }) => ({ code, severity, message })) }
}

/** Judges the MP4 `file`. outDir: where the picture of it goes. The same answer as recordProject, with nothing recorded. */
export async function judgeVideo(file, { projectDir = null, outDir }) {
  const path = resolve(file)
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) throw new StudioError(`${basename(path)} is no file`, 'E_PROJECT_MISSING', 'Give a game project folder to record it, or an .mp4 file to judge it.')
  const judged = info.size > READ_BYTES
    ? { findings: [makeFinding('E_VIDEO_TOO_BIG', `the video is ${Math.round(info.size / 1024 / 1024)} MB, over the 4 MB a preview may be; nothing else of it was looked at`)], facts: null, notes: [], stills: [] }
    : await checkVideo(await readFile(path))
  return { findings: judged.findings, checker: checkerInfo(), projectDir, outDir, notes: judged.notes, plan: null, states: [], file: path, before: null, facts: judged.facts, film: judged.stills.length ? await film(timed(judged.stills), outDir) : null }
}

/** The machine result: `ok` says that the video can be used, `video` what it is, or `clips` what was kept for a cut. */
export function videoResult({ findings, checker, projectDir, outDir, notes, plan, states, began, file, before, facts, film, clips, cut }) {
  const inProject = (path) => (projectDir ? relativeInProject(path, projectDir) : null)
  const recorded = plan ? { recorded: { who: plan.who, ...(plan.attract ? { attract: true, began: began ?? null } : { seed: plan.seed }), layout: plan.layoutId, players: plan.players, from: plan.from ?? null, after: plan.after, states: states.slice(0, 40) } } : {}
  const pictures = film && inProject(film.file)
  return machineResult('video', {
    findings, checker, projectDir, outDir, notes,
    extra: clips ? { clips: clips.map(clip => ({ ...clip, file: inProject(clip.file) })), video: { file: null, pictures, ...recorded } } : { video: { file: file && inProject(file), before: before && inProject(before), pictures, ...facts, ...(cut ? { cut } : {}), ...recorded } },
  })
}

const factsText = (f) => `${f.seconds} s, ${f.width}x${f.height}, ${f.framesPerSecond} pictures a second${f.gameFramesPerSecond === undefined ? '' : ` (the game drew ${f.gameFramesPerSecond})`}, ${(f.bytes / 1024 / 1024).toFixed(2)} MB (4 at the most), ${f.picture}, ${f.sound === null ? 'without sound' : `sound in ${f.sound}`}`

/** The same for reading. path: how a path is told. */
export function videoLines(r, path = (file) => file) {
  const roots = [r.projectDir, r.outDir].filter(Boolean)
  const failed = r.findings.some(f => f.severity === 'error')
  return [
    ...(r.plan?.attract ? [`the game showed itself ("attract" in game.json)${r.began === undefined ? '' : `, and the video begins at ${(r.began / 1000).toFixed(1)} s`}`] : r.plan ? [`played by ${[r.plan.steps && 'the steps of the shots file', r.plan.who && `the simulated player ${r.plan.who} (seed ${r.plan.seed})`].filter(Boolean).join(', then ')}`] : []),
    ...(r.states.length ? [`states of the game: ${r.states.slice(0, 20).map(s => sanitizeText(`${JSON.stringify(s.state)} at ${(s.at / 1000).toFixed(1)} s`, roots)).join(', ')}`] : []),
    ...(r.facts ? [`video: ${factsText(r.facts)}`] : []),
    ...(r.clips ?? []).map(c => `clip: ${path(c.file)}   ${c.seconds} s, ${(c.bytes / 1024 / 1024).toFixed(1)} MB, ${c.sound ? 'with the sound of the game' : 'without sound'}${c.gameFramesPerSecond === null ? '' : `, the game drew ${c.gameFramesPerSecond} pictures a second`}`),
    ...r.notes.map(n => `note: ${sanitizeText(n, roots)}`),
    ...r.findings.flatMap(findingLines),
    ...((r.plan && !r.clips) || r.cut ? [r.file ? `written: ${path(r.file)}, next to game.json. It never goes into the package: it is uploaded beside it` : 'nothing was written'] : []),
    ...(r.before ? [`the one before is now ${path(r.before)}. Studio deletes none of them: throw away what nobody needs`] : []),
    ...(r.film ? [`pictures: ${path(r.film.file)}. ${r.clips ? CUT_NEXT : LOOK_AT}`] : []),
    failed ? 'FAIL' : 'PASS',
  ]
}

/** What the game's server answers beside the game's own files while a video is recorded. */
function withTap(source) {
  return async (path) => (path === TAP_ROUTE ? Buffer.from(TAP_WORKLET) : source(path))
}
