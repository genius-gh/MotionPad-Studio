// The whole-session sound run against games that play sound in every way we know of. The sound must
// really play: these need a browser.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { closeBrowser, holdings, launchBrowser, playtest } from '../src/core/check.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { TAKEN, soundScript } from '../src/core/session-recorder.js'
import { PROBES, STEPS } from './fixtures/session-sound/probes.mjs'
import { chrome, cleanProject } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

async function listen({ js }) {
  const dir = cleanProject({ extraJs: js })
  const manifest = () => Buffer.from('{"assets":{"groups":{"boot":[]}}}')
  const served = await startGameServer({ source: folderSource(join(dir, 'dist')), manifest, entry: 'index.html' })
  try {
    return await playtest(served, { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-ss-')), sessionAudio: true, shots: STEPS, timeoutMs: 90000 })
  } finally {
    await served.close()
  }
}

// Chrome on Windows now and then cannot take a picture, and the session stops before its sound is
// measured: that says nothing about the sound. Anything else that stops a session may be the recorder.
const noPicture = (r) => r.findings.some(f => f.code === 'E_PLAYTEST_STOPPED' && f.message.startsWith('playtest stopped: page.screenshot: '))

// Four browsers at a time: quicker, and a machine that has other things to do. A session without its
// picture is played again, twice at most.
async function results(probes, play = listen) {
  const waiting = [...probes]
  const out = new Map()
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let p; (p = waiting.shift());) {
      for (let i = 0; i < 3; i++) {
        out.set(p.name, await play(p))
        if (!noPicture(out.get(p.name))) break
      }
    }
  }))
  return out
}
const seen = (r) => JSON.stringify({ session: r.session, errors: r.errors })

test('a session is played again when the browser could not take its picture, and for nothing else', async () => {
  const played = async (message) => {
    let times = 0
    await results([{ name: 'p' }], async () => { times++; return { findings: message ? [{ code: 'E_PLAYTEST_STOPPED', message }] : [] } })
    return times
  }
  assert.equal(await played('playtest stopped: page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot'), 3)
  assert.equal(await played('playtest stopped: page.evaluate: Error: a fault of the recorder'), 1)
  assert.equal(await played(null), 1)
})

test('sound over the limit is refused, whatever way it reaches the speaker', { skip }, async () => {
  const over = PROBES.filter(p => p.kind === 'over')
  const all = await results(over)
  const passed = over.filter(({ name, error }) => {
    const r = all.get(name)
    // Any other error refuses the sound as well, whatever it is, so it says nothing here.
    return r.findings.some(f => f.code === 'E_SHOTS_STEP') || r.session.some(s => s.error && !error?.test(s.error)) || r.session.every(s => s.ok)
  })
  assert.deepEqual(passed.map(p => `${p.name}: ${seen(all.get(p.name))}`), [])
})

test('sound within the limit passes, through stalls and closed contexts', { skip }, async () => {
  const clean = PROBES.filter(p => p.kind === 'clean')
  const all = await results(clean)
  const refused = clean.filter(({ name }) => {
    const r = all.get(name)
    return r.errors.length > 0 || r.session.length === 0 || r.session.some(s => !s.ok || s.silent)
  })
  assert.deepEqual(refused.map(p => `${p.name}: ${seen(all.get(p.name))}`), [])
})

test('sound that cannot be judged is an error that says why', { skip }, async () => {
  const lost = PROBES.filter(p => p.kind === 'lost')
  const all = await results(lost)
  for (const { name, error } of lost) {
    const { session } = all.get(name)
    assert.equal(session.length, 1, name)
    assert.match(session[0].error ?? 'none', error, name)
  }
})

/** use(page): a page with the sound check's script; `measure` stands for the measure, and `first` runs before it. */
async function withPage({ html = '', measure, first = [] }, use) {
  const server = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(`<!doctype html><title>s</title>${html}`) }).listen(0, '127.0.0.1')
  await new Promise(r => server.on('listening', r))
  const { chromium } = await import('playwright-core')
  const browser = await launchBrowser(chromium)
  const held = await holdings(browser)
  try {
    const context = await browser.newContext()
    for (const script of [...first, soundScript(90, measure)]) await context.addInitScript(script)
    const page = await context.newPage()
    await use(page, () => page.goto(`http://127.0.0.1:${server.address().port}/`))
  } finally {
    await closeBrowser(browser, held)
    server.close()
  }
}

test('the recording holds every sample the page played, from the first one', { skip }, async () => {
  const measure = (channels) => { (window.measured ??= []).push(channels); return { ok: false } }
  await withPage({ measure }, async (page, open) => {
    for (const way of [{}, { stall: 3000 }, { stall: 1500, close: true }, { flips: 10 }, { contexts: 6, stall: 900 }]) {
      await open()
      const kept = await page.evaluate(async ({ contexts = 1, stall = 0, close, flips = 0 }) => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms))
        const games = []
        for (let i = 0; i < contexts; i++) {
          const ctx = new AudioContext({ sampleRate: 48000 })
          const noise = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate)
          // Noise without a 0, so that where it starts is plain.
          for (const c of [0, 1]) { const d = noise.getChannelData(c); for (let k = 0; k < d.length; k++) d[k] = Math.random() - 0.5 || 0.1 }
          const source = ctx.createBufferSource()
          source.buffer = noise
          source.connect(ctx.destination)
          source.start()
          games.push({ ctx, noise })
        }
        await wait(300)
        const until = performance.now() + stall
        while (performance.now() < until) { /* the page answers nothing */ }
        if (close) await games[0].ctx.close()
        for (let i = 0; i < flips; i++) { await games[0].ctx.suspend(); await wait(20); await games[0].ctx.resume(); await wait(60 + 7 * i) }
        await wait(500)
        const answers = await window.__mpSession.measure()
        // Each is measured whole, and again without its last part of a block.
        const recorded = window.measured.filter((channels, i, all) => i === 0 || channels[0].buffer !== all[i - 1][0].buffer)
        return answers.map((a, i) => a.error ?? recorded[i].map((got, c) => {
          const want = games[i].noise.getChannelData(c)
          const first = got.findIndex(x => x !== 0)
          let same = 0
          while (first + same < got.length && got[first + same] === want[same]) same++
          return first >= 0 && first + same === got.length && same > games[i].ctx.sampleRate * 0.5 ? 'all' : `${same} of ${got.length - first}`
        }).join(', '))
      }, way)
      assert.deepEqual(kept, Array(way.contexts ?? 1).fill('all, all'), JSON.stringify(way))
    }
  })
})

test('a page may have its own of every name the sound check uses of the browser', { skip }, async () => {
  // The browser's own are put aside for the page to play with, and to be asked without Playwright, which uses some of them too.
  const first = [`window.kept = { AudioContext, OfflineAudioContext }`]
  const html = `<script>${TAKEN.map(name => `class ${name} {}`).join(';')}</script>`
  await withPage({ html, first }, async (page, open) => {
    // Each method by itself: with a render at 48000 beside it, a sound at another rate has no answer.
    for (const rate of [48000, 44100]) {
      await open()
      const cdp = await page.context().newCDPSession(page)
      const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
        const tone = (ctx, to = ctx.destination) => { const osc = ctx.createOscillator(); osc.frequency.value = 16000 / 36; osc.connect(to); osc.start() }
        const until = performance.now() + 20000
        const ctx = new kept.AudioContext({ sampleRate: ${rate} }), off = new kept.OfflineAudioContext(1, ${rate / 2}, ${rate})
        tone(ctx); tone(ctx, ctx.createMediaStreamDestination()); tone(off)
        await off.startRendering()
        while (ctx.currentTime < 1 && performance.now() < until) await new Promise(r => setTimeout(r, 20))
        return (await window.__mpSession.measure()).map(({ rate, silent, error }) => [rate, silent, error ?? null])
      })()` })
      assert.equal(exceptionDetails, undefined, JSON.stringify(exceptionDetails))
      assert.deepEqual(result.value, Array(3).fill([rate, false, null]))
    }
  })
})
