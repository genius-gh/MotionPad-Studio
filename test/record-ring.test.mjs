// The parts of the preview's recording page that need no browser: what it remembers, what it says in
// four languages, and the routes that serve it and take its video.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { CODES } from '../src/core/findings.js'
import { SECURITY_HEADERS } from '../src/core/spec.js'
import { RECORD_ROUTE, VIDEO_ROUTE } from '../src/core/server.js'
import { VIDEO_RULES } from '../src/core/video-mp4.js'
import { startPreview } from '../src/core/workflow.js'
import { createRing, cut } from '../src/web/record-ring.js'
import { WORDS } from '../src/web/record-words.js'
import { playGame } from './video-games.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-ring-${name}-`))
const closers = []
after(async () => { for (const close of closers) await close() })
const preview = async (dir) => {
  const log = []
  const started = await startPreview(dir, { stateFolder: temp('state'), log: (line) => log.push(line) })
  closers.push(() => started.served.close())
  return { ...started, log }
}

test('it goes back so many milliseconds and keeps the one that was on the screen then', () => {
  const ring = createRing({ ms: 1000, bytes: 1e9 })
  for (let at = 0; at <= 5000; at += 100) ring.add({ at, size: 10 })
  assert.deepEqual([ring.from, ring.items.length, ring.bytes], [4000, 11, 110])
  // A picture that stands still for long: the last one before the time is still the one that is seen.
  ring.add({ at: 9000, size: 10 })
  assert.deepEqual(ring.items.map(i => i.at), [5000, 9000])
  ring.clear()
  assert.deepEqual([ring.from, ring.items.length, ring.bytes], [null, 0, 0])
})

test('it never holds more bytes than it may, whatever the time is', () => {
  const ring = createRing({ ms: 1e9, bytes: 1000 })
  let most = 0
  for (let at = 0; at < 500; at++) { ring.add({ at, size: 1 + ((at * 37) % 90) }); most = Math.max(most, ring.bytes) }
  assert.ok(most <= 1000, `${most}`)
  assert.equal(ring.bytes, ring.items.reduce((n, i) => n + i.size, 0))
  assert.equal(ring.items.at(-1).at, 499)
})

test('a video ends when the button is pressed and begins so many seconds before', () => {
  const pictures = [-5, 0, 40, 9990, 10010].map(at => ({ at: 50000 + at, blob: `p${at}`, size: 1 }))
  const { frames, sounds, seconds } = cut({ pictures, sounds: [{ at: 49000, rate: 48000, channels: ['l', 'r'] }], until: 60000, seconds: 10 })
  assert.deepEqual(frames, [{ at: -0.005, picture: 'p-5' }, { at: 0, picture: 'p0' }, { at: 0.04, picture: 'p40' }, { at: 9.99, picture: 'p9990' }])
  assert.deepEqual([sounds, seconds], [[{ at: -1, rate: 48000, channels: ['l', 'r'] }], 10])
})

test('the page says the same in each of the four languages of the catalogue', () => {
  assert.deepEqual(Object.keys(WORDS), ['en', 'zh-Hant', 'zh-Hans', 'ja'])
  const shape = (words) => Object.entries(words).map(([name, text]) => (typeof text === 'string' ? [name, (text.match(/\{\w+\}/g) ?? []).sort()] : [name, shape(text)]))
  for (const [language, words] of Object.entries(WORDS)) {
    assert.deepEqual(shape(words), shape(WORDS.en), language)
    for (const text of [...Object.values(words), ...Object.values(words.why), ...Object.values(words.trouble)]) assert.ok(typeof text !== 'string' || text.trim() !== '', language)
    for (const code of Object.keys(words.why)) assert.ok(CODES[code], code)
  }
  assert.ok(!JSON.stringify(WORDS['zh-Hans']).match(/[錄影這個遊戲檔會]/), 'traditional characters among the simplified ones')
  assert.ok(!JSON.stringify(WORDS['zh-Hant']).match(/[录这个游戏视频会]/), 'simplified characters among the traditional ones')
})

test('every address of a project has the page around the same game; a bare folder has none', async () => {
  const dir = playGame()
  const { served, addresses } = await preview(dir)
  assert.deepEqual(addresses.map(a => a.record), [`${served.origin}${RECORD_ROUTE}`])
  const page = await fetch(addresses[0].record)
  const html = await page.text()
  assert.match(html, /<iframe [^>]*data-entry="\/index\.html"/)
  assert.doesNotMatch(html, /%ENTRY%/)
  // The page is Studio's own and may ask for the picture of its tab; the game's page may not, as in an app.
  assert.match(page.headers.get('permissions-policy'), /display-capture=\(self\)/)
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const game = await fetch(addresses[0].url)
  for (const name of ['permissions-policy', 'content-security-policy']) assert.equal(game.headers.get(name), Object.entries(SECURITY_HEADERS).find(([k]) => k.toLowerCase() === name)[1])
  const bare = await preview(join(dir, 'dist'))
  assert.equal(bare.addresses[0].record, undefined)
  for (const path of [RECORD_ROUTE, '/__motionpad/web/record-page.js']) assert.equal((await fetch(`${bare.served.origin}${path}`)).status, 404)
  assert.equal((await fetch(`${bare.served.origin}${VIDEO_ROUTE}`, { method: 'POST', headers: { Origin: bare.served.origin, 'Content-Type': 'video/mp4' }, body: 'x' })).status, 405)
})

test('only the preview\'s own page can leave a video, only an MP4 of the size a preview may have, and only under its one name', async () => {
  const dir = playGame()
  const { served, log } = await preview(dir)
  const { host } = new URL(served.origin)
  const post = (headers, body, path = VIDEO_ROUTE) => new Promise((ok, fail) => {
    const r = request(`${served.origin}${path}`, { method: 'POST', headers: { Host: host, Origin: served.origin, 'Content-Type': 'video/mp4', ...headers } }, (res) => { let text = ''; res.on('data', d => { text += d }).on('end', () => ok({ status: res.statusCode, text })) })
    r.on('error', fail)
    r.end(body)
  })
  const video = join(dir, 'preview-video.mp4')
  const mine = Buffer.from('the one I had')
  writeFileSync(video, mine)
  const refused = [
    [{ Origin: 'https://elsewhere.example' }, 403],
    [{ Origin: `http://127.0.0.1:1` }, 403],
    [{ Host: 'elsewhere.example' }, 403],
    [{ 'Sec-Fetch-Site': 'cross-site' }, 403],
    [{ 'Sec-Fetch-Site': 'same-site' }, 403],
    [{ 'Content-Type': 'application/json' }, 415],
    [{ 'Content-Type': 'text/plain' }, 415],
  ]
  for (const [headers, status] of refused) assert.equal((await post(headers, 'x')).status, status, JSON.stringify(headers))
  const tooMuch = Buffer.alloc(VIDEO_RULES.bytes + 1)
  assert.equal((await post({ 'Content-Length': tooMuch.length }, tooMuch).catch(() => ({ status: 413 }))).status, 413)
  assert.equal((await post({ 'Transfer-Encoding': 'chunked' }, tooMuch).catch(() => ({ status: 413 }))).status, 413)
  // Within the size but no video: judged, said, and not kept.
  const before = readdirSync(dir)
  const bad = await post({}, 'no video', `${VIDEO_ROUTE}?steps=3&changed=1&file=../else.mp4`)
  assert.equal(bad.status, 200)
  const answer = JSON.parse(bad.text)
  assert.deepEqual([answer.kept, answer.file, answer.findings.map(f => f.code)], [false, null, ['E_VIDEO_FILE']])
  assert.deepEqual([readFileSync(video), readdirSync(dir).filter(n => n !== '.mpstudio')], [mine, before.filter(n => n !== '.mpstudio')])
  assert.ok(!existsSync(join(dir, '..', 'else.mp4')))
  assert.deepEqual(log.filter(l => l.startsWith('video:')), ['video: one from the preview was not kept (E_VIDEO_FILE)'])
})
