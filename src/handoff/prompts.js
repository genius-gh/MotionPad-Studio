// Prompts for exportGame when no terminal is attached and an agent runs Studio: the summary
// confirmation is automatic, a passphrase is typed by the person in a local page, and the agent
// is never given what was typed.
//
// unattendedPrompts({ keyFolder, verify, openBrowser, timeoutMs, onWaiting, env, start })
//   -> { confirm, askPassphrase, confirmNoBackup, notices }
//   keyFolder    the author key folder: a typed passphrase is checked against it with loadAuthorKey
//                (the opened key is dropped at once; exportGame opens it again to sign)
//   verify       replaces that check: async (passphrase) => boolean (tests)
//   output       the output file as the page names it (the path inside the project), in place of the bare file name
//   onWaiting    ({ url, what: 'passphrase' | 'replace' }) called once the page is up, so the caller can tell
//                the agent where the person has to go
//   notices      strings pushed by the adapters, for the caller to report
//   page()       the handoff of the passphrase page while it is still open after the passphrase was
//                accepted (it shows "working"), else null; the caller moves it on with next() and
//                must close() it when the export failed
// Contract with exportGame: confirm is yes once, for the summary (with options.items, exportMany's
// list of summaries: the passphrase page lists them all); any later call (the key
// that opened was not the one shown) is refused. When the summary replaces an existing file the
// yes is the person's: a page shows the summary with a replace button, and the same page then
// asks for the passphrase if the key needs one. askPassphrase resolves with the passphrase the
// person typed and was verified, or throws an Error whose message starts with "cancelled" (the
// terminal prompt throws "cancelled" too); a timeout throws "timed out waiting for the person".
import { loadAuthorKey } from '../core/authorkey.js'
import { startHandoff } from './server.js'

/** How an agent's person backs the key up: on a page. The terminal command is for a person at a terminal only. */
export const BACKUP_ON_PAGE = 'Make one with: `mpstudio key backup` (or the key_backup tool), which opens a page where the person sets a backup passphrase and downloads the encrypted backup.'

const wrongPassphrase = (error) => error?.code === 'KEY_WRONG_PASSPHRASE'

export function unattendedPrompts({ keyFolder, verify, output, openBrowser = true, timeoutMs, onWaiting, env = process.env, start = startHandoff } = {}) {
  const notices = []
  let summary = {}
  let items = null
  let page = null
  // The replace page, answered and waiting for what comes next (the passphrase, or the end).
  let confirmed = null
  let confirmCalls = 0
  const leftPage = (result) => {
    if (result.outcome === 'timeout') return Object.assign(new Error('timed out waiting for the person'), { code: 'HANDOFF_TIMEOUT' })
    return Object.assign(new Error(result.reason === 'too-many-attempts' ? 'cancelled: too many wrong passphrases' : 'cancelled'), { code: 'HANDOFF_CANCELLED' })
  }

  const check = verify ?? (async (passphrase) => {
    if (keyFolder === undefined) throw new Error('unattendedPrompts needs keyFolder or verify to check a passphrase')
    try {
      await loadAuthorKey(keyFolder, { passphrase })
      return true
    } catch (error) {
      if (wrongPassphrase(error)) return false
      throw error
    }
  })

  return {
    notices,
    page: () => page,
    async confirm(lines, options = {}) {
      confirmCalls++
      if (confirmCalls === 1) {
        summary = { ...(options?.summary ?? {}), ...(output ? { output } : {}) }
        if (Array.isArray(options?.items)) items = options.items
        if (!options?.replace) return true
        const handoff = await start({ model: { kind: 'confirm', summary: { ...summary, replacing: true } }, openBrowser, continues: true, timeoutMs, env })
        onWaiting?.({ url: handoff.url, what: 'replace', opened: handoff.opened })
        const result = await handoff.done
        if (result.outcome !== 'answered') {
          await handoff.close()
          throw leftPage(result)
        }
        page = confirmed = handoff
        return true
      }
      notices.push('Signing stopped: the key that opened was not the one shown in the summary.')
      return false
    },
    async confirmNoBackup(lines) {
      // The lines are the terminal prompt's; its backup command needs a terminal, so the page one replaces it.
      for (const line of Array.isArray(lines) ? lines : []) if (!/key export/.test(String(line))) notices.push(String(line))
      notices.push(BACKUP_ON_PAGE)
      return true
    },
    async askPassphrase() {
      let typed
      const verifyTyped = async (passphrase) => {
        const ok = await check(passphrase)
        typed = ok ? passphrase : undefined
        return ok
      }
      let handoff
      if (confirmed) {
        handoff = confirmed
        confirmed = null
        page = null
        handoff.next({ kind: 'passphrase', summary, ...(items ? { items } : {}) }, { verify: verifyTyped })
      } else {
        if (page) { await page.close(); page = null }
        handoff = await start({ model: { kind: 'passphrase', summary, ...(items ? { items } : {}) }, verify: verifyTyped, openBrowser, continues: true, timeoutMs, env })
        onWaiting?.({ url: handoff.url, what: 'passphrase', opened: handoff.opened })
      }
      try {
        const result = await handoff.done
        if (result.outcome === 'answered' && typeof typed === 'string') {
          page = handoff
          return typed
        }
        throw leftPage(result)
      } finally {
        typed = undefined
        if (page !== handoff) await handoff.close()
      }
    },
  }
}
