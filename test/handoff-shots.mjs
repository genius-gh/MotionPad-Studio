// Not a test. Renders the handoff pages with example models and saves PNGs:
//   node test/handoff-shots.mjs <output folder>
// 1280 wide in the light scheme and 390 wide in the dark one, in English and zh-TW.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { startHandoff } from '../src/handoff/server.js'

const out = resolve(process.argv[2] ?? '')
if (!process.argv[2]) { console.error('usage: node test/handoff-shots.mjs <output folder>'); process.exit(2) }
mkdirSync(out, { recursive: true })

const MODELS = {
  scan: { kind: 'scan', status: 'waiting', url: 'http://192.0.2.10:48213/p/Qm9ndXNDb2RlRXhhbXBsZQ#sha256=0123456789abcdef', code: 'QM9N-DUSC', addresses: ['192.0.2.10', '198.51.100.7'] },
  passphrase: { kind: 'passphrase', summary: { title: 'Space Stomp', id: 'space-stomp', version: '1.2.0', files: 14, sizeBytes: 3577000, output: 'space-stomp.mpsg', keyFingerprint: '3f2a-91bc-07de-5a41', cover: 'cover.png', tags: ['coop', 'family'], notes: [] } },
  done: { kind: 'done', file: 'space-stomp.mpsg', sizeBytes: 1887000, canPair: true },
  'passphrase-many': { kind: 'passphrase', summary: {}, items: [
    { title: 'Space Stomp', id: 'space-stomp', version: '1.2.0', files: 14, sizeBytes: 3577000, output: 'space-stomp.mpsg', keyFingerprint: '3f2a 91bc 07de 5a41', tags: ['coop'], notes: [] },
    { title: 'Lava Steps', id: 'lava-steps', version: '0.4.1', files: 22, sizeBytes: 5120000, output: 'lava-steps.mpsg', keyFingerprint: '3f2a 91bc 07de 5a41', tags: [], notes: ['last export: version 0.4.0 on 2026-12-01'] },
  ] },
  'done-keys': { kind: 'done', file: 'space-stomp.mpsg', sizeBytes: 1887000, keyActions: ['protect', 'backup'] },
  'done-many': { kind: 'done', file: '', files: [{ file: 'space-stomp.mpsg', sizeBytes: 1887000 }, { file: 'lava-steps.mpsg', sizeBytes: 2400000 }] },
}
const VARIANTS = [{ scheme: 'light', width: 1280, height: 900 }, { scheme: 'dark', width: 390, height: 844 }]
const LOCALES = [{ tag: 'en', locale: 'en-US' }, { tag: 'zh-TW', locale: 'zh-TW' }]

const { chromium } = await import('playwright-core')
const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
try {
  for (const [name, model] of Object.entries(MODELS)) {
    const handoff = await startHandoff({ model, verify: async () => false, openBrowser: false })
    for (const { tag, locale } of LOCALES) {
      for (const { scheme, width, height } of VARIANTS) {
        const context = await browser.newContext({ locale, colorScheme: scheme, viewport: { width, height } })
        const page = await context.newPage()
        await page.goto(handoff.url)
        await page.waitForSelector(name.startsWith('passphrase') ? 'input[type=password]' : name === 'scan' ? 'svg.qr path' : '.card')
        const file = join(out, `${name}-${tag}-${scheme}-${width}.png`)
        await page.screenshot({ path: file, fullPage: true })
        console.log(file)
        await context.close()
      }
    }
    await handoff.close()
  }
} finally {
  await browser.close()
}
