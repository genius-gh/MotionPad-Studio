// Draws the cover with the game's own three.js view (tools/cover-scene.js) in headless Chrome at
// 3840 x 2160 and saves it scaled to 1920 x 1080 as WebP, where game.json's "cover" points.
//
// Usage: node tools/cover.mjs [--out public/cover.webp] [--png preview.png] [--quality 0.94]
//          [--set '{"eye":[6,1,2],"fov":40}'] (any field of COVER in tools/cover-scene.js, to try a framing)
// Needs Chrome (MPSTUDIO_BROWSER or a normal install), like tools/shots.mjs.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { chromium } from '../../../node_modules/playwright-core/index.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const esbuild = createRequire(import.meta.url)('../../../node_modules/esbuild-wasm')
const argv = process.argv.slice(2)
const flag = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback }
const out = resolve(flag('out', join(ROOT, 'public', 'cover.webp')))
const png = flag('png', null)
const quality = Number(flag('quality', 0.94))
const override = JSON.parse(flag('set', '{}'))

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "WaterUI"; src: url("ui.woff2") format("woff2"); font-weight: 800; }
html, body { margin: 0; background: #000; } canvas { display: block; }
</style></head><body><canvas id="view" width="3840" height="2160"></canvas><script type="module" src="cover.js"></script></body></html>`
const ENTRY = `import { drawCover } from ${JSON.stringify(join(ROOT, 'tools', 'cover-scene.js'))}
window.__cover = async (override) => { const { canvas, state } = await drawCover(override); document.body.replaceChildren(canvas); return state }`

const dir = await mkdtemp(join(tmpdir(), 'water-slide-cover-'))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2' }
let server = null
let browser = null
try {
  await esbuild.build({ stdin: { contents: ENTRY, resolveDir: ROOT, loader: 'js' }, bundle: true, format: 'esm', target: 'es2022', outfile: join(dir, 'cover.js'), logLevel: 'silent' })
  await writeFile(join(dir, 'index.html'), PAGE)
  await writeFile(join(dir, 'ui.woff2'), await readFile(join(ROOT, 'public', 'fonts', 'ui.woff2')))
  server = createServer(async (req, res) => {
    const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html'
    try {
      const body = await readFile(join(dir, name.replace(/[^\w.-]/g, '')))
      res.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream' }).end(body)
    } catch { res.writeHead(404).end() }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const executable = process.env.MPSTUDIO_BROWSER
  browser = await chromium.launch({ ...(executable ? { executablePath: executable } : { channel: 'chrome' }), headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const state = await page.evaluate((o) => window.__cover(o), override)
  if (errors.length) throw new Error(errors.join('\n'))
  const encode = (type, q) => page.evaluate(([t, v]) => document.querySelector('canvas').toDataURL(t, v), [type, q])
  const bytes = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
  const webp = bytes(await encode('image/webp', quality))
  await writeFile(out, webp)
  if (png) await writeFile(resolve(png), bytes(await encode('image/png')))
  console.log(`${out} ${Math.round(webp.length / 1024)} KB, the run stopped at ${JSON.stringify(state)}`)
} finally {
  await browser?.close()
  server?.close()
  await rm(dir, { recursive: true, force: true })
}
