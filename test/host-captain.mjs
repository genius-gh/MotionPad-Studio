// Plays a built kit for two in a real page, for the kit tests: it follows the captain a host names,
// and keeps its own (the first to step) where the host names nobody or is older than the captain.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { launchBrowser } from '../src/core/check.js'
import { devManifest, readProjectConfig } from '../src/core/package.js'
import { folderSource, startGameServer } from '../src/core/server.js'

// The runtime contracts/ carried before MotionPad.captain, which hosts already out ship.
export const RUNTIME_130 = readFileSync(new URL('./fixtures/motionpad-1.3.0.js', import.meta.url), 'utf8')

// Where the Godot kit draws the badge of player 0 with two players, in a 1280 x 720 page.
const GODOT_BADGE = { x: 553, y: 535 }
// In cross2, the front tile of player 0 is cell 1 and that of player 1 is cell 2.
const FRONT = ['KeyQ', 'KeyW']

async function openKit(browser, url, { runtime } = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  if (runtime) {
    await page.route('**/__motionpad/runtime.js*', async (route) => {
      const boot = (await (await route.fetch()).text()).split('\n')[0]
      await route.fulfill({ contentType: 'text/javascript', body: `${boot}\n${runtime}` })
    })
  }
  const probe = () => page.evaluate(() => window.__probe?.() ?? {})
  // A game takes an event at its next frame: what must come is waited for, what must not is given the same time.
  const becomes = async (key, want, what) => {
    let got
    for (const end = Date.now() + 5000; Date.now() < end; await page.waitForTimeout(50)) {
      got = (await probe())[key]
      if (got === want) return
    }
    assert.fail(`${what}: ${key} is ${got}, not ${want}`)
  }
  await page.goto(url)
  await page.waitForFunction(() => window.__probe?.().state === 'title', null, { timeout: 60000 })
  return {
    page,
    errors,
    becomes,
    stepUntil: async (player, state, what) => {
      for (const end = Date.now() + 15000; Date.now() < end; await page.waitForTimeout(300)) {
        await page.keyboard.press(FRONT[player], { delay: 60 })
        if ((await probe()).state === state) return
      }
      assert.fail(`${what}: the state is ${(await probe()).state}, not ${state}`)
    },
    captainStays: async (want, what) => { await page.waitForTimeout(400); assert.equal((await probe()).captain, want, what) },
    deliver: (message) => page.evaluate((m) => window.__mpDeliver(JSON.stringify(m)), message),
    step: async (player) => { await page.keyboard.press(FRONT[player], { delay: 60 }) },
    touchBadge: async () => {
      if (await page.locator('#menu').count()) await page.locator('#menu .badge').first().click()
      else await page.mouse.click(GODOT_BADGE.x, GODOT_BADGE.y)
    },
  }
}

export async function playWithHostCaptain(dir) {
  const config = await readProjectConfig(dir)
  const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
  const browser = await launchBrowser(chromium)
  const url = `${served.url}?layout=cross2&players=2`
  try {
    const on = await openKit(browser, `${url}&captain=2`)
    await on.captainStays(1, 'the captain the host names leads before anyone steps')
    await on.step(0)
    await on.touchBadge()
    await on.captainStays(1, 'neither the first step nor a touch on a badge changes them')
    // Changed and cleared in one go: the menu still counts it as just changed, with nobody to announce.
    await on.deliver({ t: 'captain', player: 0 })
    await on.deliver({ t: 'captain', player: null })
    await on.becomes('captain', null, 'a captain cleared right after a change')
    await on.deliver({ t: 'captain', player: 1 })
    await on.deliver({ t: 'pause' })
    await on.deliver({ t: 'captain', player: 0 })
    await on.becomes('captain', 0, 'a change in a pause')
    await on.deliver({ t: 'resume' })
    // After a change steps do nothing for a moment of the game's own clock, which its frame loop runs.
    await on.stepUntil(0, 'play', 'the new captain starts the round')
    await on.deliver({ t: 'captain', player: 1 })
    await on.becomes('captain', 1, 'a change in a round, with no menu open')
    await on.deliver({ t: 'captain', player: null })
    await on.becomes('captain', null, 'the host names nobody')
    assert.equal((await on.page.evaluate(() => window.__probe())).state, 'play', 'and the round goes on')
    assert.deepEqual(on.errors, [])

    // A captain changed in a round is announced where one is needed again, on the results. The Godot
    // kit draws the line itself and reports nothing to read it by.
    if (await on.page.locator('#menu').count()) {
      const round = await openKit(browser, `${url}&captain=1`)
      await round.page.getByText('Short round').click()
      await round.becomes('state', 'play', 'a touch starts the short round')
      await round.deliver({ t: 'captain', player: 1 })
      await round.page.waitForFunction(() => window.__probe().state === 'results', null, { timeout: 40000 })
      assert.equal(await round.page.locator('#menu .banner').textContent(), 'Captain is now 2')
      assert.deepEqual(round.errors, [])
    }

    for (const [what, options] of [['a host that names nobody', {}], ['a runtime without a captain', { runtime: RUNTIME_130 }]]) {
      const plain = await openKit(browser, url, options)
      assert.equal(await plain.page.evaluate(() => 'captain' in window.MotionPad), !options.runtime)
      await plain.captainStays(null, `${what}: nobody leads yet`)
      await plain.step(1)
      await plain.becomes('captain', 1, `${what}: the first to step leads`)
      await plain.touchBadge()
      await plain.becomes('captain', 0, `${what}: a touch on a badge changes the captain`)
      assert.deepEqual(plain.errors, [], what)
    }
  } finally {
    await browser.close()
    await served.close()
  }
}
