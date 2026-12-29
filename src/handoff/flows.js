// The steps of a signed game, shared by the command line and the MCP server: export, pairing,
// phone-as-sensor and the dashboard. Each flow either talks to a person at a terminal (interactive)
// or, with nobody at a terminal, opens a local page for the one step that needs a person and
// reports in text an agent can pass on. Nothing here prints; callers get results and callbacks.
//
// onWaiting({ what, url, opened, page }) is called once a person is needed: what is 'passphrase',
// 'choose-address' or 'scan'; url is the page (it holds a private code: show it only to the person
// who has to act, never log it); opened says whether a browser was started for it; page is its
// watchPage (src/core/server.js), which says whether the page started. A caller that
// reports to an agent gives the url only when opened is false: it is the only way the person can reach the page then.
import { lstat, readFile, realpath } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import { authorKeyInfo, createAuthorKey, keyDir } from '../core/authorkey.js'
import { checkBatchSize, exportGame, exportMany } from '../core/export.js'
import { relativeInProject, sanitizeText, StudioError } from '../core/findings.js'
import { defaultKeyFolder, isDefaultKeyFolder, SIGNED_NON_DEFAULT } from '../core/key-folder.js'
import { fingerprint, rawPublicKey } from '../core/keys.js'
import { readProjectConfig } from '../core/package.js'
import { chooseAddress, lanAddresses, startPairing } from '../core/pair.js'
import { startSensor } from '../core/sensor.js'
import { PAGE_GRACE_MS } from '../core/server.js'
import { plain } from '../core/terminal.js'
import { readPackage } from '../core/zip-read.js'
import { IDLE_MS, inCI, refuseInCI, SERVICE, startHandoff } from './server.js'
import { unattendedPrompts } from './prompts.js'

/** Exit codes of a command that waited for a person. 2 is a usage error and belongs to the command line. */
export const EXIT_CODES = Object.freeze({ done: 0, failed: 1, cancelled: 3, timeout: 4 })

/** Why a flow that needed a person ended without the person finishing it. */
export const REASONS = Object.freeze({ cancelled: 'cancelled', timeout: 'timeout', stopped: 'stopped' })

/** The one line that tells the reader a person is needed and where. */
export function waitingLine({ what, url, opened }) {
  return opened ? `waiting-for-person: ${what}; the page is open in the person's browser` : `waiting-for-person: ${what}; open this page in a browser: ${url}`
}

// The name every Windows shell runs: PowerShell takes the .ps1 shim first and its default policy refuses it.
export const MPSTUDIO = process.platform === 'win32' ? 'mpstudio.cmd' : 'mpstudio'

/**
 * The command that opens the page of a key step for the key in `folder`. Without its folder the command
 * would work on the default key, which is another one; an agent is not told the folder (shown: false).
 */
export function keyCommand(sub, folder, { shown = false } = {}) {
  const dir = isDefaultKeyFolder(folder) ? '' : ` --key-dir ${shown ? quoted(folder) : '<the same key folder>'}`
  return `\`${MPSTUDIO} key ${sub}${dir}\``
}

/**
 * What an export leaves for the person to do: the one list the terminal, --json, MCP and the done page
 * show. { backup?, backupCommand?, pair, pairCommand, upload, video? }: backup only while no backup of the key
 * that signed is recorded. files: the names as the reader sees them (one, or several); videos: the names of
 * the preview videos beside them, where an empty list says that no game has one.
 * interactive: for a person at a terminal, who may see folders.
 */
export function leftToDo({ info, folder, files, videos, interactive = false }) {
  const many = files.length !== 1
  const pairCommand = `${MPSTUDIO} pair ${many ? '<file>' : quoted(files[0])}`
  const byTool = interactive ? '' : isDefaultKeyFolder(folder) ? ' (or the key_backup tool)' : ' (after an export through MCP, the key_backup tool)'
  const backupCommand = keyCommand('backup', folder, { shown: interactive }).slice(1, -1)
  return {
    ...(info.backup ? {} : { backup: `Back up the author key that signed ${many ? 'these games' : 'this game'}: no backup of it is recorded, and without the key ${many ? 'they' : 'it'} cannot be updated as the same author. \`${backupCommand}\`${byTool} opens a page for it.`, backupCommand }),
    pair: `Try ${many ? 'them on a phone with a compatible app, one at a time' : 'it on a phone with a compatible app'}: \`${pairCommand}\`${interactive && !many ? '' : ', run in the folder that holds the file,'} shows a code to scan.`,
    pairCommand,
    upload: `Upload ${many ? 'the files' : files[0]} yourself on a compatible publishing service, such as ${SERVICE.name} (${SERVICE.url}), after signing in there. Studio never uploads anything.`,
    ...(videos?.length ? { video: `Upload ${videos.join(', ')} there too, ${videos.length === 1 ? 'the preview video of the game' : 'the preview videos, each with its own game'}: on ${SERVICE.name} it is a file of its own, apart from the package, when the game is listed.` } : {}),
    ...(videos?.length === 0 ? { video: `If you like, add a preview video of about 10 seconds, which shows ${many ? 'a' : 'the'} game being played: \`${MPSTUDIO} preview . --open\` opens the game with a button that keeps the last 10 seconds of a person's play, and \`${MPSTUDIO} video .\` records a simulated player. It is uploaded apart from the package, so nothing has to be exported again for it.` } : {}),
  }
}

/** That list as lines, in the order to do it. */
export const nextLines = (next) => [next.backup, next.pair, next.upload, next.video].filter(Boolean)

/** The key's facts after an export. The package is written by then, so a folder that cannot be read any more stops nothing. */
const infoAfter = (folder) => authorKeyInfo(folder).catch(() => ({ present: false, readable: false, protected: false, backup: null }))

/** The video beside a package, with its name as the reader sees it. */
const videoShown = ({ state, path, size, codes, auto }, shown) => ({ state, ...(path ? { file: shown(path), bytes: size } : {}), ...(codes ? { codes } : {}), ...(auto ? { auto } : {}) })
/** For leftToDo: the videos that were put beside packages, or none of them (undefined) while one that is there needs a change first. */
const videosOf = (videos) => { const files = videos.flatMap(v => v.file ?? []); return files.length || videos.every(v => v.state === 'none') ? files : undefined }

/** What the done page needs of it. */
const doneLeft = ({ backupCommand, pairCommand }) => ({ backupCommand, pairCommand })

/** Said once, in the terminal and to an agent, when a browser fetched one of Studio's pages and the page did not start. */
export const PAGE_NOT_STARTED = `page: a browser fetched the page, but in ${PAGE_GRACE_MS / 1000} s nothing on it asked Studio for anything, so its script has not started there. The page then says what to do: open the address that is in that browser's address bar in a private window or in another browser.`

/** What a step nobody answered adds about its page: only what the page's own requests show. */
export const pageNote = (state) => (state === 'no-script' ? '; a browser fetched the page, but its script never started there' : state === 'not-opened' ? '; no browser fetched the page' : '')

/**
 * What a person must be told after a key was created for them. Product-neutral: it is shown through
 * an agent, which relays it. Backing up and adding a passphrase are started by the agent and done by
 * the person on a local page (or by the person in a terminal).
 */
export function keyCreatedNotice(print, { passphrase = false, terminal = false, folder = defaultKeyFolder() } = {}) {
  const run = (sub) => keyCommand(sub, folder, { shown: terminal })
  const backup = `Back it up now: ${run('backup')} (or the key_backup tool) opens a page where the person sets a backup passphrase and downloads the encrypted backup${terminal ? '; in a terminal `mpstudio key export <file>` does the same' : ''}.`
  const kept = passphrase
    ? `It is protected by the passphrase you chose and is kept in its key folder on this computer, with a public record beside it that never holds the private key. ${backup}`
    : `It has no passphrase and is kept in Studio's key folder on this computer, with a public record beside it that never holds the private key. ${backup} ${run('protect')} (or the key_protect tool) opens a page where the person adds a passphrase.`
  return `An author key was created (fingerprint ${print}). The key is the author identity of every game signed with it. ${kept} If the key is lost, games already shared cannot be updated as the same author: a new key makes them appear as a different author, and a compatible app treats the new version as a separate game.`
}

/** What a person must be told after `keygen --force` replaced their key. */
export function keyReplacedNotice(print, { terminal = false } = {}) {
  return `The author key was replaced (new fingerprint ${print}). The key is the author identity of every game signed with it: games already shared under the old key cannot be updated as the same author with this one, and a compatible app treats them as a different author. Back the new key up with \`mpstudio key backup\` (a page)${terminal ? ' or `mpstudio key export <file>` (in a terminal)' : ''}.`
}

const REPLACE_NEEDS_TERMINAL = 'replacing an existing file is not done without a person at a terminal: run mpstudio export with --overwrite yourself in a terminal (without it the package is written under the next free name)'

/** Without a person only a package already in the project folder may be replaced; anything else needs a terminal. */
async function checkReplaceAllowed(target, root) {
  const info = await lstat(target).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (info === null) return
  const refuse = () => new StudioError(REPLACE_NEEDS_TERMINAL, 'E_NEEDS_TERMINAL')
  if (!info.isFile() || !target.toLowerCase().endsWith('.mpsg')) throw refuse()
  const [real, base] = await Promise.all([realpath(target), realpath(root)])
  if (!real.startsWith(base + sep)) throw refuse()
}

/** How long the done page offers its key buttons when nobody presses one (the export itself is finished). */
export const DONE_PAGE_MS = 2 * 60 * 1000
/** A done page that asked for its state and then stopped for this long has no open tab: it ends without waiting longer. */
export const DONE_PAGE_QUIET_MS = 10 * 1000
/** A done page no browser has fetched for this long is on nobody's screen, and nobody was given its address. */
export const DONE_PAGE_UNOPENED_MS = 30 * 1000

/** The key pages a done page offers: a passphrase only for a key without one, a backup always. */
function doneKeyActions(info) {
  if (!info.present || !info.readable) return []
  return [...(info.protected ? [] : ['protect']), 'backup']
}

/**
 * Shows the done model with its key buttons on a continued page and follows the person: a key button
 * goes on, on the same page, into that key page (keyPageFlow), close or the time limit ends the page.
 * The limit counts from when the page started. A page that never asked for its state is not a closed
 * tab: its script may not run in that browser, so its address goes on working for the whole limit
 * after each time a browser fetches it, which leaves time to open it somewhere else.
 * Resolves to the key page's result, or null when no key page was finished.
 */
export async function followDonePage(page, { done, shown = false, keyFolder, timeoutMs, env, lingerMs = DONE_PAGE_MS, quietMs = DONE_PAGE_QUIET_MS, unopenedMs = DONE_PAGE_UNOPENED_MS }) {
  const plainDone = { ...done, keyActions: [] }
  const limit = Math.min(lingerMs, timeoutMs ?? IDLE_MS)
  const began = Date.now()
  let startedAt = page.lastPoll ? began : null
  const endsAt = () => (startedAt ?? page.page?.openedAt ?? began) + limit
  let linger
  // Started before next() resets the page's own idle timer, so with equal limits this one ends first.
  const arm = () => {
    linger = setTimeout(() => (Date.now() < endsAt() ? arm() : page.settle(plainDone)), Math.max(0, endsAt() - Date.now()))
    linger.unref?.()
  }
  arm()
  const look = setInterval(() => {
    const now = Date.now()
    if (startedAt === null && page.lastPoll) startedAt = now
    if (startedAt !== null ? now - page.lastPoll > quietMs : !page.page?.openedAt && now - began > unopenedMs) page.settle(plainDone)
  }, Math.min(1000, quietMs, unopenedMs))
  look.unref?.()
  const stop = () => { clearTimeout(linger); clearInterval(look) }
  if (!shown && !page.next(done)) { stop(); page.settle(plainDone); return null }
  const chosen = await page.done
  stop()
  if (chosen.outcome !== 'answered' || (chosen.action !== 'protect' && chosen.action !== 'backup')) return null
  const { keyPageFlow } = await import('./key-flows.js')
  const flow = await keyPageFlow({ task: chosen.action, keyFolder, timeoutMs, env, start: async ({ model, submit }) => { page.next(model, { submit }); return page } })
  if (flow.ok === false) { page.settle(plainDone); return flow }
  return flow.done
}

const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms).unref() })
const codeToReason = (error) => (error?.code === 'HANDOFF_CANCELLED' ? REASONS.cancelled : error?.code === 'HANDOFF_TIMEOUT' ? REASONS.timeout : null)
const quoted = (name) => (/^[\w@%+=:,./-]+$/.test(name) ? name : `"${name.replaceAll('"', '\\"')}"`)

async function exists(path) {
  try { await lstat(path); return true } catch (error) { if (error.code === 'ENOENT') return false; throw error }
}

/** `name.mpsg`, else `name-2.mpsg`, `name-3.mpsg`, ... : the first that is not taken. */
async function freeName(path) {
  if (!(await exists(path))) return path
  const dot = path.toLowerCase().endsWith('.mpsg') ? path.length - 5 : path.length
  for (let n = 2; n < 1000; n++) {
    const candidate = `${path.slice(0, dot)}-${n}${path.slice(dot)}`
    if (!(await exists(candidate))) return candidate
  }
  throw new Error(`every name from ${basename(path)} to ${basename(path)}-999 is taken; pass out with a free name`)
}

/**
 * exportFlow({ projectDir, keyFolder, stateFolder, out, overwrite, autoVideo, interactive, terminalPrompts,
 *   onWaiting, log, openBrowser, timeoutMs, env, startPage })
 *
 * Unattended (interactive false, the default): a missing author key is created without a
 * passphrase; an existing output is never replaced (the next free name is used); the summary is
 * confirmed by itself; a protected key opens the passphrase page. Everything returned and logged
 * is free of folder paths.
 * Interactive: terminalPrompts { askPassphrase, confirm, confirmNoBackup } are the person's own
 * prompts, nothing is created or renamed, and result.details has the full paths for the terminal.
 *
 * Resolves to
 *   { ok: true, file, bytes, sha256, fingerprint, keyCreated, notices: string[],
 *     video: { state: 'none' | 'copied' | 'refused' | 'failed', file?, bytes?, codes?, auto? }, the preview video beside the package, auto: true when the export recorded it,
 *     next: { backup?, backupCommand?, pair, pairCommand, upload, video? } (leftToDo), pageOpened, pageState?, details? }
 * or { ok: false, reason: 'cancelled' | 'timeout' | 'stopped', message, notices }
 * 'cancelled': the person cancelled on the page (or typed the passphrase wrong three times);
 * 'timeout': nobody answered the page in time; 'stopped': the export itself stopped (the check
 * failed, the project changed, the key changed after the summary, ...), message says why.
 * Other failures (no such project, key folder inside a repository, ...) are thrown.
 */
export async function exportFlow({ projectDir, keyFolder, stateFolder, out, overwrite = false, autoVideo = true, interactive = false, terminalPrompts, onWaiting, log = () => {}, openBrowser = true, timeoutMs, env = process.env, startPage, makeKey = createAuthorKey } = {}) {
  const root = resolve(projectDir)
  const folder = keyDir(keyFolder)
  const mask = (text) => sanitizeText(String(text).split(folder).join('<key folder>'), [root])
  const notices = []
  const say = interactive ? log : (line) => log(mask(line))
  let keyCreated = false
  let target = out
  let prompts = terminalPrompts

  if (interactive) {
    if (!terminalPrompts) throw new Error('an interactive export needs terminalPrompts')
  } else {
    const config = await readProjectConfig(root)
    const wanted = resolve(out ?? join(root, `${config.id}.mpsg`))
    if (overwrite) await checkReplaceAllowed(wanted, root)
    const info = await authorKeyInfo(folder)
    if (overwrite && await exists(wanted)) refuseInCI(env, 'replacing an existing package')
    if (info.present && info.protected) refuseInCI(env, 'signing with a passphrase-protected key')
    if (!isDefaultKeyFolder(folder)) notices.push(SIGNED_NON_DEFAULT)
    if (!info.present) {
      let made
      try { made = await makeKey(folder) } catch (error) { throw new Error(mask(error.message)) }
      keyCreated = true
      notices.push(keyCreatedNotice(fingerprint(rawPublicKey(made.key)), { folder }))
      for (const w of made.warnings ?? []) notices.push(mask(`warning: ${w}`))
      if (made.recordFailed) notices.push(mask(`warning: ${made.recordFailed}`))
    }
    target = wanted
    if (!overwrite) {
      const free = await freeName(target)
      if (free !== target) {
        notices.push(`${basename(target)} already exists and was not replaced; the package was written as ${basename(free)}.`)
        target = free
      }
    }
    prompts = unattendedPrompts({
      keyFolder: folder,
      output: relativeInProject(target, root) ?? basename(target),
      openBrowser,
      timeoutMs,
      env,
      start: startPage,
      onWaiting: (info) => onWaiting?.(info),
    })
  }

  let r
  try {
    r = await exportGame({
      projectDir: root,
      keyFolder: folder,
      stateFolder,
      out: target,
      overwrite,
      autoVideo,
      log: say,
      confirm: prompts.confirm,
      askPassphrase: prompts.askPassphrase,
      confirmNoBackup: prompts.confirmNoBackup,
    })
  } catch (error) {
    await prompts.page?.()?.close()
    const reason = codeToReason(error)
    if (!reason || interactive) throw error
    return { ok: false, reason, message: reason === REASONS.timeout ? `nobody answered the page in time; nothing was signed${pageNote(error.pageState)}` : mask(error.message), notices: [...notices, ...(prompts.notices ?? [])], ...(error.pageState ? { pageState: error.pageState } : {}) }
  }
  const page = prompts.page?.() ?? null
  const all = [...notices, ...(prompts.notices ?? []), ...(r.ok ? r.notices.map((n) => (interactive ? plain(n, 1000) : mask(n))) : [])]
  if (!r.ok) {
    await page?.close()
    return { ok: false, reason: REASONS.stopped, message: interactive ? plain(r.reason, Infinity) : r.reason === 'cancelled' ? 'stopped: the key that opened was not the one shown in the summary; nothing was signed' : mask(r.reason), notices: all, ...(r.errors ? { errors: interactive ? r.errors : r.errors.map(mask) } : {}) }
  }

  const shown = (path) => (interactive ? path : relativeInProject(path, root) ?? basename(path))
  const file = relativeInProject(r.path, root) ?? basename(r.path)
  const video = videoShown(r.video, shown)
  const info = await infoAfter(folder)
  const next = leftToDo({ info, folder, files: [shown(r.path)], videos: videosOf([video]), interactive })
  const done = { kind: 'done', file, sizeBytes: r.size, canPair: false, video, ...doneLeft(next) }
  const keyActions = interactive || inCI(env) ? [] : doneKeyActions(info)
  let after = null
  if (keyActions.length && (page || keyCreated)) {
    let shown = page
    // The export that just made the key had no page; one opens now to offer a passphrase and a backup.
    if (!shown) {
      try {
        shown = await (startPage ?? startHandoff)({ model: { ...done, keyActions }, openBrowser, timeoutMs, env })
        if (!shown.opened) { await shown.close(); shown = null }
      } catch { shown = null }
    }
    if (shown) {
      const target = shown
      after = { limitMs: Math.min(DONE_PAGE_MS, timeoutMs ?? IDLE_MS), without: `${keyCommand('backup', folder)} opens a new page for a backup of the key${keyActions.includes('protect') ? `, ${keyCommand('protect', folder)} one for a passphrase` : ''}`, done: followDonePage(target, { done: { ...done, keyActions }, shown: target !== page, keyFolder: folder, timeoutMs, env }).catch(async () => { await target.close(); return null }), page: target.page, close: () => target.close() }
      all.push(`The done page offers the person ${keyActions.includes('protect') ? 'to set a passphrase for the author key and ' : ''}to back the key up. Studio does not report what they do there; key status shows it.`)
    }
  } else if (page) {
    page.settle(done)
    await Promise.race([page.closed, wait(2500)])
  }
  return {
    ok: true,
    file,
    bytes: r.size,
    sha256: r.sha256,
    fingerprint: r.fingerprint,
    keyCreated,
    notices: all,
    video,
    next,
    pageOpened: page?.opened === true,
    ...(page?.page ? { pageState: page.page.state } : {}),
    ...(after ? { after } : {}),
    ...(interactive ? { details: { path: r.path, originKey: r.originKey, reportPath: r.reportPath } } : {}),
  }
}

/**
 * exportManyFlow({ projectDirs, outDir, keyFolder, stateFolder, autoVideo, interactive, terminalPrompts, onWaiting,
 *   log, openBrowser, timeoutMs, env, startPage })
 * Several games signed with one opening of the key (exportMany). Each game is written as <id>.mpsg in
 * outDir, or in its own project folder without outDir; an existing file is never replaced. The key must
 * exist (it is never created here). Unattended: a protected key opens one page that lists every game's
 * summary and takes the passphrase once; a key without a passphrase signs without a page, as a single
 * export does. Interactive: terminalPrompts { confirm, askPassphrase, confirmNoBackup } as for exportFlow.
 * next is leftToDo for the games that were written, null when none was.
 * Resolves to { ok, games: [{ ok: true, file, bytes, sha256, fingerprint, notices, details? } | { ok: false, file, message }],
 *   notices, next, pageOpened, pageState? } (ok is false, with reason 'stopped' and message, when a signed game could not be
 *   written) or, when nothing was signed, { ok: false, reason, message, failed?: [{ project, message, errors? }], notices }.
 * Unattended results name files inside their project (or by name only) and no folders.
 */
export async function exportManyFlow({ projectDirs, outDir, keyFolder, stateFolder, autoVideo = true, interactive = false, terminalPrompts, onWaiting, log = () => {}, openBrowser = true, timeoutMs, env = process.env, startPage } = {}) {
  if (!Array.isArray(projectDirs) || projectDirs.length === 0) throw new StudioError('name at least one project folder', 'E_ARGS')
  checkBatchSize(projectDirs.length)
  const roots = projectDirs.map((d) => resolve(d))
  const folder = keyDir(keyFolder)
  const target = outDir === undefined ? undefined : resolve(outDir)
  if (target && !(await lstat(target).then((st) => st.isDirectory(), () => false))) throw new StudioError('the output folder must be an existing folder', 'E_ARGS')
  const mask = (text) => sanitizeText(String(text).split(folder).join('<key folder>'), [...roots, ...(target ? [target] : [])])
  const say = interactive ? log : (line) => log(mask(line))
  const show = (text) => (interactive ? plain(text, Infinity) : mask(text))
  const nameOf = (path, root) => (interactive ? path : relativeInProject(path, root) ?? basename(path))
  const notices = []
  let prompts = terminalPrompts
  if (interactive) {
    if (!terminalPrompts) throw new Error('an interactive export needs terminalPrompts')
  } else {
    const info = await authorKeyInfo(folder)
    if (info.present && info.protected) refuseInCI(env, 'signing several games with a passphrase-protected key')
    if (!isDefaultKeyFolder(folder)) notices.push(SIGNED_NON_DEFAULT)
    prompts = unattendedPrompts({ keyFolder: folder, openBrowser, timeoutMs, env, start: startPage, onWaiting: (i) => onWaiting?.(i) })
  }
  const projects = []
  for (const root of roots) projects.push({ projectDir: root, out: target ? join(target, `${(await readProjectConfig(root)).id}.mpsg`) : undefined })

  let r
  try {
    r = await exportMany({ projects, keyFolder: folder, stateFolder, autoVideo, log: say, confirm: prompts.confirm, askPassphrase: prompts.askPassphrase, confirmNoBackup: prompts.confirmNoBackup })
  } catch (error) {
    await prompts.page?.()?.close()
    const reason = codeToReason(error)
    if (!reason || interactive) throw interactive ? error : Object.assign(error, { message: mask(error.message) })
    return { ok: false, reason, message: reason === REASONS.timeout ? `nobody answered the page in time; nothing was signed${pageNote(error.pageState)}` : mask(error.message), notices: [...notices, ...(prompts.notices ?? [])], ...(error.pageState ? { pageState: error.pageState } : {}) }
  }
  const page = prompts.page?.() ?? null
  const all = [...notices, ...(prompts.notices ?? [])]
  if (!r.ok) {
    await page?.close()
    const failed = (r.failed ?? []).map((f) => ({ project: interactive ? f.projectDir : basename(f.projectDir), message: show(f.reason), ...(f.errors ? { errors: f.errors.map(show) } : {}) }))
    return { ok: false, reason: REASONS.stopped, message: !interactive && r.reason === 'cancelled' ? 'stopped: the key that opened was not the one shown in the summary; nothing was signed' : show(r.reason), ...(failed.length ? { failed } : {}), notices: all }
  }
  const games = r.results.map((g, i) => (g.ok
    ? { ok: true, file: nameOf(g.path, roots[i]), bytes: g.size, sha256: g.sha256, fingerprint: g.fingerprint, notices: g.notices.map(show), video: videoShown(g.video, (path) => nameOf(path, roots[i])), ...(interactive ? { details: { originKey: g.originKey, reportPath: g.reportPath } } : {}) }
    : { ok: false, file: basename(projects[i].out ?? roots[i]), message: show(g.reason) }))
  const signed = games.filter((g) => g.ok)
  const next = signed.length ? leftToDo({ info: await infoAfter(folder), folder, files: signed.map((g) => g.file), videos: videosOf(signed.map((g) => g.video)), interactive }) : null
  if (page) {
    page.settle({ kind: 'done', file: '', files: signed.map((g) => ({ file: g.file, sizeBytes: g.bytes, video: g.video })), ...(next ? doneLeft(next) : {}) })
    await Promise.race([page.closed, wait(2500)])
  }
  const written = games.every((g) => g.ok)
  return { ok: written, ...(written ? {} : { reason: REASONS.stopped, message: 'some games could not be written (each says why); the others were written' }), games, notices: all, next, pageOpened: page?.opened === true, ...(page?.page ? { pageState: page.page.state } : {}) }
}

/**
 * The part pairing and the sensor share: a local page with the code, kept up to date from the
 * listener's own events. begin(address) starts the listener and returns { url, done: Promise<reason>,
 * stop(), subscribe?(fn) }; `toStatus(reason)` names the page status a finished listener leaves.
 */
async function scanFlow({ host, interactive, addresses = lanAddresses(), openBrowser, env, timeoutMs, onWaiting, begin, toStatus, okReason, start = startHandoff }) {
  let listener = null
  let status = 'waiting'
  let page = null
  let ended = null
  let resolveReady
  let rejectReady
  const ready = new Promise((ok, bad) => { resolveReady = ok; rejectReady = bad })
  ready.catch(() => {})
  let resolveDone
  const done = new Promise((ok) => { resolveDone = ok })

  const model = () => ({ kind: 'scan', status, url: listener?.url ?? '', addresses: listener ? [] : addresses })
  const finish = (result) => {
    if (ended) return
    ended = result
    resolveDone(result)
  }
  const attach = async (address) => {
    listener = await begin(address)
    resolveReady(listener)
    listener.done.then(async (reason) => {
      status = toStatus(reason)
      const result = { ok: reason === okReason, reason: ended?.reason ?? reason }
      if (page) {
        page.settle(model())
        await Promise.race([page.closed, wait(2500)])
      }
      finish(result)
    })
    listener.subscribe?.((message) => {
      if (message.t !== 'sensor') return
      status = message.state === 'connected' ? 'connected' : 'waiting'
      page?.update(model())
    })
  }
  const stopListener = async (reason) => {
    finish({ ok: false, reason })
    if (listener) await listener.stop()
  }

  if (interactive) {
    await attach(chooseAddress(host, addresses))
    return { url: null, ready, done, state: () => ({ status }), close: () => stopListener('closed'), listener }
  }

  const pick = host !== undefined || addresses.length === 1 ? chooseAddress(host, addresses) : addresses.length === 0 ? chooseAddress(host, addresses) : null
  if (pick !== null) await attach(pick)
  page = await start({
    model: model(),
    openBrowser,
    timeoutMs,
    env,
    onChoice: async ({ address }) => {
      if (listener) return
      try { await attach(address) } catch (error) { rejectReady(error); finish({ ok: false, reason: REASONS.stopped }); await page.close(); throw error }
      page.update(model())
    },
  })
  onWaiting?.({ what: pick === null ? 'choose-address' : 'scan', url: page.url, opened: page.opened, page: page.page })
  page.done.then(async (result) => {
    if ((result.outcome !== 'cancelled' && result.outcome !== 'timeout') || ended) return
    // A listener that is already up keeps running when the page times out; only the person's cancel stops it.
    if (result.outcome === 'timeout' && listener) return
    const reason = result.outcome === 'timeout' ? REASONS.timeout : REASONS.cancelled
    if (!listener) rejectReady(Object.assign(new Error(reason === REASONS.timeout ? 'timed out waiting for the person to choose an address' : 'cancelled'), { code: reason === REASONS.timeout ? 'HANDOFF_TIMEOUT' : 'HANDOFF_CANCELLED' }))
    await stopListener(reason)
  })
  return {
    url: page.url,
    ready,
    done,
    state: () => ({ status: listener ? status : 'choosing', pageOpened: page.opened }),
    close: async () => { await stopListener('closed'); await page.close() },
    get listener() { return listener },
  }
}

const PAIR_STATUS = { downloaded: 'downloaded' }

/**
 * pairFlow({ file, host, port, interactive, onWaiting, openBrowser, timeoutMs, addresses, env })
 * Offers one package once over the local network. Resolves to { ok: false, reason: 'rejected',
 * message } for a file that is not a valid package, else to a handle
 *   { url, ready, done, state(), close(), listener }
 * url: the page (null when interactive); ready: resolves with the pairing once it listens (it
 * rejects with code HANDOFF_CANCELLED or HANDOFF_TIMEOUT when the person left the choice page);
 * done: resolves { ok, reason } with reason 'downloaded' | 'expired' | 'locked' | 'cancelled' |
 * 'timeout' | 'closed' | 'stopped'; state(): { status: 'choosing' | 'waiting' | 'downloaded' |
 * 'expired', pageOpened }; listener: the startPairing result once it exists (it holds the address
 * and the code: hand it to a terminal only).
 * Without host, one LAN address is used at once; several are listed on the page for the person.
 */
export async function pairFlow({ file, host, port, interactive = false, onWaiting, openBrowser = true, timeoutMs, addresses, env = process.env, start, startPage } = {}) {
  if (!interactive) refuseInCI(env, 'pairing a phone')
  const bytes = await readFile(file)
  const checked = readPackage(bytes)
  if (!checked.ok) return { ok: false, reason: 'rejected', message: `REJECTED ${checked.code}: ${checked.detail}` }
  // The handle has no `ok`: a caller tells the two results apart by `ok === false`.
  const open = start ?? startPairing
  return scanFlow({
    host,
    interactive,
    addresses,
    openBrowser,
    env,
    timeoutMs,
    onWaiting,
    start: startPage,
    okReason: 'downloaded',
    toStatus: (reason) => PAIR_STATUS[reason] ?? 'expired',
    begin: async (address) => {
      const pairing = await open({ bytes, host: address, advertise: address, port: port ?? 0 })
      return { ...pairing, done: pairing.done, stop: async () => { pairing.stop() } }
    },
  })
}

/**
 * sensorFlow({ host, port, interactive, onWaiting, openBrowser, timeoutMs, addresses, log, env })
 * The same for `preview --sensor`: the handle's `ready` resolves with the startSensor result, which
 * preview hands to its game server. done resolves { ok: false, reason } when the listener ends
 * ('expired', 'locked', 'token expired', 'phone ended the session') or the person cancels; the page
 * status follows the phone: waiting, connected, expired.
 */
export async function sensorFlow({ host, port, interactive = false, onWaiting, openBrowser = true, timeoutMs, addresses, log = () => {}, env = process.env, start, startPage } = {}) {
  if (!interactive) refuseInCI(env, 'using a phone as the mat')
  const open = start ?? startSensor
  return scanFlow({
    host,
    interactive,
    addresses,
    openBrowser,
    env,
    timeoutMs,
    onWaiting,
    start: startPage,
    okReason: null,
    toStatus: () => 'expired',
    begin: async (address) => {
      const sensor = await open({ host: address, advertise: address, port: port ?? 0, log })
      return { ...sensor, stop: () => sensor.close() }
    },
  })
}

/**
 * dashboardFlow({ projectDir, keyFolder, openBrowser, env, start, opener }) starts the read-only
 * dashboard and opens it in the browser. Resolves to { url, address, opened, page, close }; the url holds
 * the page's private code, page is its watchPage.
 */
export async function dashboardFlow({ projectDir, keyFolder, openBrowser = true, env = process.env, start, opener } = {}) {
  const { startDashboard } = await import('../dashboard/server.js')
  const { openInBrowser } = await import('./open.js')
  const dashboard = await (start ?? startDashboard)({ projectDir, keyFolder })
  const opened = (await (opener ?? openInBrowser)(dashboard.url, { env, openBrowser })).opened === true
  return { url: dashboard.url, address: dashboard.address, opened, page: dashboard.page, close: () => dashboard.close() }
}
