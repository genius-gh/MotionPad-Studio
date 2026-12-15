// Opens an address in the person's default browser. It never throws: a missing opener only means
// the person has to open the address by hand, and the result says so.
import { spawn } from 'node:child_process'
import { win32 } from 'node:path'

// The address is passed as one argument, never joined into a shell string.
const SAFE_URL = /^https?:\/\/[A-Za-z0-9.:[\]-]+\/[A-Za-z0-9._~:/?#=&%-]*$/

// rundll32 takes the address as its own argument and runs no shell, so `&` and `%` in it mean nothing
// special. It is named by its full path because Windows looks in the current folder first for a bare name.
const windowsOpener = (url, env) => [win32.join(env.SystemRoot ?? env.windir ?? 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]]

const OPENERS = {
  darwin: (url) => ['open', [url]],
  win32: windowsOpener,
}

const START_CAP_MS = 1500

/**
 * openInBrowser(url, { env, openBrowser, platform, spawnFn }) -> Promise<{ opened: boolean, reason? }>.
 * Does nothing when MPSTUDIO_NO_OPEN is set to any non-empty value or openBrowser is false.
 * `opened` is true only once the opener program has started: a program that is not there reports
 * `opened: false`, so the caller gives the address to the person instead.
 */
export function openInBrowser(url, { env = process.env, openBrowser = true, platform = process.platform, spawnFn = spawn } = {}) {
  if (openBrowser === false) return Promise.resolve({ opened: false, reason: 'openBrowser is false' })
  if (env.MPSTUDIO_NO_OPEN) return Promise.resolve({ opened: false, reason: 'MPSTUDIO_NO_OPEN is set' })
  if (typeof url !== 'string' || !SAFE_URL.test(url)) return Promise.resolve({ opened: false, reason: 'not a plain web address' })
  const [command, args] = (OPENERS[platform] ?? ((u) => ['xdg-open', [u]]))(url, env)
  return new Promise((settle) => {
    let child
    let timer
    const end = (result) => { clearTimeout(timer); settle(result) }
    try {
      child = spawnFn(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
    } catch (error) {
      return end({ opened: false, reason: `the opener could not be started (${error.code ?? 'error'})` })
    }
    child.on?.('error', (error) => end({ opened: false, reason: `the opener could not be started (${error?.code ?? 'error'})` }))
    child.once?.('spawn', () => { child.unref?.(); end({ opened: true }) })
    if (typeof child.once !== 'function') end({ opened: true })
    timer = setTimeout(() => end({ opened: false, reason: 'the opener did not start in time' }), START_CAP_MS)
    timer.unref?.()
  })
}
