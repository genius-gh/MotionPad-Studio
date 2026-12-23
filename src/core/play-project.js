// `playtest --play` for a project folder: reads what is asked, plays the built game, writes the
// pictures and tells it. The command line and the MCP server share it.
import { lstat, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { checkerInfo } from './check.js'
import { machineResult, relativeInProject, sanitizeText, StudioError } from './findings.js'
import { writeOverview } from './overview.js'
import { devManifest, listFiles, PROJECT_FILE, usesPadSetup } from './package.js'
import { bootConfig, normalizePad, padProblem } from './pad.js'
import { newSeed, pickPictures, playRuns, promptsFirst, SECONDS } from './play.js'
import { labelOf, NOT_PEOPLE, reportOf } from './play-report.js'
import { PLAYERS } from './players.js'
import { openProject, stateDir } from './project-check.js'
import { mapSource, projectSource, startGameServer } from './server.js'

const wrong = (message) => new StudioError(message, 'E_ARGS', `Players: ${Object.keys(PLAYERS).join(', ')}. For example \`mpstudio playtest . --play --who typical,masher --seconds 60\`.`)
const whole = (value, name, min, max) => { if (!(Number.isInteger(value) && value >= min && value <= max)) throw wrong(`${name} is a whole number from ${min} to ${max}`) }

/** What is asked for, checked against the game's layouts: { who, layoutId, seats, players, seconds, seed }. */
export function playPlan(pad, { who = Object.keys(PLAYERS), layoutId, players, seconds = SECONDS.usual, seed = newSeed() } = {}) {
  const problem = padProblem(pad)
  if (problem) throw new StudioError(`game.json: ${problem}`, 'E_PAD')
  const odd = who.find(name => !Object.hasOwn(PLAYERS, name))
  if (odd !== undefined) throw wrong(`there is no simulated player ${JSON.stringify(odd).slice(0, 40)}`)
  if (!who.length) throw wrong('name at least one simulated player')
  whole(seconds, 'seconds', SECONDS.min, SECONDS.max)
  whole(seed, 'seed', 0, 4294967295)
  const normal = normalizePad(pad)
  if (layoutId !== undefined && !normal.layouts.some(l => l.id === layoutId)) throw wrong(`layout "${layoutId}" is not declared in ${PROJECT_FILE}; declared: ${normal.layouts.map(l => l.id).join(', ')}`)
  const { layout, seats: most } = bootConfig(pad, { layoutId })
  if (players !== undefined) whole(players, `players (layout ${layout.id})`, Math.min(normal.players.min, most.length), most.length)
  const { seats } = bootConfig(pad, { layoutId, players })
  return { who: Object.keys(PLAYERS).filter(name => who.includes(name)), layoutId: layout.id, seats: seats.map(group => layout.groups[group].cells), players: seats.length, seconds, seed }
}

const OWN_PICTURE = new RegExp(`^(?:${Object.keys(PLAYERS).join('|')})-\\d+\\.jpg$`)

/** The folder for the pictures, without those of an earlier run; the project's own one is never reached through a link. */
async function pictureDir(projectDir, outDir) {
  const dir = join(outDir, 'play')
  if (outDir !== stateDir(projectDir)) await mkdir(dir, { recursive: true })
  else {
    for (const at of [join(projectDir, '.mpstudio'), outDir, dir]) {
      const info = await lstat(at).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
      if (info === null) await mkdir(at)
      else if (!info.isDirectory()) throw new StudioError(`${at} is not a folder of its own; the pictures are not written through it`, 'E_SYMLINK', 'Remove it (the folder is made again by the next playtest).')
    }
  }
  // With --out the folder may be somebody's own: only what an earlier run wrote is taken away.
  for (const name of await readdir(dir)) if (OWN_PICTURE.test(name)) await rm(join(dir, name), { force: true })
  return dir
}

// The pictures of each player in the film strip, by how many players are in it: how many, and how
// many of them side by side. A player starts a row of its own, so the rows can be compared.
const STRIP = { 1: { each: 9 }, 2: { each: 8, columns: 4 } }
const STRIP_MANY = { each: 5, columns: 5 }

/**
 * Plays the project as it was last built. onStart(plan) when the game is read and the players begin. Returns
 * { findings, checker, outDir, plan, rows, leftOut, lines, film }: a finding means that a run could
 * not be made; film is writeOverview's, or null.
 */
export async function playProject(dir, { outDir, onStart = () => {}, ...asked } = {}) {
  const projectDir = resolve(dir)
  const config = await openProject(projectDir)
  const plan = playPlan(config.pad, asked)
  outDir ??= stateDir(projectDir)
  await pictureDir(projectDir, outDir)
  // Read once: a build that starts meanwhile changes nothing for the players.
  const source = projectSource(config)
  const files = new Map()
  for (const path of (await listFiles(config.distDir, { padSetup: usesPadSetup(config) })).files) files.set(path, await source(path))
  const manifest = await devManifest(config)
  const served = await startGameServer({ source: mapSource(files), manifest: async () => manifest, entry: config.entry })
  onStart(plan)
  let played
  try {
    played = await playRuns(served, plan)
  } finally {
    await served.close()
  }
  const report = reportOf(played.runs, { title: config.title, ...plan })
  const seen = played.runs.filter(run => run.story)
  // A run takes minutes: `mpstudio clean` may have taken the folder away meanwhile.
  const pictures = await pictureDir(projectDir, outDir)
  const strip = []
  const { each, columns } = STRIP[seen.length] ?? STRIP_MANY
  for (const run of seen) {
    const row = report.rows.find(r => r.player === run.player)
    row.pictures = []
    const chosen = pickPictures(run.player === 'follower' ? promptsFirst(run.pictures) : run.pictures, each, row.laterRounds[0]?.at)
    for (const [i, picture] of chosen.entries()) {
      const file = join(pictures, `${run.player}-${i + 1}.jpg`)
      await writeFile(file, picture.data)
      row.pictures.push({ file, at: picture.at, state: picture.state, ...(picture.says === undefined ? {} : { says: picture.says }), ...(picture.unsure ? { unsure: picture.unsure } : {}) })
      strip.push({ label: labelOf(run.player, picture), data: picture.data })
    }
    if (columns) strip.push(...Array(each - chosen.length).fill(null))
  }
  const film = await writeOverview(strip, join(outDir, 'play.jpg'), { columns })
  return { findings: played.findings, checker: checkerInfo(), projectDir, outDir, plan, ...report, film }
}

/** Plain data with every text made safe. */
const safeData = (value, roots) => {
  if (typeof value === 'string') return sanitizeText(value, roots).slice(0, 200)
  if (Array.isArray(value)) return value.map(v => safeData(v, roots))
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, safeData(v, roots)]))
  return value
}

/** The machine result: `ok` says that the runs were made, `play` holds what was seen. */
export function playResult({ findings, checker, projectDir, outDir, plan, rows, leftOut, settings, scored, film }) {
  const roots = [projectDir, outDir]
  const inProject = (file) => relativeInProject(file, projectDir)
  const { layoutId, players, seconds, seed } = plan
  return {
    ...machineResult('playtest', { findings, checker, projectDir, outDir }),
    play: {
      about: NOT_PEOPLE,
      layout: layoutId,
      players,
      seconds,
      seed,
      film: film && inProject(film.file),
      leftOut,
      settings: safeData(settings, roots),
      // Without a score the runs carry neither `still` nor `lastChange`: how long nothing moved is not known.
      scoreReported: scored,
      runs: rows.map(({ pictures = [], numbers, states, laterRounds, ...row }) => ({ ...safeData({ ...row, states: states.slice(0, 40), numbers: numbers.slice(0, 20), laterRounds: laterRounds.slice(0, 40) }, roots), pictures: pictures.map(p => ({ ...safeData(p, roots), file: inProject(p.file) })) })),
    },
  }
}

/** Where the pictures are, in words, and what the follower's ones claim. path: how a path is told. */
export function pictureLines({ film, rows, outDir }, path = (file) => file) {
  const follower = rows.find(row => row.player === 'follower')
  return [
    ...(follower?.pictures ?? []).map(({ at, says, unsure }) => `follower's picture at ${Math.round(at / 1000)} s: ${unsure ? 'the game did not report the same all the while it was taken, so nothing is said of `shown`' : `\`shown\` was ${says ?? 'not reported'}`}`),
    `film strip: ${film ? `${path(film.file)}, a row for each player` : 'none, the pictures could not be put into one'}; the pictures themselves are in ${path(join(outDir, 'play'))}`,
  ]
}
