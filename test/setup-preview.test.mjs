// pad-setup.json while the game runs on this computer: the servers of check, playtest and preview
// give it where the exported package has it, the preview's set-up page and the dashboard play its
// steps as a compatible app's lobby does, and the frames those pages draw.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { readProjectConfig } from '../src/core/package.js'
import { projectSource, SETUP_DATA_ROUTE, SETUP_ROUTE, startGameServer } from '../src/core/server.js'
import { SECURITY_HEADERS } from '../src/core/spec.js'
import { previewAddresses, previewSetup, startPreview } from '../src/core/workflow.js'
import { startDashboard, TOKEN_HEADER } from '../src/dashboard/server.js'
import { takeSnapshot } from '../src/dashboard/snapshot.js'
import { appLanguage, appStepText, preferredLanguage, setupFrames, stepText } from '../src/web/setup-frames.js'
import { createSetupPlayer } from '../src/web/setup-player.js'
import { chrome, run } from './helpers.mjs'

const VECTORS = JSON.parse(readFileSync(new URL('./fixtures/pad-setup/vectors.json', import.meta.url), 'utf8')).vectors
const DIAG2_CASE = VECTORS.find(v => v.name.startsWith('diag2: two crosses'))
const DIAG2 = DIAG2_CASE.gameLayouts[0]
const SETUP = DIAG2_CASE.padSetup
const STEPS = SETUP.layouts.diag2.steps

const closers = []
after(async () => { await Promise.all(closers.map(c => c())) })

// A project with the diag2 layout. game.js reads pad-setup.json the way a game would at run time.
function project({ named = true, file = SETUP, distFile, layouts = ['cross2', DIAG2] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-setup-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><meta charset="utf-8"><h1>Step</h1><script src="game.js"></script>')
  writeFileSync(join(dir, 'dist', 'game.js'), "fetch('pad-setup.json').then(r => r.json()).then(s => { window.__setup = Object.keys(s.layouts) }).finally(() => MotionPad.ready())\nMotionPad.on('down', (e) => { document.querySelector('h1').textContent = e.key })\n")
  if (distFile !== undefined) writeFileSync(join(dir, 'dist', 'pad-setup.json'), distFile)
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'setup', title: 'Set-up', version: '1.0.0', entry: 'index.html', players: [1, 2], tags: ['rhythm'], languages: ['zh-Hant', 'en'], pad: { layouts, players: { min: 1, max: 2 } }, ...(named ? { padSetup: 'pad-setup.json' } : {}) }))
  if (file !== null) writeFileSync(join(dir, 'pad-setup.json'), typeof file === 'string' ? file : JSON.stringify(file))
  return dir
}

const get = async (url, init) => { const r = await fetch(url, init); return { status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) } }

test('the project source gives pad-setup.json from the project folder when game.json names it, and the output folder\'s own file otherwise', async () => {
  const own = '{"mine":true}'
  const named = await readProjectConfig(project({ distFile: own }))
  assert.deepEqual(await projectSource(named)('pad-setup.json'), readFileSync(join(named.projectDir, 'pad-setup.json')))
  assert.deepEqual(await projectSource(named)('game.js'), readFileSync(join(named.distDir, 'game.js')))
  const plain = await readProjectConfig(project({ named: false, distFile: own }))
  assert.equal((await projectSource(plain)('pad-setup.json')).toString(), own)
  const missing = await readProjectConfig(project({ file: null }))
  assert.equal(await projectSource(missing)('pad-setup.json'), null)
})

test('the preview says how to name a captain when a layout seats two or more, and not for one player', async () => {
  const said = async (dir) => {
    const lines = []
    const { served } = await startPreview(dir, { log: (l) => lines.push(l) })
    await served.close()
    return lines.filter(l => l.startsWith('captain:'))
  }
  const two = await said(project({ named: false }))
  assert.equal(two.length, 1)
  assert.match(two[0], /&captain=1 .*keys 1 to 8 .*0 /)
  const alone = project({ named: false })
  writeFileSync(join(alone, 'game.json'), JSON.stringify({ id: 'alone', title: 'Alone', version: '1.0.0', entry: 'index.html' }))
  assert.deepEqual(await said(alone), [])
})

test('the frames of diag2: tiles leave the grid one by one, pieces turn about at, the phone comes in front of the last step', () => {
  const frames = setupFrames(STEPS)
  assert.equal(frames.length, 3)
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)
  // Cell 3 sits above the middle of the first cross, then turns 45 degrees with it about [1, 1].
  assert.deepEqual(frames[0].poses.get('3'), { x: 100, y: 0, tilt: 0 })
  const turned = frames[1].poses.get('3')
  near(turned.x, 100 + 100 * Math.SQRT1_2)
  near(turned.y, 100 - 100 * Math.SQRT1_2)
  assert.equal(turned.tilt, 45)
  // The middle tile does not move, so it does not wait its turn; the spare comes from nowhere.
  assert.equal(frames[0].order.includes('5'), false)
  assert.deepEqual(frames[0].order, ['1', '3', '7', '9', '2', '4', '6', '8', 'b1'])
  assert.equal(frames[0].from.size, 9)
  assert.equal(frames[1].from, null)
  // The phone is centred over the last step, 110 above the highest tile of any step (the grid's
  // top edge at 0), and slides in from 65 higher.
  const device = frames[2].poses.get('dev')
  near(device.x + 70, 350)
  near(device.y, -110 - 92)
  near(frames[2].enter.get('dev').y, device.y - 65)
  assert.equal(frames[1].poses.has('dev'), false)
  assert.deepEqual(frames[2].feet, [{ x: 150, y: 150, group: 0 }, { x: 550, y: 150, group: 1 }])
  assert.deepEqual(frames[0].feet, [])
  assert.ok(frames[2].distance && frames[1].distance === null)
  // One view for every step, the phone and the distance label inside it.
  assert.ok(frames.every(f => f.view === frames[0].view))
  assert.ok(frames[0].view.y < device.y - 65)
})

// The tag a step written in these tags shows first, as the app picks it for the browser's languages.
const firstShown = (tags, preferred) => appStepText(Object.fromEntries(tags.map(t => [t, { title: t, body: '.' }])), preferredLanguage(preferred)).title

test('the step text is the chosen language, else English, else the first; the first shown follows the browser', () => {
  const text = STEPS[0].text
  assert.equal(stepText(text, 'zh-Hant').title, '拼成兩個十字')
  assert.equal(stepText(text, 'ja').title, 'Make two crosses')
  assert.equal(stepText({ fr: { title: 'Deux croix', body: '.' } }, 'ja').title, 'Deux croix')
  assert.equal(firstShown(['zh-Hant', 'en'], ['zh-TW', 'en-US']), 'zh-Hant')
  assert.equal(firstShown(['zh-Hant', 'en'], ['ja-JP']), 'en')
  assert.equal(firstShown(['fr', 'de'], []), 'fr')
})

test('the language shown first is the one the app picks: a tag names one of its four languages as the app maps it, the first preferred one that does decides', () => {
  // The app's own table (its language_test.dart), row by row.
  const rows = {
    'zh-Hant': 'zh-Hant', 'zh-Hans': 'zh-Hans', 'zh-Hant-HK': 'zh-Hant', 'zh-Hant-CN': 'zh-Hant', 'zh-Hans-TW': 'zh-Hans', 'zh-Hans-HK': 'zh-Hans', 'zh-Hant-TW': 'zh-Hant', 'zh-Hans-CN': 'zh-Hans',
    'zh-TW': 'zh-Hant', 'zh-HK': 'zh-Hant', 'zh-MO': 'zh-Hant', 'zh-CN': 'zh-Hans', 'zh-SG': 'zh-Hans', 'zh-MY': 'zh-Hans', zh: 'zh-Hans',
    'ZH-tw': 'zh-Hant', zh_TW: 'zh-Hant', zh_Hant_HK: 'zh-Hant', ZH_hans_tw: 'zh-Hans', 'zh-hant': 'zh-Hant', zh_cn: 'zh-Hans',
    'zh-Hant-TW-u-ca-roc': 'zh-Hant', 'zh-u-nu-hanidec': 'zh-Hans',
    ja: 'ja', 'ja-JP': 'ja', ja_JP: 'ja', 'JA-jp': 'ja', 'ja-Jpan-JP': 'ja', en: 'en', 'en-US': 'en', 'en-GB': 'en', en_AU: 'en', EN: 'en',
    'fr-FR': null, de: null, 'ko-KR': null, 'es-419': null, 'yue-HK': null, zhx: null, '': null, '-': null,
  }
  for (const [tag, want] of Object.entries(rows)) assert.equal(appLanguage(tag), want, tag)
  // Simplified written first: a Traditional browser still sees Traditional.
  assert.equal(firstShown(['zh-Hans', 'zh-Hant', 'en'], ['zh-TW']), 'zh-Hant')
  assert.equal(firstShown(['zh-Hans', 'zh-TW', 'en'], ['zh-Hant-CN']), 'zh-TW')
  assert.equal(firstShown(['zh-Hant', 'zh-Hans', 'en'], ['zh-CN']), 'zh-Hans')
  assert.equal(firstShown(['zh-Hant', 'zh-Hans', 'en'], ['zh']), 'zh-Hans')
  assert.equal(firstShown(['zh-Hant', 'en'], ['zh-SG']), 'en')
  // The first preferred tag that is one of the four decides, even when the file lacks it: then English.
  assert.equal(firstShown(['zh-Hant', 'en'], ['ja', 'zh-TW']), 'en')
  assert.equal(firstShown(['zh-Hant', 'en'], ['fr-FR', 'zh-TW']), 'zh-Hant')
  assert.equal(firstShown(['fr', 'en'], ['fr-FR']), 'en')
  // A step written in another tag of the same language shows it.
  assert.equal(stepText({ en: { title: 'Two', body: '.' }, 'zh-TW': { title: '兩組', body: '.' } }, 'zh-Hant').title, '兩組')
  assert.equal(stepText({ en: { title: 'Two', body: '.' }, 'zh-Hans': { title: '两组', body: '.' } }, 'zh-Hant').title, 'Two')
})

// Enough of a DOM for the set-up player: elements that keep their attributes and children.
class FakeNode {
  constructor(tag) { Object.assign(this, { tag, attrs: {}, children: [], dataset: {}, isConnected: false }) }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return this.attrs[k] }
  append(...c) { this.children.push(...c) }
  replaceChildren(...c) { this.children = c }
  addEventListener(type, fn) { this.listeners = { ...this.listeners, [type]: fn } }
  set className(v) { this.attrs.class = v }
  get className() { return this.attrs.class }
}
const FAKE_DOC = { createElement: (t) => new FakeNode(t), createElementNS: (_, t) => new FakeNode(t), defaultView: { requestAnimationFrame: () => 1, cancelAnimationFrame() {} } }

// Each tile of the first step drawn at once: { <key>: [outline class or null, opacity] } for the tiles shown.
function firstStepTiles(options) {
  const player = createSetupPlayer(FAKE_DOC, { steps: STEPS, reduceMotion: true, ...options })
  player.goTo(0, { instant: true })
  const tiles = player.node.children[0].children[0].children[1].children
  const out = {}
  for (const t of tiles) {
    if (t.attrs.visibility !== 'visible') continue
    const outline = t.children.find(c => (c.attrs.class ?? '').startsWith('mp-outline'))
    out[t.attrs['data-key']] = [outline ? outline.attrs.class : null, Number(t.attrs.opacity)]
  }
  return out
}

// The title of each step: as the page first shows them, then with a tag chosen in its menu.
function stepTitles(texts, preferred, choose) {
  const steps = texts.map((text, i) => ({ ...STEPS[i], text }))
  const player = createSetupPlayer(FAKE_DOC, { steps, reduceMotion: true, preferred })
  const [, side] = player.node.children
  const [, title, , , controls] = side.children
  if (choose !== undefined) {
    const select = controls.children[1].children[0]
    assert.deepEqual(select.children.map(o => o.value), ['', ...new Set(texts.flatMap(Object.keys))])
    select.value = choose
    select.listeners.change()
  }
  return steps.map((_, i) => { player.goTo(i, { instant: true }); return title.textContent })
}

test('as in the app\'s lobby each step picks its own text: the first tag in the app\'s language, else English, else the first written; a tag chosen on the page goes for every step, with the same fallback', () => {
  const t = (title) => ({ title, body: '.' })
  // The two files where one tag for the whole set-up showed other text than the app (MotionPad Play's lobby, run on them: [TW1, Hant2] and [fr1, de2]).
  const traditional = [{ 'zh-TW': t('TW1') }, { 'zh-Hant': t('Hant2'), 'zh-TW': t('TW2') }]
  const neither = [{ fr: t('fr1'), de: t('de1') }, { de: t('de2'), fr: t('fr2') }]
  assert.deepEqual(stepTitles(traditional, ['zh-TW']), ['TW1', 'Hant2'])
  assert.deepEqual(stepTitles(neither, ['fr-FR']), ['fr1', 'de2'])
  assert.deepEqual(stepTitles([{ 'zh-Hans': t('S1'), 'zh-Hant': t('T1') }, { en: t('E2'), 'zh-Hant': t('T2') }], ['zh-TW', 'en']), ['T1', 'T2'])
  assert.deepEqual(stepTitles([{ 'zh-Hant': t('T1'), en: t('E1') }, { ja: t('J2'), fr: t('F2') }], ['ja-JP']), ['E1', 'J2'])
  // Chosen: that tag where a step has it, else a tag of its app language, else English, else the first.
  assert.deepEqual(stepTitles(neither, ['fr-FR'], 'fr'), ['fr1', 'fr2'])
  assert.deepEqual(stepTitles(neither, ['fr-FR'], 'de'), ['de1', 'de2'])
  assert.deepEqual(stepTitles(traditional, ['en'], 'zh-Hant'), ['TW1', 'Hant2'])
  assert.deepEqual(stepTitles(traditional, ['en'], 'zh-TW'), ['TW1', 'TW2'])
  assert.deepEqual(stepTitles([{ fr: t('fr1'), de: t('de1') }, { en: t('en2'), fr: t('fr2'), ja: t('ja2') }], [], 'de'), ['de1', 'en2'])
  assert.deepEqual(stepTitles([{ fr: t('fr1'), de: t('de1') }, { ja: t('ja2'), fr: t('fr2') }], [], 'de'), ['de1', 'ja2'])
  // Back to the app's pick.
  assert.deepEqual(stepTitles(neither, ['fr-FR'], ''), ['fr1', 'de2'])
})

test('as in the app\'s lobby, only the groups that take a player are outlined; the other groups\' tiles and the cells no group has are faded, never 5 or a spare', () => {
  const all = firstStepTiles({ groups: DIAG2.groups })
  assert.deepEqual(Object.keys(all).sort(), ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'b1'])
  for (const key of ['1', '3', '7', '9']) assert.deepEqual(all[key], ['mp-outline mp-seat-0', 1], key)
  for (const key of ['2', '4', '6', '8']) assert.deepEqual(all[key], ['mp-outline mp-seat-1', 1], key)
  for (const key of ['5', 'b1']) assert.deepEqual(all[key], [null, 1], key)
  // A game of one player on diag2: the second cross takes nobody.
  const one = firstStepTiles({ groups: DIAG2.groups, seats: 1 })
  for (const key of ['1', '3', '7', '9']) assert.deepEqual(one[key], ['mp-outline mp-seat-0', 1], key)
  for (const key of ['2', '4', '6', '8']) assert.deepEqual(one[key], [null, 0.35], key)
  for (const key of ['5', 'b1']) assert.deepEqual(one[key], [null, 1], key)
  // Cells in no group are faded too; with two groups declared the outline stays on for the one that is seated.
  const partial = firstStepTiles({ groups: [DIAG2.groups[0], { cells: {} }] })
  for (const key of ['2', '4', '6', '8']) assert.deepEqual(partial[key], [null, 0.35], key)
  assert.deepEqual(partial['1'], ['mp-outline mp-seat-0', 1])
})

test('preview: pad-setup.json at the top, the set-up page with the steps, an address for each layout the file teaches', async () => {
  const dir = project()
  const lines = []
  const { served, addresses } = await startPreview(dir, { log: (l) => lines.push(l) })
  closers.push(() => served.close())
  assert.deepEqual(addresses.map(a => [a.layout, Boolean(a.setup)]), [['cross2', false], ['diag2', true]])
  const diag2 = addresses[1]
  assert.equal(diag2.url, `${served.origin}/index.html?layout=diag2&players=2`)
  assert.equal(diag2.setup, `${served.origin}${SETUP_ROUTE}?layout=diag2&players=2`)
  assert.ok(lines.some(l => l.startsWith(`set-up: ${diag2.setup}`)), lines.join('\n'))

  const file = await get(`${served.origin}/pad-setup.json`)
  assert.equal(file.status, 200)
  assert.deepEqual(file.body, readFileSync(join(dir, 'pad-setup.json')))
  const page = await get(diag2.setup)
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('content-security-policy'), SECURITY_HEADERS['Content-Security-Policy'])
  assert.doesNotMatch(page.body.toString(), /runtime\.js/, 'the set-up page is not a game page')
  const data = JSON.parse((await get(`${served.origin}${SETUP_DATA_ROUTE}`)).body)
  assert.equal(data.ok, true)
  assert.equal(data.entry, 'index.html')
  assert.deepEqual(Object.keys(data.layouts), ['diag2'])
  assert.deepEqual(data.layouts.diag2.steps, STEPS)
  assert.deepEqual(data.layouts.diag2.groups, DIAG2.groups)
  for (const name of ['setup-player.js', 'mat-tile.js', 'mat-shape.js', 'setup-frames.js', 'setup-page.js', 'setup.css']) assert.equal((await get(`${served.origin}/__motionpad/web/${name}`)).status, 200, name)
  assert.equal((await get(`${served.origin}/__motionpad/web/setup.html`)).status, 404)

  // The page reads the file each time it asks: a broken file is reported, not played.
  writeFileSync(join(dir, 'pad-setup.json'), JSON.stringify({ ...SETUP, extra: 1 }))
  const broken = JSON.parse((await get(`${served.origin}${SETUP_DATA_ROUTE}`)).body)
  assert.equal(broken.ok, false)
  assert.match(broken.reason, /unknown key "extra"/)
})

test('preview without "padSetup", check and playtest: no set-up page; a game without the file is served as before', async () => {
  const dir = project({ named: false })
  const config = await readProjectConfig(dir)
  assert.deepEqual(await previewSetup(config), { ok: true, entry: 'index.html', layouts: {} })
  const { served, addresses } = await startPreview(dir, { log: () => {} })
  closers.push(() => served.close())
  assert.ok(addresses.every(a => a.setup === undefined))
  assert.equal((await get(`${served.origin}${SETUP_ROUTE}`)).status, 404)
  assert.equal((await get(`${served.origin}/pad-setup.json`)).status, 404, 'the project folder\'s file is not the game\'s without "padSetup"')
  const named = await readProjectConfig(project())
  const check = await startGameServer({ source: projectSource(named), manifest: async () => Buffer.from('{}'), entry: 'index.html' })
  closers.push(() => check.close())
  assert.equal((await get(`${check.origin}${SETUP_ROUTE}`)).status, 404)
  assert.equal((await get(`${check.origin}${SETUP_DATA_ROUTE}`)).status, 404)
  assert.equal((await get(`${check.origin}/pad-setup.json`)).status, 200)
  assert.deepEqual(previewAddresses('http://127.0.0.1:1/index.html', undefined), [{ layout: 'full', players: 1, url: 'http://127.0.0.1:1/index.html' }])
})

test('dashboard: the mat data carries the steps of pad-setup.json, or why they are not played', async () => {
  const mat = async (dir) => {
    const dash = await startDashboard({ projectDir: dir, keyFolder: join(mkdtempSync(join(tmpdir(), 'mpstudio-setup-keys-')), 'k'), doctor: { ok: true, items: [] } })
    closers.push(() => dash.close())
    const r = await fetch(`${dash.origin}/api/mat`, { headers: { [TOKEN_HEADER]: dash.token } })
    const shared = await fetch(`${dash.origin}/assets/mat/setup-player.js`)
    assert.equal(shared.status, 200)
    return r.json()
  }
  const ok = await mat(project())
  assert.equal(ok.setup.state, 'ok')
  assert.deepEqual(ok.setup.layouts.diag2.steps, STEPS)
  assert.deepEqual(ok.layouts.map(l => [l.id, l.custom]), [['cross2', false], ['diag2', true]])
  const broken = await mat(project({ file: { ...SETUP, version: 2 } }))
  assert.equal(broken.setup.state, 'invalid')
  assert.equal(broken.setup.layouts, undefined)
  assert.match(broken.setup.reason, /version/)
  assert.equal((await mat(project({ file: null }))).setup.state, 'missing')
  assert.equal((await mat(project({ named: false }))).setup, null)
})

test('dashboard: a read budget used up before pad-setup.json is said as such, not as a file over 64 KiB; every state has its sentence', async () => {
  const dir = project()
  const keyFolder = join(mkdtempSync(join(tmpdir(), 'mpstudio-setup-keys-')), 'k')
  const doctor = { ok: true, items: [] }
  assert.equal((await takeSnapshot({ projectDir: dir, keyFolder, doctor })).mat.setup.state, 'ok')
  const small = await takeSnapshot({ projectDir: dir, keyFolder, doctor, limits: { readBytesTotal: readFileSync(join(dir, 'game.json')).length + 100 } })
  assert.deepEqual(small.mat.setup, { state: 'budget' })
  const big = project({ file: 'x'.repeat(64 * 1024 + 1) })
  assert.equal((await takeSnapshot({ projectDir: big, keyFolder, doctor })).mat.setup.state, 'too-large')
  const lang = JSON.parse(readFileSync(new URL('../src/dashboard/web/assets/lang/en.json', import.meta.url), 'utf8')).ui
  for (const state of ['missing', 'too-large', 'budget', 'unreadable', 'invalid']) assert.ok(lang[`mat.setup.${state}`], state)
  assert.doesNotMatch(lang['mat.setup.budget'], /larger than/)
})

test('check on a project whose game reads pad-setup.json at run time: no 404 and no console error', { skip: chrome ? false : 'no system Chrome' }, () => {
  const r = run(['check', project({ layouts: [DIAG2] }), '--json'])
  const out = JSON.parse(r.stdout)
  assert.equal(r.status, 0, r.stdout)
  assert.deepEqual(out.findings.filter(f => f.severity === 'error'), [])
  assert.deepEqual(out.findings.map(f => f.code).sort(), ['W_LISTING_MISSING', 'W_MIN_PLAY', 'W_NO_COVER'])
})
