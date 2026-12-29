// Makes a preview video out of clips of real play, as a script in the project says: which second of
// which clip is seen when, what is drawn over it, and what is heard. The script runs in the headless
// browser (video-cut-page.js), whose page loads the files of the project and nothing from a web address.
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { closeBrowser, holdings, launchBrowser, launchFinding } from './check.js'
import { readConfinedFile } from './confine.js'
import { makeFinding } from './findings.js'
import { MIME } from './spec.js'
import { fetchBytes, openVideoPage } from './video-check.js'
import { VIDEO_RULES } from './video-mp4.js'

const PAGE_SCRIPT = 'video-cut-page.js'
// A slow computer needs about half a second for a picture of a large clip.
const LIMIT_MS = 600000

/**
 * A page with video-cut-page.js on it as window.cut, for the project at projectDir: its files are
 * under the address that is returned with it. No page, file or script is loaded from another (openVideoPage).
 */
export async function openCutPage(browser, projectDir) {
  const page = await openVideoPage(browser)
  const files = new URL('/project/', page.url()).href
  await page.route(new URL(PAGE_SCRIPT, page.url()).href, async (route) => route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(PAGE_SCRIPT, import.meta.url)) }))
  await page.route(`${files}**`, async (route) => {
    const path = decodeURIComponent(route.request().url().slice(files.length))
    const body = await readConfinedFile(projectDir, join(projectDir, path))
    return body === null ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: MIME[extname(path).toLowerCase()] ?? 'application/octet-stream', body })
  })
  await page.evaluate(`import('/${PAGE_SCRIPT}').then((cut) => { window.cut = cut })`)
  return { page, addressOf: (path) => files + path.split(/[\\/]/).map(encodeURIComponent).join('/') }
}

/**
 * script: its path in the project. encoding: as for encodeVideo.
 * use(browser, made): what is done with the video before the browser is closed.
 * Returns { findings, made: { mp4, sound, bitrate, tries, quiet (see mixCut) } | null, used }.
 */
export async function cutVideo(projectDir, script, { encoding = {} } = {}, use = async () => null) {
  const { chromium } = await import('playwright-core')
  let browser
  try { browser = await launchBrowser(chromium, { args: ['--mute-audio'] }) } catch (error) { return { findings: [launchFinding(error)], made: null, used: null } }
  const held = await holdings(browser)
  let late = false
  const limit = setTimeout(() => { late = true; closeBrowser(browser, held).catch(() => {}) }, LIMIT_MS)
  const without = (code, message, extra) => ({ findings: [makeFinding(code, message, extra)], made: null, used: null })
  try {
    const { page, addressOf } = await openCutPage(browser, projectDir)
    const said = await page.evaluate(async ({ address, encoding }) => {
      try {
        const { mp4, ...rest } = await window.cut.makeCut(address, encoding)
        window.mp4 = mp4
        return rest
      } catch (error) { return { wrong: String(error?.message ?? error) } }
    }, { address: addressOf(script), encoding })
    if (said.wrong !== undefined) return without('E_VIDEO_CUT', said.wrong)
    if (said.noEncoder) return without('E_VIDEO_BROWSER', 'this browser cannot make an H.264 video')
    if (said.tooBig) return without('E_VIDEO_TOO_BIG', `the video is still ${said.tooBig} bytes with the fewest bits that were tried, over the ${VIDEO_RULES.bytes} a preview may be; it was not kept`, { next: 'Make it shorter, or choose clips in which less of the picture changes at once.' })
    const made = { ...said, mp4: await fetchBytes(page, 'mp4') }
    await page.context().close().catch(() => {})
    return { findings: [], made, used: await use(browser, made) }
  } catch (error) {
    return without('E_VIDEO_CUT', late ? `it was not done after ${LIMIT_MS / 60000} minutes` : `the page that draws it stopped: ${error.message.split('\n')[0]}`)
  } finally {
    clearTimeout(limit)
    await closeBrowser(browser, held)
  }
}
