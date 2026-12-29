#!/usr/bin/env node
// mpstudio: the command line of MotionPad Studio. A thin shell over src/core.
import { existsSync, mkdtempSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { authorKeyInfo, createAuthorKey, describeAuthorKey, exportAuthorKey, importAuthorKey, keyDir, KEY_FILE, protectAuthorKey, unprotectAuthorKey } from '../core/authorkey.js'
import { buildProject, stopEsbuild } from '../core/build.js'
import { cleanProject } from '../core/clean.js'
import { clearSaves } from '../core/preview-saves.js'
import { forgetPreview, notePreview, stopPreview } from '../core/preview-stop.js'
import { createProject, KITS, nextSteps } from '../core/create.js'
import { exportGame } from '../core/export.js'
import { plain, safeLine } from '../core/terminal.js'
import { mpstudioCommand } from '../core/hint.js'
import { refusalReason } from '../core/interactive.js'
import { dashboardFlow, EXIT_CODES, exportFlow, exportManyFlow, keyCreatedNotice, keyReplacedNotice, nextLines, PAGE_NOT_STARTED, pairFlow, sensorFlow, waitingLine } from '../handoff/flows.js'
import { keyPageFlow, keyResultLines } from '../handoff/key-flows.js'
import { openInBrowser } from '../handoff/open.js'
import { refuseInCI } from '../handoff/server.js'
import { askNewPassphrase, readSecret } from './secret.mjs'
import { fingerprint, rawPublicKey } from '../core/keys.js'
import { CREATED_NON_DEFAULT, isDefaultKeyFolder } from '../core/key-folder.js'
import { VERSION, PAD_SETUP_NAME, PROJECT_FILE, readProjectConfig } from '../core/package.js'
import { minPlayFindings, projectStatus } from '../core/project-check.js'
import { overviewText, playtestExtra } from '../core/evidence.js'
import { pictureLines, playProject, playResult } from '../core/play-project.js'
import { readShots } from '../core/shots.js'
import { cutProject, judgeVideo, recordProject, VIDEO_FILE, VIDEO_PLAYERS, videoLines, videoResult } from '../core/video-project.js'
import { gamePageNote, watchPage } from '../core/server.js'
import { limitsLine, resolveLimits } from '../core/spec.js'
import { buildAndCheck, buildAndPlaytest, buildIfProject, installKitLibraries, startPreview } from '../core/workflow.js'
import { readPackage } from '../core/zip-read.js'
import { checkerInfo } from '../core/check.js'
import { errorResult, explainError, findingLines, machineResult, makeFinding, packageRejectedFinding, rejectedNext, SCHEMA_VERSION, StudioError } from '../core/findings.js'
import { doctorLines, NPM_PACKAGE, runDoctor } from '../core/doctor.js'
import { historyLines, historyReport } from '../core/history.js'
import { listingLines, listingReport } from '../core/listing.js'
import { tagLines, tagReport } from '../core/tags.js'
import { applyUpgrade, upgradeLines, upgradePlan, upgradeSummary } from '../core/upgrade.js'
import { initLines, initProject } from '../core/init.js'
import { listSkills, readSkill, skillReferences } from '../core/skills.js'

const USAGE = `mpstudio ${VERSION}

usage:
  mpstudio init [dir] [--mcp] [--dry-run] [--remove] [--json]          (connects a folder to Studio: a rules block in AGENTS.md and an import of it in CLAUDE.md;
    --mcp adds the project's MCP server for Claude Code (.mcp.json) and Codex (.codex/config.toml). Only the part between the
    motionpad markers, or the one server entry, is Studio's; --remove takes them out again)
  mpstudio skill [name] [reference]                                    (lists the skills, prints one skill, or one of its reference files)
  mpstudio create <dir> [--kit webgl-2d|webgl-3d|godot] [--id <id>] [--title <title>] [--no-install] [--mcp]   (then runs init on the new folder; --mcp as for init)
  mpstudio build <projectDir>
  mpstudio preview <projectDir> [--port <n>] [--no-build] [--open] [--sensor [--host <address>]]
    (--open shows the game in your browser under a bar with a button that keeps the last 10 seconds of your play as preview-video.mp4; in Chrome)
  mpstudio preview <projectDir> --stop                                (stops a preview of that project running elsewhere, such as in an agent's background shell)
  mpstudio playtest <projectDir> [--out <dir>] [--shots <file.json>] [--layout <id>]
  mpstudio playtest <projectDir> --play [--who idle,random,masher,typical,sharp,follower] [--players <n>] [--seconds <n>] [--seed <n>] [--layout <id>] [--out <dir>]
    (simulated players on the game: what happens to it under each, as a small table and a film strip. Evidence, never a pass or a fail)
  mpstudio video <projectDir> [--from <state>] [--after <seconds>] [--seconds <n>] [--who ${VIDEO_PLAYERS.join('|')}] [--shots <file.json>] [--no-sound] [--language <tag>] [--players <n>] [--seed <n>] [--layout <id>] [--json]
    (records about 10 seconds of play with the game's sound as preview-video.mp4 next to game.json, for the listing and never for the package,
    and judges it. A simulated player plays, or the steps of a shots file, where { "shot": "video" } says when to begin. A game with
    "attract": true in game.json shows itself instead, from its first point on, unless --who, --seed, --shots or --clip is given)
  mpstudio video <projectDir> --clip <name> [--at <seconds>,<seconds>...] [--seconds <n>] [the other flags as above]
    (keeps pieces of one game as preview-video/<name>-1.mp4, -2 and so on, to cut a video from; preview-video.mp4 stays as it is)
  mpstudio video <projectDir> --cut <script.js> [--json]               (makes preview-video.mp4 out of such clips, as the script says: mpstudio skill export-game preview-cut.md)
  mpstudio video <file.mp4> [--json]                                   (judges a preview video, whoever made it)
  mpstudio check <projectDir|file.mpsg> [--out <dir>] [--session-audio [--shots <file.json>]] [--limits <file.json>] [--limit <name>=<n>]
    (a game with "attract": true in game.json is also watched showing itself, until a round has begun again or for two minutes of play:
    a round has begun again when the score, after at least 5 s above where the play began, falls back there all at once;
    without a score, when the state in which the play began comes back after at least 5 s of others)
  mpstudio status <projectDir>
  mpstudio review <file> [--json]                                      (reads a review report file inside the current folder; read-only, offline)
  mpstudio perf-report <file> [--json]                                 (reads a performance report a compatible app wrote on a phone, inside the current folder; read-only, offline)
  mpstudio doctor [projectDir] [--skills-version <v>] [--json]         (what this computer has and lacks, and which of tools, skills and project is behind; read-only, offline)
  mpstudio tags [projectDir] [--group <id>] [--json]                    (the fixed tag list by group, or one group: kind, mode, move, mechanic, theme, mood; and the tags this project has)
  mpstudio listing [projectDir] [--json]                                (makes listing.json once, never overwrites it; then reports its problems)
  mpstudio history [projectDir] [--json]                                (exports recorded on this computer; kept outside the project)
  mpstudio dashboard [projectDir] [--key-dir <dir>] [--no-open]         (a read-only page for your project and tutorials, on this computer only; opens in the browser)
  mpstudio clean <projectDir> [--saves]                                (removes dist/, .mpstudio/ and Godot caches; with --saves only what the game saved in the preview, kept on this computer outside the project)
  mpstudio upgrade <projectDir> [--apply] [--json]                     (compares the project's kit files with this Studio's kit and rewrites tag list version 2 tags in game.json; writes only with --apply)
  mpstudio export <projectDir> [-o <file.mpsg>] [--overwrite] [--no-auto-video] [--key-dir <dir>] [--no-open] [--wait <seconds>] [--json]
  mpstudio export <projectDir> <projectDir>... [--out-dir <dir>] [--no-auto-video] [--key-dir <dir>] [--no-open] [--wait <seconds>] [--json]
    several games (or one with --out-dir) signed with one opening of the key: every game is checked first, one summary
    lists them all, the passphrase is asked once (on a page without a terminal), then the key is closed. Each is written
    as <id>.mpsg in --out-dir, or in its own project folder; an existing file stops it before anything is built.
    A preview-video.mp4 next to game.json is put beside the package. For a game with "attract": true and none, about 10 seconds
    of the game showing itself are recorded and put there, again only when the game has changed; --no-auto-video records none.
  mpstudio pair <file.mpsg> [--port <n>] [--host <address>] [--no-open] [--wait <seconds>]   (alias: serve)
  mpstudio keygen [--key-dir <dir>] [--force] [--no-open] [--wait <seconds>]   (without a terminal the key gets no passphrase; --force without a terminal opens a page)
  mpstudio key show|backup|protect|unprotect|export <file>|import <file> [--key-dir <dir>] [--force] [--no-open] [--wait <seconds>]
    show works anywhere. backup always opens a page: the person sets a backup passphrase and their browser downloads the encrypted backup.
    protect, unprotect, export and import ask in the terminal when a person runs them there; without a terminal (an agent's shell)
    they open a page instead (export as backup, import as a restore whose file is chosen on the page). keygen --force too.
  mpstudio verify <file.mpsg> [--limits <file.json>] [--limit <name>=<n>]
  (build, playtest, video, check, verify, review, perf-report, doctor, upgrade, tags, listing, history and, without a terminal, export take --json: one JSON document on stdout, nothing else)
  With CI set they refuse at once whatever would wait for a person on a page; export still works with a key that has no passphrase.
  Without a terminal (an agent's shell) export, pair, preview --sensor and the key commands never ask on the terminal. When a person is needed
  (a passphrase, a scan, an address to pick, a confirmation) they open a local page, print one line first, "waiting-for-person: <what>; ...: <address>",
  and wait there for --wait seconds (default 600). A passphrase is only ever typed on that page. Exit codes of a waiting command:
  0 done, 1 stopped or failed, 2 wrong usage, 3 the person cancelled, 4 nobody answered in time. --no-open (or MPSTUDIO_NO_OPEN) does not start a browser.
  Studio never uploads a package: the person does that on a publishing service.
  mpstudio mcp [--root <dir>] [--disable <tool,tool>]                  (the stdio MCP server; also: mpstudio-mcp)`

const OPTIONS = {
  'key-dir': { type: 'string' },
  force: { type: 'boolean' },
  overwrite: { type: 'boolean' },
  'out-dir': { type: 'string' },
  port: { type: 'string' },
  host: { type: 'string' },
  out: { type: 'string', short: 'o' },
  kit: { type: 'string' },
  shots: { type: 'string' },
  layout: { type: 'string' },
  play: { type: 'boolean' },
  who: { type: 'string' },
  players: { type: 'string' },
  seconds: { type: 'string' },
  seed: { type: 'string' },
  from: { type: 'string' },
  after: { type: 'string' },
  'no-sound': { type: 'boolean' },
  'no-auto-video': { type: 'boolean' },
  language: { type: 'string' },
  clip: { type: 'string' },
  at: { type: 'string' },
  cut: { type: 'string' },
  limits: { type: 'string' },
  limit: { type: 'string', multiple: true },
  id: { type: 'string' },
  title: { type: 'string' },
  sensor: { type: 'boolean' },
  stop: { type: 'boolean' },
  saves: { type: 'boolean' },
  open: { type: 'boolean' },
  'no-open': { type: 'boolean' },
  wait: { type: 'string' },
  'no-build': { type: 'boolean' },
  'no-install': { type: 'boolean' },
  'session-audio': { type: 'boolean' },
  apply: { type: 'boolean' },
  group: { type: 'string' },
  mcp: { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  remove: { type: 'boolean' },
  'skills-version': { type: 'string' },
  root: { type: 'string' },
  disable: { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
}

// Everything printed passes safeLine: a project's or a file's text cannot add a line or repaint the
// terminal. The usage and a QR code are this tool's own multi-line text and print as they are.
const say = (line = '') => console.log(line === USAGE ? line : safeLine(line))
const sayRaw = (text) => console.log(text)

// With --json the only thing on stdout is one JSON document, on success and on failure.
const JSON_MODE = process.argv.includes('--json')
const emit = (result) => console.log(JSON.stringify(result, null, 2))
const buildFinding = (text) => makeFinding(/^Godot .* is not the tested/.test(text) ? 'W_GODOT_VERSION' : 'W_BUILD', text)

const person = () => refusalReason() === null
const browserWanted = (values) => values['no-open'] !== true

function waitMs(values) {
  if (values.wait === undefined) return undefined
  if (!/^[1-9]\d{0,5}$/.test(values.wait)) throw new StudioError('--wait expects a whole number of seconds, 1 or more', 'E_ARGS')
  return Number(values.wait) * 1000
}

// Said once when a browser fetched a page of this command and nothing on it ran.
const tellBlank = (page, print) => page?.onChange((state) => { if (state === 'no-script') print(PAGE_NOT_STARTED) })

// The single line a reader of this command's output needs before it blocks. In --json mode stdout
// is one JSON document, so the line goes to stderr.
function announce({ what, url, opened, page }) {
  tellBlank(page, exportLog({ json: JSON_MODE }))
  const line = `${safeLine(waitingLine({ what, url, opened }))}\n`
  return new Promise((ok) => (JSON_MODE ? process.stderr : process.stdout).write(line, ok))
}

const exitFor = (reason) => (reason === 'cancelled' ? EXIT_CODES.cancelled : reason === 'timeout' ? EXIT_CODES.timeout : EXIT_CODES.failed)

// A person left the page (cancelled it, or nobody answered): a result, not a crash.
function leftThePage(error) {
  if (error?.code === 'HANDOFF_CANCELLED') { say('cancelled by the person; nothing was started'); return EXIT_CODES.cancelled }
  if (error?.code === 'HANDOFF_TIMEOUT') { say('nobody answered in time; nothing was started (raise --wait <seconds> to wait longer)'); return EXIT_CODES.timeout }
  throw error
}

// Stricter limits a host or channel publishes: a JSON object of names and numbers, and/or repeated
// --limit name=number (these win over the file). Returns undefined when none are given.
async function readLimits(values) {
  if (values.limits === undefined && !values.limit?.length) return undefined
  let supplied = {}
  if (values.limits !== undefined) {
    try {
      supplied = JSON.parse(await readFile(resolve(values.limits), 'utf8'))
    } catch (error) {
      throw new Error(`cannot read --limits ${values.limits}: ${error.message}`)
    }
  }
  for (const pair of values.limit ?? []) {
    const m = /^([A-Za-z]+)=(\d+)$/.exec(pair)
    if (!m) throw new Error(`--limit expects <name>=<whole number>, got ${JSON.stringify(pair)}`)
    supplied[m[1]] = Number(m[2])
  }
  resolveLimits(supplied)
  return supplied
}

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim())
  } finally {
    rl.close()
  }
}

async function cmdCreate(dir, values) {
  const made = await createProject({ dir, kit: values.kit, id: values.id, title: values.title, mcp: values.mcp === true })
  say(`created ${made.id} in ${made.dir} (${made.files.length} files)`)
  // A kit that lists libraries in its package.json (three.js) needs them in node_modules before `build`.
  let installed = !made.files.includes('package.json')
  if (!installed && !values['no-install']) {
    say('installing the kit\'s libraries with npm (pass --no-install to skip)')
    installed = await installKitLibraries(made.dir, { inherit: true }) === 0
    if (!installed) say('npm install failed: run it again as below')
  }
  for (const line of initLines(made.init).filter(l => !l.startsWith('next:'))) say(`init: ${line}`)
  for (const step of nextSteps({ dir, kit: values.kit, installed })) say(`next: ${step}`)
  say('agents: the rules block in AGENTS.md (and CLAUDE.md, which imports it) tells yours to start with `mpstudio skill motionpad-game`')
  if (mpstudioCommand().startsWith('node ')) say(`mpstudio is not on your PATH: install it with \`npm install -g ${NPM_PACKAGE}\` (\`npx -y -p ${NPM_PACKAGE}\` runs a single command once)`)
  return 0
}

async function cmdBuild(dir, values = {}) {
  const config = await readProjectConfig(dir)
  const r = await buildProject(config)
  if (values.json) {
    emit(machineResult('build', { findings: r.warnings.map(buildFinding), checker: checkerInfo(), projectDir: config.projectDir, extra: { built: r.built, fileCount: r.files.length } }))
    return 0
  }
  for (const w of r.warnings) say(`warning: ${w}`)
  say(r.built ? `built ${r.files.length} files into ${plain(config.distDir, Infinity)}` : `no build step in ${PROJECT_FILE}; ${plain(config.distDir, Infinity)} is used as it is`)
  return 0
}

async function cmdPreview(dir, values) {
  if (values.stop) {
    const { stopped } = await stopPreview(resolve(dir))
    say(stopped ? 'preview stopped' : 'no preview was running for this project')
    return 0
  }
  if (values.sensor && !person()) refuseInCI(process.env, 'using a phone as the mat')
  const config = await readProjectConfig(dir).catch(() => null)
  if (config?.build && !values['no-build']) await cmdBuild(dir)
  let sensor = null
  if (values.sensor && person()) {
    const { chooseAddress } = await import('../core/pair.js')
    const { startSensor, SENSOR_TTL_MS } = await import('../core/sensor.js')
    const address = chooseAddress(values.host)
    sensor = await startSensor({ host: address, advertise: address, log: (line) => say(line) })
    const QRCode = (await import('qrcode')).default
    say(`sensor: listening on ${sensor.listening} (only that address; plain HTTP, for a network you trust)`)
    sayRaw(await QRCode.toString(sensor.url, { type: 'terminal', small: true }))
    say(`sensor: advertised as ${sensor.url}`)
    say('sensor: scan the code above with a compatible app on the phone, or enter the address')
    say(`sensor: one phone, the code is valid for ${SENSOR_TTL_MS / 60000} minutes; run preview again for a new one`)
  } else if (values.sensor) {
    const { SENSOR_TTL_MS } = await import('../core/sensor.js')
    const flow = await sensorFlow({ host: values.host, onWaiting: announce, openBrowser: browserWanted(values), timeoutMs: waitMs(values), log: (line) => say(line) })
    try { sensor = await flow.ready } catch (error) { return leftThePage(error) }
    say('sensor: a scan page is open for the person; the phone does the rest (plain HTTP, for a network you trust)')
    say(`sensor: one phone, the code is valid for ${SENSOR_TTL_MS / 60000} minutes; run preview again for a new one`)
  }
  // A page that is reloaded again and again without coming up is said once, until it does.
  let told = null
  const page = watchPage({ eachLoad: true, onChange: (state) => {
    if (state === 'ready') told = null
    const note = gamePageNote(state)
    if (note && told !== state) { told = state; say(note) }
  } })
  const { config: opened, addresses } = await startPreview(dir, { sensor, page, port: values.port ? Number(values.port) : 0, log: (line) => say(line) })
  say(`serving ${plain(opened.distDir, Infinity)}`)
  if (addresses.length === 1 && addresses[0].players === 1) say(`open ${addresses[0].url}`)
  else for (const a of addresses) say(`open ${a.url}   (${a.layout}: up to ${a.players} players; players=<n> for fewer)`)
  if (addresses[0].record) say(`record: ${addresses[0].record}   (the same game under a bar with a button that keeps the last 10 seconds of play as ${VIDEO_FILE}; needs Chrome on this computer)`)
  if (values.open) {
    const { opened: started } = await openInBrowser(addresses[0].record ?? addresses[0].url, { openBrowser: browserWanted(values) })
    say(started ? `opened ${addresses[0].layout === 'single' ? 'the game' : `the ${addresses[0].layout} layout`} in your browser` : 'the browser was not started; open the address above')
  }
  const projectDir = resolve(dir)
  // A bare folder is the served folder itself, so the note is kept only in a project.
  if (existsSync(join(projectDir, PROJECT_FILE)) && notePreview(projectDir, { url: addresses[0].url.split('?')[0] })) {
    const stop = () => { forgetPreview(projectDir); process.exit(0) }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  }
  say(`keyboard: Q W E / A S D / Z X C are cells 1-9; the layout decides whose cell each is; ${person() ? 'Ctrl+C stops' : `stop it with: ${mpstudioCommand()} preview ${plain(dir, Infinity)} --stop (a one-shot or headless agent run stops it before it finishes)`}`)
  say('A page that passes here can still fail on a phone: the desktop browser is not the phone\'s web view.')
  return null
}

async function printCheck({ findings, report, outDir }, limitsGiven) {
  const { summaryLines } = await import('../core/check.js')
  if (limitsGiven) say(report.limits)
  for (const n of report.notes) say(`note: ${n}`)
  for (const a of report.audio) if (a.ok) say(`audio ok: ${a.path}`)
  for (const p of report.probes) if (p.value) say(`probe ${plain(p.at, 40)}${p.layout ? ` [${plain(p.layout, 40)}]` : ''} (the game's own value, shortened): ${plain(JSON.stringify(p.value), 160)}`)
  for (const f of findings) for (const line of findingLines(f)) say(line)
  const errors = findings.filter(f => f.severity === 'error')
  say(`screenshot: ${report.screenshot ?? '(none)'}`)
  say(`report: ${join(outDir, 'report.json')}`)
  say(errors.length ? `FAIL (${errors.length} error(s))` : 'PASS')
  say()
  for (const line of summaryLines({ findings, screenshot: report.screenshot, sizes: report.sizes, sessionMs: report.sessionMs, sessionScripted: report.sessionScripted, sessionHeard: report.sessionHeard, reportPath: join(outDir, 'report.json') })) say(line)
}

async function cmdCheck(target, values) {
  const limits = await readLimits(values)
  const result = await buildAndCheck(target, { outDir: values.out ? resolve(values.out) : undefined, sessionAudio: values['session-audio'], sessionShots: values['session-audio'] && values.shots ? await readShots(resolve(values.shots), { onePage: true }) : undefined, limits })
  const failed = result.findings.some(f => f.severity === 'error')
  if (values.json) {
    const { report } = result
    const { sessionSound } = await import('../core/check.js')
    emit(machineResult('check', { findings: result.findings, checker: result.checker, projectDir: resolve(target), outDir: result.outDir, notes: report?.notes ?? [], screenshot: report?.screenshot, reportFile: report ? join(result.outDir, 'report.json') : null, extra: report ? { sizes: report.sizes, limits: report.limits, sessionSound: sessionSound(report) } : {} }))
    return failed ? 1 : 0
  }
  if (result.rejected) {
    say(result.errors[0])
    for (const line of findingLines(result.findings[0]).slice(1)) say(line)
    return 1
  }
  await printCheck(result, limits !== undefined)
  say('A pass here is not a pass on a phone: the desktop browser is not the phone\'s web view.')
  return failed ? 1 : 0
}

async function cmdReview(file, values) {
  const { reviewLines, reviewReport } = await import('../core/review-report.js')
  const result = await reviewReport(process.cwd(), file)
  if (values.json) emit(result)
  else for (const line of reviewLines(result)) say(line)
  return result.ok ? 0 : 1
}

async function cmdPerfReport(file, values) {
  const { perfLines, perfReport } = await import('../core/perf-report.js')
  const result = await perfReport(process.cwd(), file)
  if (values.json) emit(result)
  else for (const line of perfLines(result)) say(line)
  return 0
}

function numberFlag(values, name) {
  if (values[name] === undefined) return undefined
  if (!/^\d{1,10}$/.test(values[name])) throw new StudioError(`--${name} expects a whole number`, 'E_ARGS')
  return Number(values[name])
}

// The flags of `playtest --play`, as playProject takes them.
function playArgs(values) {
  const number = (name) => numberFlag(values, name)
  return { who: values.who?.split(',').map(name => name.trim()), layoutId: values.layout, players: number('players'), seconds: number('seconds'), seed: number('seed'), outDir: values.out ? resolve(values.out) : undefined }
}

async function cmdPlay(dir, values) {
  if (values.shots) throw new StudioError('--play and --shots are two ways to play: give one of them', 'E_ARGS')
  const asked = playArgs(values)
  await buildIfProject(dir)
  const r = await playProject(dir, { ...asked, onStart: ({ who, seconds, seed }) => { if (!values.json) say(`${who.join(', ')} play for ${seconds} s (seed ${seed})`) } })
  if (values.json) emit(playResult(r))
  else {
    for (const line of [...r.lines, ...pictureLines(r)]) say(line)
    for (const f of r.findings) for (const line of findingLines(f)) say(line)
  }
  return r.findings.length ? 1 : 0
}

async function cmdPlaytest(dir, values) {
  if (values.play) return cmdPlay(dir, values)
  const stray = ['who', 'players', 'seconds', 'seed'].find(name => values[name] !== undefined)
  if (stray) throw new StudioError(`--${stray} belongs to \`playtest --play\``, 'E_ARGS')
  const shots = values.shots ? await readShots(resolve(values.shots)) : undefined
  const r = await buildAndPlaytest(dir, { outDir: values.out ? resolve(values.out) : undefined, shots, layoutId: values.layout })
  if (values.json) {
    emit(machineResult('playtest', { findings: r.findings, checker: r.checker, projectDir: resolve(dir), outDir: r.outDir, notes: r.notes, screenshot: r.screenshot, extra: playtestExtra(r, resolve(dir)) }))
    return r.errors.length ? 1 : 0
  }
  for (const n of r.notes) say(`note: ${n}`)
  for (const line of r.evidence?.lines ?? []) say(line)
  for (const f of r.findings) for (const line of findingLines(f)) say(line)
  for (const f of r.shots ?? []) say(`shot: ${f}`)
  say(`screenshot: ${r.screenshot ?? '(none)'}`)
  if (r.overview) say(`overview: ${r.overview.file} (${overviewText(r.overview)} in one)`)
  say(r.errors.length ? `FAIL (${r.errors.length} error(s))` : 'PASS')
  return r.errors.length ? 1 : 0
}

async function cmdVideo(target, values) {
  if (!existsSync(target)) throw new StudioError(`there is no file or folder ${target}`, 'E_PROJECT_MISSING', 'Give a game project folder to record it, or an .mp4 file to judge it.')
  let r
  if (!statSync(target).isDirectory()) {
    r = await judgeVideo(target, { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-video-')) })
  } else {
    const number = (name) => numberFlag(values, name)
    if (values.at !== undefined && !/^\d{1,3}(,\d{1,3})*$/.test(values.at)) throw new StudioError('--at expects whole seconds with commas between them, such as 3,20,38', 'E_ARGS')
    const asked = { who: values.who, from: values.from, after: number('after'), at: values.at?.split(',').map(Number), clip: values.clip, seconds: number('seconds'), sound: values['no-sound'] ? false : undefined, language: values.language, layoutId: values.layout, players: number('players'), seed: number('seed'), shots: values.shots }
    if (values.cut !== undefined) {
      const stray = Object.keys(asked).find(name => asked[name] !== undefined)
      if (stray) throw new StudioError(`--${{ layoutId: 'layout', sound: 'no-sound' }[stray] ?? stray} is for recording, and --cut makes the video from clips that are there: give one of them`, 'E_ARGS')
      if (!values.json) say(`drawing the pictures of ${values.cut}`)
      r = await cutProject(target, values.cut)
    } else {
      if (values.shots) asked.shots = await readShots(resolve(values.shots))
      await buildIfProject(target)
      r = await recordProject(target, { ...asked, onStart: ({ who, attract, seconds, clip, after }) => { if (!values.json) say(`${attract ? 'the game shows itself' : `${who ?? 'the shots file'} plays`}; ${clip === undefined ? `${seconds} s are recorded` : `${[after].flat().length > 1 ? `${after.length} clips` : 'clips'} of ${seconds} s are kept`}`) } })
    }
  }
  if (values.json) emit(videoResult(r))
  else for (const line of videoLines(r)) say(line)
  return r.findings.some(f => f.severity === 'error') ? 1 : 0
}

async function cmdDoctor(dir, values) {
  // The project comparison runs for the folder given, or for the current folder when it is a project.
  const projectDir = dir !== undefined ? resolve(dir) : existsSync(PROJECT_FILE) ? process.cwd() : undefined
  const result = await runDoctor({ keyFolder: values['key-dir'], skillsVersion: values['skills-version'], projectDir })
  if (values.json) emit(result)
  else for (const line of doctorLines(result)) say(line)
  return result.ok ? 0 : 1
}

async function cmdUpgrade(dir, values) {
  const result = values.apply ? await applyUpgrade(dir) : await upgradePlan(dir)
  if (values.json) emit({ schemaVersion: SCHEMA_VERSION, ok: true, command: 'upgrade', applied: values.apply === true, ...upgradeSummary(result) })
  else for (const line of upgradeLines(result, { applied: values.apply === true })) say(line)
  return 0
}

async function cmdInit(dir, values) {
  const result = await initProject({ dir, mcp: values.mcp === true, remove: values.remove === true, dryRun: values['dry-run'] === true })
  if (values.json) emit({ schemaVersion: SCHEMA_VERSION, ok: true, command: 'init', dryRun: result.dryRun, removed: result.remove, files: result.files.map(({ path, action, note }) => ({ path, action, ...(note ? { note } : {}) })) })
  else for (const line of initLines(result)) say(line)
  return 0
}

// A skill is this tool's own text and prints as it is.
function cmdSkill(name, ref) {
  if (name === undefined) {
    const skills = listSkills()
    const width = Math.max(...skills.map(s => s.name.length))
    for (const s of skills) say(`${s.name.padEnd(width)}  ${s.purpose}`)
    say('')
    say('read one: mpstudio skill <name>; start with: mpstudio skill motionpad-game')
    return 0
  }
  const skill = readSkill(name, ref)
  sayRaw(skill.text.trimEnd())
  if (ref === undefined && skillReferences(name).length) {
    sayRaw('')
    sayRaw(`(A file this skill names as references/<file> is read with: mpstudio skill ${name} <file>)`)
  }
  return 0
}

async function cmdDashboard(dir, values) {
  if (values.json) throw new StudioError('dashboard has no --json form: it prints a private address for you to open', 'E_ARGS')
  const dashboard = await dashboardFlow({ projectDir: dir, keyFolder: values['key-dir'], openBrowser: browserWanted(values) })
  say(dashboard.opened ? 'dashboard: opened in your browser. If it did not appear, open this address. The part after # is a private code for this run; do not share it.' : 'dashboard: open this address in your browser. The part after # is a private code for this run; do not share it.')
  say(`  ${dashboard.url}`)
  say(`dashboard: listening on ${dashboard.address} only. It shows your project and tutorials and changes nothing; it does not show the game (run mpstudio preview for that).`)
  say('dashboard: Ctrl+C stops it and the code stops working.')
  tellBlank(dashboard.page, say)
  const stop = () => dashboard.close().then(() => process.exit(0))
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  return null
}

async function cmdClean(dir, values) {
  if (values.saves) {
    const config = await readProjectConfig(dir)
    const { removed } = await clearSaves(config.id, { projectDir: config.projectDir })
    say(removed ? `removed the preview's saved data of ${config.id}` : `no preview saved data for ${config.id}`)
    return 0
  }
  const { removed } = await cleanProject(dir)
  say(removed.length ? `removed ${removed.join(', ')}` : 'nothing to remove')
  say('kept: your sources and any .mpsg package')
  return 0
}

async function cmdStatus(dir, values) {
  const s = await projectStatus(dir, { keyFolder: values['key-dir'] })
  say(`${s.title} (${s.id}) ${s.version}${s.kit ? `, kit ${s.kit}` : ''}`)
  say(`output: ${s.dist.exists ? `${s.dist.files} files, ${s.dist.bytes} bytes` : 'not built'}${s.hasBuildStep ? `, built by ${s.buildType}` : ' (no build step)'}`)
  say(`last check: ${s.lastCheck ? `${s.lastCheck.ok ? 'PASS' : 'FAIL'} (${s.lastCheck.errors} error(s), ${s.lastCheck.warnings} warning(s)) at ${s.lastCheck.at}` : 'never'}`)
  for (const line of describeAuthorKey(s.authorKey)) say(line)
  say(`last signed by: ${s.lastSignedBy ?? 'never exported'}`)
  say(`tags: ${s.tags?.length ? s.tags.join(', ') : 'none'}`)
  if (s.lastExport) say(`last export: version ${s.lastExport.version} on ${s.lastExport.date}; changed since last export: ${s.changedSinceExport}; version bumped since: ${s.versionBumpedSinceExport ? 'yes' : 'no'}`)
  else say('last export: none recorded on this computer')
  return 0
}

const result = (command, data) => ({ schemaVersion: 1, ok: true, command, ...data })

async function cmdTags(dir, values) {
  const config = await readProjectConfig(dir).catch(() => null)
  const report = tagReport(config?.tags, { group: values.group })
  if (values.json) emit(result('tags', report))
  else for (const line of tagLines(report)) say(line)
  return 0
}

async function cmdListing(dir, values) {
  const r = await listingReport(dir)
  if (values.json) emit(result('listing', r))
  else for (const line of listingLines(r)) say(line)
  return r.findings.some(f => f.severity === 'error') ? 1 : 0
}

async function cmdHistory(dir, values) {
  const r = await historyReport(await readProjectConfig(dir), { keyFolder: values['key-dir'] })
  if (values.json) emit(result('history', r))
  else for (const line of historyLines(r)) say(line)
  return 0
}

const exportLog = (values) => (values.json ? (line) => process.stderr.write(`${safeLine(line)}\n`) : (line) => say(line))

async function cmdExport(dirs, values) {
  if (dirs.length > 1 || values['out-dir'] !== undefined) return cmdExportMany(dirs, values)
  const dir = dirs[0]
  const interactive = person()
  if (interactive && values.json) throw new StudioError('export --json is for agents and scripts; at a terminal run export without --json', 'E_ARGS')
  const r = await exportFlow({
    projectDir: resolve(dir),
    keyFolder: values['key-dir'],
    out: values.out,
    overwrite: values.overwrite === true,
    autoVideo: values['no-auto-video'] !== true,
    interactive,
    onWaiting: announce,
    openBrowser: browserWanted(values),
    timeoutMs: waitMs(values),
    log: exportLog(values),
    terminalPrompts: interactive ? {
      askPassphrase: () => readSecret('Author key passphrase: '),
      confirmNoBackup: async (lines) => {
        for (const line of lines) say(line)
        return ask('Sign without a backup of the key? [y/N] ')
      },
      confirm: async (lines, { replace } = {}) => {
        for (const line of lines) say(line)
        return ask(replace ? 'Replace the existing file, then sign and write? [y/N] ' : 'Export and sign? [y/N] ')
      },
    } : undefined,
  })
  const { after, ...shown } = r
  if (values.json) {
    // A done page that was opened for this export needs a moment before anything can be said about it.
    if (after && shown.pageState === undefined) shown.pageState = await after.page.settled(DONE_PAGE_START_MS)
    emit(r.ok ? { schemaVersion: 1, ...shown } : { schemaVersion: 1, command: 'export', ...shown })
    await followDone(after, exportLog(values))
    return r.ok ? 0 : exitFor(r.reason)
  }
  if (!r.ok) {
    say(`export stopped: ${plain(r.message, Infinity)}`)
    if (!interactive) for (const n of r.notices) say(`notice: ${n}`)
    return exitFor(r.reason)
  }
  if (interactive) {
    for (const n of r.notices) if (n.startsWith('warning: the package was written')) say(plain(n, 1000))
    say(`path: ${plain(r.details.path, Infinity)}`)
    say(`size: ${r.bytes} bytes (${(r.bytes / 1024 / 1024).toFixed(2)} MiB)`)
    say(`sha256: ${r.sha256}`)
    say(`fingerprint: ${r.fingerprint}`)
    say(`origin key: ${r.details.originKey}`)
    say(`check: PASS (${plain(r.details.reportPath, Infinity)})`)
    for (const line of nextLines(r.next)) say(`next: ${plain(line, Infinity)}`)
    return 0
  }
  say(`exported: ${r.file}`)
  say(`size: ${r.bytes} bytes (${(r.bytes / 1024 / 1024).toFixed(2)} MiB)`)
  say(`sha256: ${r.sha256}`)
  say(`fingerprint: ${r.fingerprint}`)
  for (const n of r.notices) say(`notice: ${n}`)
  for (const line of nextLines(r.next)) say(`next: ${line}`)
  await followDone(after, say)
  return 0
}

const DONE_PAGE_START_MS = 8000
const span = (ms) => (ms % 60000 === 0 ? `${ms / 60000} minute(s)` : `${Math.round(ms / 1000)} seconds`)

// The export is finished and reported; the done page may still offer the key pages for a while.
async function followDone(after, print) {
  if (!after) return
  print(`the done page offers the person the key pages for up to ${span(after.limitMs)}, or until they close it or finish a key page there. If it stays blank, its address works for ${span(after.limitMs)} after each time it is opened, in another browser too`)
  if (after.page.state === 'no-script') print(PAGE_NOT_STARTED)
  tellBlank(after.page, print)
  const k = await after.done.catch(() => null)
  if (k) for (const line of keyResultLines(k)) print(line)
  else if (after.page.state !== 'running') print(`the done page ended without having started in a browser. The export is complete, and what the page offered works without it: ${after.without}`)
}

async function cmdExportMany(dirs, values) {
  if (values.out !== undefined || values.overwrite) throw new StudioError('several games are written as <id>.mpsg in --out-dir (or each in its own project folder) and never over an existing file; -o and --overwrite are for one game', 'E_ARGS')
  const interactive = person()
  if (interactive && values.json) throw new StudioError('export --json is for agents and scripts; at a terminal run export without --json', 'E_ARGS')
  const r = await exportManyFlow({
    projectDirs: dirs.map((d) => resolve(d)),
    outDir: values['out-dir'],
    keyFolder: values['key-dir'],
    autoVideo: values['no-auto-video'] !== true,
    interactive,
    onWaiting: announce,
    openBrowser: browserWanted(values),
    timeoutMs: waitMs(values),
    log: exportLog(values),
    terminalPrompts: interactive ? {
      askPassphrase: () => readSecret('Author key passphrase: '),
      confirmNoBackup: async (lines) => {
        for (const line of lines) say(line)
        return ask('Sign without a backup of the key? [y/N] ')
      },
      confirm: async (lines, { items } = {}) => {
        for (const line of lines) say(line)
        return ask(items ? `Sign these ${items.length} games with this key? [y/N] ` : 'Sign with this key? [y/N] ')
      },
    } : undefined,
  })
  if (values.json) {
    emit({ schemaVersion: 1, command: 'export', ...r })
    return r.ok ? 0 : exitFor(r.reason)
  }
  if (!r.games) {
    say(`export stopped: ${plain(r.message, Infinity)}`)
    for (const f of r.failed ?? []) {
      say(`  ${plain(f.project, Infinity)}: ${plain(f.message, Infinity)}`)
      for (const e of f.errors ?? []) say(`    - ${plain(e, 2000)}`)
    }
    for (const n of r.notices) say(`notice: ${n}`)
    return exitFor(r.reason)
  }
  for (const g of r.games) {
    if (!g.ok) { say(`not written: ${plain(g.file, Infinity)}: ${plain(g.message, Infinity)}`); continue }
    say(`exported: ${plain(g.file, Infinity)}`)
    say(`  size: ${g.bytes} bytes (${(g.bytes / 1024 / 1024).toFixed(2)} MiB)`)
    say(`  sha256: ${g.sha256}`)
    say(`  fingerprint: ${g.fingerprint}`)
    if (g.details) say(`  origin key: ${g.details.originKey}`)
    for (const n of g.notices) say(`  notice: ${plain(n, 1000)}`)
  }
  for (const n of r.notices) say(`notice: ${n}`)
  if (r.next) for (const line of nextLines(r.next)) say(`next: ${plain(line, Infinity)}`)
  if (!r.ok) say(`export stopped: ${r.message}`)
  return r.ok ? 0 : exitFor(r.reason)
}

/** What verify and pair print for a package the reader refused: readPackage's { code, detail }. */
const rejectedLines = (r) => [`REJECTED ${r.code}: ${r.detail}`, `next: ${rejectedNext(r.code)}`]

async function cmdVerify(file, values) {
  const limits = await readLimits(values)
  const r = readPackage(await readFile(file), { limits })
  const notes = r.ok ? minPlayFindings(r.manifest.minPlay, r.manifest.padSetup !== undefined ? `it carries ${PAD_SETUP_NAME}` : undefined) : []
  if (values.json) {
    const findings = r.ok ? notes : [packageRejectedFinding(r)]
    const minPlay = r.ok && r.manifest.minPlay !== undefined ? { minPlay: r.manifest.minPlay } : {}
    emit(machineResult('verify', { findings, checker: checkerInfo(limits), extra: r.ok ? { package: { id: r.manifest.id, version: r.manifest.version, fingerprint: r.fingerprint, originKey: r.originKey, ...minPlay } } : { reason: r.code } }))
    return r.ok ? 0 : 1
  }
  if (limits !== undefined) say(limitsLine(resolveLimits(limits).tightened))
  if (!r.ok) {
    for (const line of rejectedLines(r)) say(line)
    return 1
  }
  say(`OK ${r.manifest.id} ${r.manifest.version} fingerprint ${r.fingerprint} origin ${r.originKey}`)
  for (const f of notes) say(`${f.severity}: ${f.message}`)
  return 0
}

async function cmdPair(file, values) {
  if (!person()) return cmdPairForAgent(file, values)
  const bytes = await readFile(file)
  const r = readPackage(bytes)
  if (!r.ok) {
    for (const line of rejectedLines(r)) say(line)
    return 1
  }
  const { chooseAddress, startPairing, PAIR_TTL_MS } = await import('../core/pair.js')
  const address = chooseAddress(values.host)
  const pairing = await startPairing({ bytes, host: address, advertise: address, port: values.port ? Number(values.port) : 0 })
  const QRCode = (await import('qrcode')).default
  say(`listening on ${pairing.listening} (only that address; plain HTTP, for a network you trust)`)
  sayRaw(await QRCode.toString(pairing.url, { type: 'terminal', small: true }))
  say(`advertised as ${pairing.url}`)
  say(`one download, valid for ${PAIR_TTL_MS / 60000} minutes. Anyone on this network who sees the address can fetch the package; it holds no keys.`)
  const reason = await pairing.done
  say(reason === 'downloaded' ? 'downloaded; the code is spent' : reason === 'locked' ? 'stopped after wrong codes; run pair again for a new code' : 'expired; run pair again for a new code')
  return reason === 'downloaded' ? 0 : 1
}

async function cmdPairForAgent(file, values) {
  const flow = await pairFlow({ file, host: values.host, port: values.port ? Number(values.port) : undefined, onWaiting: announce, openBrowser: browserWanted(values), timeoutMs: waitMs(values) })
  if (flow.ok === false) {
    say(flow.message)
    return 1
  }
  try { await flow.ready } catch (error) { return leftThePage(error) }
  say('pair: a scan page is open for the person; one download, valid for 5 minutes (plain HTTP, for a network you trust)')
  const { reason } = await flow.done
  say({ downloaded: 'downloaded; the code is spent', locked: 'stopped after wrong codes; run pair again for a new code', cancelled: 'cancelled by the person; nothing was offered any more', timeout: 'nobody answered in time (raise --wait <seconds> to wait longer)' }[reason] ?? 'expired; run pair again for a new code')
  return reason === 'downloaded' ? 0 : exitFor(reason)
}

// A key operation finished by the person on a local page: the waiting line, then the public result.
async function cmdKeyPage(task, values, { ignored } = {}) {
  if (ignored) say(`note: ${ignored}`)
  const flow = await keyPageFlow({ task, keyFolder: values['key-dir'], openBrowser: browserWanted(values), timeoutMs: waitMs(values), onWaiting: announce })
  if (flow.ok === false) {
    for (const line of keyResultLines(flow)) say(line)
    return EXIT_CODES.failed
  }
  const r = await flow.done
  for (const line of keyResultLines(r)) say(line)
  return r.ok ? 0 : exitFor(r.reason)
}

async function cmdKeygen(values) {
  const interactive = person()
  const folder = keyDir(values['key-dir'])
  const replaced = values.force === true && (await authorKeyInfo(folder)).present
  if (replaced && !interactive) return cmdKeyPage('replace', values)
  const passphrase = interactive ? await askNewPassphrase('Passphrase for the author key', { optional: true }) : undefined
  const { key, file, recordFailed, warnings } = await createAuthorKey(folder, { force: values.force, passphrase })
  say(`fingerprint: ${fingerprint(rawPublicKey(key))}`)
  if (recordFailed) say(`warning: ${recordFailed}`)
  for (const w of warnings ?? []) say(`warning: ${w}`)
  if (interactive) say(`key file: ${file}`)
  say(passphrase ? 'The key is protected by your passphrase; if you forget it the key cannot be opened.' : interactive ? 'The key has no passphrase; add one any time with: mpstudio key protect' : 'The key has no passphrase; mpstudio key protect opens a page where the person adds one')
  say(replaced ? keyReplacedNotice(fingerprint(rawPublicKey(key)), { terminal: interactive }) : keyCreatedNotice(fingerprint(rawPublicKey(key)), { passphrase: Boolean(passphrase), terminal: interactive, folder }))
  if (!interactive && !isDefaultKeyFolder(folder)) say(CREATED_NON_DEFAULT)
  return 0
}

const PAGE_TASK = { backup: 'backup', protect: 'protect', unprotect: 'unprotect', export: 'backup', import: 'restore' }

async function cmdKey(sub, arg, values) {
  const dir = keyDir(values['key-dir'])
  if (sub === 'show') {
    const info = await authorKeyInfo(dir)
    const where = person()
    if (!info.present) say(where ? `no author key in ${dir}` : 'no author key yet; export makes one, or run mpstudio keygen')
    else {
      if (where) say(`key file: ${join(dir, KEY_FILE)}`)
      for (const line of describeAuthorKey(info)) say(line)
    }
    return info.readable ? 0 : 1
  }
  if (sub === 'backup' && arg === undefined) return cmdKeyPage('backup', values)
  if (PAGE_TASK[sub] && sub !== 'backup' && !person()) {
    const ignored = arg === undefined ? undefined : sub === 'export' ? 'the backup is downloaded by the browser to where the person chooses; the file argument is not used' : sub === 'import' ? 'the backup file is chosen on the page; the file argument is not used' : undefined
    if (ignored === undefined && arg !== undefined) { say(USAGE); return 2 }
    return cmdKeyPage(PAGE_TASK[sub], values, { ignored })
  }
  if (sub === 'protect' || sub === 'unprotect') {
    const info = await authorKeyInfo(dir)
    if (sub === 'unprotect' && info.present && !info.protected) throw new Error('the key has no passphrase')
    const currentPassphrase = info.protected ? await readSecret('Current passphrase: ') : undefined
    const changed = sub === 'unprotect'
      ? await unprotectAuthorKey(dir, { passphrase: currentPassphrase })
      : await protectAuthorKey(dir, { passphrase: await askNewPassphrase('New passphrase'), currentPassphrase })
    say(sub === 'protect' ? 'the key is now protected by the new passphrase; do not lose it' : 'the passphrase is removed; the key file is protected by file permissions only')
    if (changed.recordFailed) say(`warning: ${changed.recordFailed}`)
    for (const w of changed.warnings ?? []) say(`warning: ${w}`)
    return 0
  }
  if (sub === 'export' && arg) {
    const info = await authorKeyInfo(dir)
    const passphrase = info.protected ? await readSecret('Author key passphrase: ') : undefined
    const backupPassphrase = await askNewPassphrase('Backup passphrase (it protects the backup file; the backup cannot be opened without it)')
    const projectDirs = existsSync(join(process.cwd(), PROJECT_FILE)) ? [process.cwd()] : []
    const done = await exportAuthorKey(dir, resolve(arg), { passphrase, backupPassphrase, projectDirs })
    if (done.recordFailed) say(`warning: ${done.recordFailed}`)
    for (const w of done.warnings ?? []) say(`warning: ${w}`)
    say(`wrote the encrypted backup ${resolve(arg)}; keep it, and the backup passphrase, somewhere safe outside every project and repository`)
    return 0
  }
  if (sub === 'import' && arg) {
    const r = await importAuthorKey(dir, resolve(arg), {
      force: values.force,
      askBackupPassphrase: () => readSecret('Backup passphrase: '),
      askPassphrase: () => askNewPassphrase('Passphrase for the stored key', { optional: true }),
    })
    say(`fingerprint: ${fingerprint(rawPublicKey(r.key))}`)
    if (r.recordFailed) say(`warning: ${r.recordFailed}`)
    for (const w of r.warnings ?? []) say(`warning: ${w}`)
    if (r.plaintext) say('warning: this backup was not encrypted. Anyone who copied it holds your key. Make an encrypted one now with: mpstudio key export <file>, then delete the old file.')
    return 0
  }
  say(USAGE)
  return 2
}

async function main() {
  const { values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true })
  const [command, target, extra] = positionals
  if (values.version) {
    say(VERSION)
    return 0
  }
  if (values.help || !command) {
    say(USAGE)
    return values.help ? 0 : 2
  }
  const needsTarget = !['init', 'skill', 'keygen', 'key', 'mcp', 'doctor', 'tags', 'listing', 'history', 'dashboard'].includes(command)
  if (needsTarget && !target) {
    if (JSON_MODE) emit(errorResult(new StudioError('the command needs a project folder or file', 'E_ARGS'), { command }))
    console.error(USAGE)
    return 2
  }
  switch (command) {
    case 'init': return cmdInit(target ?? '.', values)
    case 'skill': return cmdSkill(target, extra)
    case 'create': return cmdCreate(target, values)
    case 'build': return cmdBuild(target, values)
    case 'preview': return cmdPreview(target, values)
    case 'playtest': return cmdPlaytest(target, values)
    case 'video': return cmdVideo(target, values)
    case 'check': return cmdCheck(target, values)
    case 'review': return cmdReview(target, values)
    case 'perf-report': return cmdPerfReport(target, values)
    case 'status': return cmdStatus(target, values)
    case 'doctor': return cmdDoctor(target, values)
    case 'tags': return cmdTags(target ?? '.', values)
    case 'listing': return cmdListing(target ?? '.', values)
    case 'history': return cmdHistory(target ?? '.', values)
    case 'dashboard': return cmdDashboard(target ?? '.', values)
    case 'clean': return cmdClean(target, values)
    case 'upgrade': return cmdUpgrade(target, values)
    case 'export': return cmdExport(positionals.slice(1), values)
    case 'verify': return cmdVerify(target, values)
    case 'pair':
    case 'serve': return cmdPair(target, values)
    case 'mcp': {
      const { mcpMain } = await import('../mcp/bin.mjs')
      await mcpMain(process.argv.slice(3))
      return null
    }
    case 'keygen': return cmdKeygen(values)
    case 'key': return cmdKey(target, extra, values)
    default:
      console.error(USAGE)
      return 2
  }
}

main().then(
  async (code) => {
    if (code !== null) {
      await stopEsbuild().catch(() => {})
      process.exitCode = code
    }
  },
  async (error) => {
    await stopEsbuild().catch(() => {})
    if (JSON_MODE) {
      const cmd = process.argv.slice(2).find(a => !a.startsWith('-'))
      const target = process.argv.slice(2).filter(a => !a.startsWith('-'))[1]
      emit(errorResult(error, { command: cmd, roots: [process.cwd(), ...(target ? [resolve(target)] : [])], target }))
    } else {
      // The message can carry text from the project or from a file; it reaches a terminal only through plain().
      const { message, next } = explainError(error)
      console.error(`mpstudio: ${plain(message, 2000)}`)
      console.error(`next: ${plain(next, 2000)}`)
    }
    process.exitCode = 1
  },
)
