// The author key operations an agent can start and a person finishes on a local page: add or change
// the passphrase, remove it, back the key up (a browser download), restore it from a backup and
// replace it with a new key. Passphrases, the key and the backup bytes go between the page and this
// process only; the result names the task and public facts (fingerprint, protected, backed up).
// Rules: studio.md "金鑰管理改在頁面" in the internal decisions; docs/keys.md for the file formats.
import { authorKeyState, createAuthorKey, keyDir, openKeyText, protectAuthorKey, recordAuthorKeyBackup, restoreAuthorKey, sealAuthorKeyBackup, unprotectAuthorKey } from '../core/authorkey.js'
import { fingerprint, rawPublicKey } from '../core/keys.js'
import { checkPassphrase } from '../core/keyvault.js'
import { sanitizeText } from '../core/findings.js'
import { keyReplacedNotice as keyReplacedText, pageNote } from './flows.js'
import { refuseInCI, startHandoff } from './server.js'

export const KEY_TASKS = Object.freeze(['protect', 'unprotect', 'backup', 'restore', 'replace'])

const KEY_CHANGED = 'the key changed while this was running; nothing was replaced'
const first4 = (print) => String(print ?? '').replace(/ /g, '').slice(0, 4)
const typedMatches = (typed, print) => typeof typed === 'string' && print !== null && typed.replace(/\s/g, '').toLowerCase() === first4(print)
export const backupFileName = (print) => `motionpad-key-${first4(print)}.mpkey`

/** The word the page shows for a passphrase pair that cannot be used, or null. */
function newPassphraseProblem(next, again, { optional = false } = {}) {
  if (!next && !again && optional) return null
  if (!next) return 'empty'
  if (next !== again) return 'mismatch'
  try { checkPassphrase(next) } catch { return 'short' }
  return null
}

/**
 * keyPageFlow({ task, keyFolder, openBrowser, timeoutMs, env, start, onWaiting })
 * Checks what can be checked before a person is asked, then opens the page for `task`.
 * Resolves to { ok: false, reason: 'stopped' | 'blocked', message } when no page was needed (no key,
 * no passphrase to remove, no recorded backup before a replace), else to a handle
 *   { url, opened, done: Promise<result>, close() }
 * result: { ok: true, task, fingerprint, ... public facts, notices } or
 *         { ok: false, reason: 'cancelled' | 'timeout' | 'blocked' | 'stopped', message }.
 * onWaiting({ what: 'key-<task>', url, opened, page }) is called once the page is up.
 */
export async function keyPageFlow({ task, keyFolder, openBrowser = true, timeoutMs, env = process.env, start = startHandoff, onWaiting } = {}) {
  if (!KEY_TASKS.includes(task)) throw new Error(`task must be one of ${KEY_TASKS.join(', ')}`)
  refuseInCI(env, `the key page (${task})`)
  const folder = keyDir(keyFolder)
  const mask = (text) => sanitizeText(String(text).split(folder).join('<key folder>'), [])
  const noted = (changed) => [...(changed?.warnings ?? []), ...(changed?.recordFailed ? [changed.recordFailed] : [])].map((n) => mask(`warning: ${n}`))
  const stop = (reason, message) => ({ ok: false, reason, message })
  const st = await authorKeyState(folder)

  if (task !== 'restore') {
    if (!st.present) return stop('stopped', task === 'replace' ? 'there is no author key to replace; keygen creates one' : 'there is no author key yet; export or keygen creates one')
    if (!st.readable) return stop('stopped', 'the stored author key cannot be read (damaged or not an mpstudio key); restore it from a backup with key import, or replace it with mpstudio keygen --force in a terminal')
  }
  if (task === 'unprotect' && !st.protected) return stop('stopped', 'the key has no passphrase')
  if (task === 'replace' && !st.backedUp) return stop('blocked', `the author key (fingerprint ${st.fingerprint}) has no recorded backup, so it is not replaced: back it up first (mpstudio key backup, or the key_backup tool), then replace it`)

  // Restore keeps the opened backup between its two steps; it is dropped when the page ends.
  let held = null
  // A backup that was sent to the browser, waiting for the person to say it was saved.
  let sent = null
  const same = async () => (await authorKeyState(folder)).fingerprint === st.fingerprint
  const failure = (error) => {
    if (error?.code === 'KEY_WRONG_PASSPHRASE') return { ok: false, error: 'wrong', attempt: true }
    if (error?.code === 'KEY_PASSPHRASE_SHORT') return { ok: false, error: 'short' }
    if (error?.message === KEY_CHANGED) return { ok: false, error: 'changed' }
    return { ok: false, error: 'failed' }
  }

  const submit = {
    async protect(f) {
      if (st.protected && !f.current) return { ok: false, error: 'empty' }
      const problem = newPassphraseProblem(f.next, f.again)
      if (problem) return { ok: false, error: problem }
      if (!(await same())) return { ok: false, error: 'changed' }
      let changed
      try { changed = await protectAuthorKey(folder, { passphrase: f.next, currentPassphrase: st.protected ? f.current : undefined }) } catch (error) { return failure(error) }
      const notices = noted(changed)
      return { ok: true, final: { model: { task, step: 'done', fingerprint: st.fingerprint, protected: true, recordFailed: Boolean(changed.recordFailed) }, result: { ok: true, task, fingerprint: st.fingerprint, protected: true, notices } } }
    },
    async unprotect(f) {
      if (!f.current) return { ok: false, error: 'empty' }
      if (f.acknowledge !== true) return { ok: false, error: 'acknowledge' }
      if (!(await same())) return { ok: false, error: 'changed' }
      let changed
      try { changed = await unprotectAuthorKey(folder, { passphrase: f.current }) } catch (error) { return failure(error) }
      return { ok: true, final: { model: { task, step: 'done', fingerprint: st.fingerprint, protected: false }, result: { ok: true, task, fingerprint: st.fingerprint, protected: false, notices: noted(changed) } } }
    },
    async backup(f) {
      if (sent) {
        // Only the person knows whether the browser saved the file (a Save dialog can be cancelled), and
        // a recorded backup is what lets a replace go ahead: it is recorded on their word, not on the send.
        if (f.saved !== true) return { ok: false, error: 'failed' }
        let recorded
        try { recorded = await recordAuthorKeyBackup(folder, sent.fingerprint) } catch { recorded = { recordFailed: 'the backup was saved, but its status record could not be written, so status still says "never backed up"' } }
        const at = recorded.recordFailed ? null : (await authorKeyState(folder)).backupAt
        return { ok: true, final: { model: { task, step: 'done', fingerprint: sent.fingerprint, backupAt: at, fileName: sent.name, recordFailed: Boolean(recorded.recordFailed) }, result: { ok: true, task, fingerprint: sent.fingerprint, backedUp: !recorded.recordFailed, at, notices: noted(recorded) } } }
      }
      if (st.protected && !f.current) return { ok: false, error: 'empty' }
      const problem = newPassphraseProblem(f.backup, f.again)
      if (problem) return { ok: false, error: problem }
      let sealed
      try { sealed = await sealAuthorKeyBackup(folder, { passphrase: st.protected ? f.current : undefined, backupPassphrase: f.backup }) } catch (error) { return failure(error) }
      if (sealed.fingerprint !== st.fingerprint) return { ok: false, error: 'changed' }
      const name = backupFileName(sealed.fingerprint)
      return {
        ok: true,
        download: {
          name,
          bytes: Buffer.from(sealed.text, 'utf8'),
          served: async () => {
            sent = { fingerprint: sealed.fingerprint, name }
            return { model: { task, step: 'confirm', fingerprint: sealed.fingerprint, fileName: name } }
          },
        },
      }
    },
    async restore(f) {
      if (held === null) {
        let opened
        try { opened = await openKeyText(f.file ?? '', { backupPassphrase: f.backup || undefined }) } catch { return { ok: false, error: 'unreadable', attempt: true } }
        const incoming = fingerprint(rawPublicKey(opened.key))
        const now = await authorKeyState(folder)
        if (now.fingerprint === incoming) {
          return { ok: true, final: { model: { task, step: 'done', fingerprint: incoming, same: true }, result: { ok: true, task, changed: false, fingerprint: incoming, notices: ['the backup holds the key that is already stored; nothing was changed'] } } }
        }
        if (now.readable && !now.backedUp) {
          return { ok: true, final: { model: { task, step: 'blocked', fingerprint: now.fingerprint, incoming }, result: { ok: false, reason: 'blocked', message: `the stored author key (fingerprint ${now.fingerprint}) has no recorded backup, so it is not replaced by the one in the file: back it up first (mpstudio key backup, or the key_backup tool), then restore` } } }
        }
        held = { key: opened.key, plaintext: opened.plaintext, incoming, replacing: now.fingerprint, confirmWith: now.readable ? 'current' : now.present ? 'incoming' : null }
        return { ok: true, model: { task, step: 'confirm', fingerprint: now.fingerprint, incoming, plaintext: held.plaintext, confirmWith: held.confirmWith } }
      }
      if (held.confirmWith && !typedMatches(f.confirm, held.confirmWith === 'current' ? held.replacing : held.incoming)) return { ok: false, error: 'confirm' }
      const problem = newPassphraseProblem(f.next, f.again, { optional: true })
      if (problem) return { ok: false, error: problem }
      let changed
      try { changed = await restoreAuthorKey(folder, held.key, { plaintext: held.plaintext, passphrase: f.next || undefined, replacing: held.replacing }) } catch (error) { return failure(error) }
      const notices = [...(held.plaintext ? ['the restored file was an old unencrypted key file: it is not counted as a backup; make an encrypted backup now (mpstudio key backup) and delete the old file'] : []), ...noted(changed)]
      const done = { ok: true, final: { model: { task, step: 'done', fingerprint: held.incoming, plaintext: held.plaintext, protected: Boolean(f.next) }, result: { ok: true, task, changed: true, fingerprint: held.incoming, replaced: held.replacing, protected: Boolean(f.next), plaintext: held.plaintext, notices } } }
      held = null
      return done
    },
    async replace(f) {
      const now = await authorKeyState(folder)
      if (now.fingerprint !== st.fingerprint) return { ok: false, error: 'changed' }
      if (!now.backedUp) return { ok: true, final: { model: { task, step: 'blocked', fingerprint: now.fingerprint }, result: { ok: false, reason: 'blocked', message: 'the author key has no recorded backup any more, so it is not replaced: back it up first' } } }
      if (!typedMatches(f.confirm, now.fingerprint)) return { ok: false, error: 'confirm' }
      const problem = newPassphraseProblem(f.next, f.again, { optional: true })
      if (problem) return { ok: false, error: problem }
      let made
      try { made = await createAuthorKey(folder, { force: true, passphrase: f.next || undefined, expect: now.fingerprint }) } catch (error) { return failure(error) }
      const print = fingerprint(rawPublicKey(made.key))
      return { ok: true, final: { model: { task, step: 'done', fingerprint: print, protected: Boolean(f.next) }, result: { ok: true, task, fingerprint: print, replaced: now.fingerprint, protected: Boolean(f.next), notices: noted(made) } } }
    },
  }[task]

  const model = { task, step: 'form', fingerprint: st.fingerprint, protected: st.protected, backupAt: st.backupAt }
  const page = await start({ model: { kind: 'key', ...model }, submit, openBrowser, timeoutMs, env })
  onWaiting?.({ what: `key-${task}`, url: page.url, opened: page.opened, page: page.page })
  const done = page.done.then((r) => {
    const unsaid = sent ? '; the backup file was sent to the browser, but the person did not confirm it was saved, so no backup is recorded' : ''
    held = null
    sent = null
    if (r.outcome === 'answered' && r.result) return r.result
    if (r.outcome === 'timeout') return stop('timeout', `nobody answered the page in time; nothing was changed${unsaid}${pageNote(page.page?.state)}`)
    if (r.outcome === 'cancelled') return stop('cancelled', `${r.reason === 'too-many-attempts' ? 'cancelled after too many wrong tries' : 'cancelled by the person'}; nothing was changed${unsaid}`)
    return stop('stopped', `the page was closed; nothing was changed${unsaid}`)
  })
  return { url: page.url, opened: page.opened, done, close: () => page.close() }
}

/** The lines that report a key page's result, for a terminal or an agent: public facts only. */
export function keyResultLines(r) {
  if (!r.ok) return [`${r.reason === 'blocked' ? 'blocked' : r.reason}: ${r.message}`]
  const lines = []
  if (r.task === 'protect') lines.push('the key is now protected by the new passphrase; it is asked on a page whenever the key signs, and a forgotten passphrase cannot be recovered')
  if (r.task === 'unprotect') lines.push('the passphrase is removed; any program running as this user can now sign with the key')
  if (r.task === 'backup') lines.push(r.backedUp ? `backed up: the person confirmed on the page that they saved the encrypted backup their browser downloaded (recorded ${r.at}); Studio does not know where it was saved, and the backup passphrase stays with the person` : 'the person confirmed saving the encrypted backup, but it could not be recorded as a backup')
  if (r.task === 'restore') lines.push(r.changed ? `restored the author key from the backup${r.replaced ? ` (it replaced the key ${r.replaced})` : ''}; ${r.protected ? 'it is protected by the passphrase the person chose' : 'it has no passphrase'}` : 'the backup holds the key that is already stored; nothing was changed')
  if (r.task === 'replace') lines.push(`the author key was replaced (the old key was ${r.replaced}); ${r.protected ? 'the new key is protected by the passphrase the person chose' : 'the new key has no passphrase'}`, keyReplacedText(r.fingerprint))
  lines.push(`fingerprint: ${r.fingerprint}`)
  for (const n of r.notices ?? []) if (!lines.includes(n)) lines.push(`notice: ${n}`)
  return lines
}
