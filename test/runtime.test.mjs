import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadRuntime } from './runtime-harness.mjs'

const { scenarios } = JSON.parse(readFileSync(new URL('../contracts/motionpad-web/vectors/runtime-events.json', import.meta.url), 'utf8'))
const plain = (v) => JSON.parse(JSON.stringify(v))

const flush = () => new Promise((resolve) => setImmediate(resolve))
const prop = (mp, path) => path.split('.').reduce((o, k) => o[k], mp)

for (const scenario of scenarios) {
  test(`vector: ${scenario.name}`, async () => {
    const rt = loadRuntime({ mode: scenario.mode, startMs: scenario.startMs, boot: scenario.boot })
    const events = []
    for (const type of ['down', 'up', 'status', 'pause', 'resume', 'languagechange', 'captainchange']) rt.MotionPad.on(type, (e) => events.push(e))
    const settled = []
    let sentSeen = 0
    for (const [i, step] of scenario.steps.entries()) {
      const where = `step ${i}: ${JSON.stringify(step).slice(0, 80)}`
      if ('advance' in step) rt.advance(step.advance)
      else if ('deliver' in step) rt.deliver(step.deliver)
      else if ('key' in step) rt.key(step.key[0], step.key[1], step.key[2])
      else if ('blur' in step) rt.blur()
      else if ('call' in step) rt.MotionPad[step.call[0]](...step.call.slice(1))
      else if ('storage' in step) {
        rt.MotionPad.storage[step.storage[0]](...step.storage.slice(1)).then(
          (value) => settled.push(value === undefined ? { as: step.as, ok: true } : { as: step.as, ok: true, value }),
          (error) => settled.push({ as: step.as, ok: false, error: error.name }))
      } else if ('expectEvents' in step) assert.deepEqual(plain(events.splice(0)), step.expectEvents, where)
      else if ('expectSent' in step) { assert.deepEqual(rt.sent.slice(sentSeen), step.expectSent, where); sentSeen = rt.sent.length }
      else if ('expectSettled' in step) assert.deepEqual(plain(settled.splice(0)), step.expectSettled, where)
      else if ('expectHeld' in step) for (const [c, h, p] of step.expectHeld) assert.equal(rt.MotionPad.isHeld(c, p), h, `${where} ${c} player ${p}`)
      else if ('expectPlayers' in step) assert.deepEqual(plain(rt.MotionPad.players), step.expectPlayers, where)
      else if ('expectProps' in step) for (const [k, v] of Object.entries(step.expectProps)) assert.equal(prop(rt.MotionPad, k), v, `${where} ${k}`)
      else throw new Error(`unknown step ${where}`)
      await flush()
    }
    assert.deepEqual(settled, [], 'settled without an expectSettled')
    assert.deepEqual(rt.reported, [])
  })
}

test('MotionPad is frozen, read-only, and __mpDeliver is not enumerable', () => {
  const rt = loadRuntime({ mode: 'android' })
  const w = rt.window
  const mp = w.MotionPad
  assert.equal(mp.apiVersion, 1)
  assert.equal(typeof mp.runtimeVersion, 'string')
  assert.ok(Object.isFrozen(mp))
  assert.ok(Object.isFrozen(mp.assets))
  assert.ok(Object.isFrozen(mp.storage))
  assert.throws(() => { 'use strict'; mp.storage.get = null })
  assert.throws(() => { 'use strict'; mp.apiVersion = 2 })
  assert.throws(() => { 'use strict'; w.MotionPad = {} })
  assert.equal(w.MotionPad, mp)
  assert.equal(Object.keys(w).includes('__mpDeliver'), false)
  assert.equal(typeof w.__mpDeliver, 'function')
  assert.deepEqual(Object.keys(mp).sort(), ['apiVersion', 'assets', 'attract', 'captain', 'exit', 'isHeld', 'language', 'layout', 'now', 'off', 'on', 'players', 'ready', 'runtimeVersion', 'setRoute', 'source', 'storage'])
})

test('a throwing listener is reported and the others still run', () => {
  const rt = loadRuntime({ mode: 'keyboard' })
  const seen = []
  const boom = new Error('boom')
  rt.MotionPad.on('down', () => { throw boom })
  rt.MotionPad.on('down', (e) => seen.push(e.cell))
  rt.key('keydown', 'KeyE')
  assert.deepEqual(seen, [3])
  assert.deepEqual(rt.reported, [boom])
})

test('on/off: unknown types throw, off removes, adding twice delivers once', () => {
  const rt = loadRuntime({ mode: 'keyboard' })
  assert.throws(() => rt.MotionPad.on('tap', () => {}), { name: 'TypeError' })
  assert.throws(() => rt.MotionPad.on('down', 3), { name: 'TypeError' })
  const seen = []
  const fn = (e) => seen.push(e.cell)
  rt.MotionPad.on('down', fn)
  rt.MotionPad.on('down', fn)
  rt.key('keydown', 'KeyA')
  rt.MotionPad.off('down', fn)
  rt.key('keydown', 'KeyD')
  assert.deepEqual(seen, [4])
  assert.equal(rt.MotionPad.isHeld(6), true)
  assert.equal(rt.MotionPad.isHeld(0), false)
  assert.equal(rt.MotionPad.isHeld('6'), true)
  assert.equal(rt.MotionPad.isHeld('six'), false)
})

test('isHeld(name, player) answers only for an integer player that exists', () => {
  const rt = loadRuntime({ mode: 'keyboard' })
  rt.key('keydown', 'KeyD')
  const n = '6'
  assert.equal(rt.MotionPad.isHeld(n), true)
  assert.equal(rt.MotionPad.isHeld(n, 0), true)
  for (const odd of ['0', [0], 0.5, -1, 1, NaN, null, Infinity, {}, true]) {
    assert.equal(rt.MotionPad.isHeld(n, odd), false, `player ${String(odd)}`)
  }
})

test('keyboard mode reports host messages on console.debug and sends no sync', () => {
  const rt = loadRuntime({ mode: 'keyboard' })
  rt.MotionPad.ready()
  rt.MotionPad.exit()
  rt.advance(20000)
  assert.deepEqual(rt.debug, ['[MotionPad → host] {"t":"ready"}', '[MotionPad → host] {"t":"exit"}'])
})

test('a second injection leaves the first runtime in place', async () => {
  const rt = loadRuntime({ mode: 'keyboard' })
  const { RUNTIME_SOURCE } = await import('./runtime-harness.mjs')
  const vm = await import('node:vm')
  const before = rt.window.MotionPad
  vm.runInContext(RUNTIME_SOURCE, vm.createContext(rt.window))
  assert.equal(rt.window.MotionPad, before)
})

test('assets: url resolves against the entry, load fetches the group with progress, release forgets it', async () => {
  const manifest = {
    files: [{ path: 'assets/a.wav', size: 300 }, { path: 'assets/b.png', size: 100 }],
    assets: { groups: { stage: ['assets/a.wav', 'assets/b.png'] } },
  }
  const fetched = []
  const fetch = async (url) => {
    fetched.push(url)
    if (url.endsWith('/manifest.json')) return { ok: true, status: 200, json: async () => manifest }
    if (url.endsWith('/missing.png')) return { ok: false, status: 404 }
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) }
  }
  const rt = loadRuntime({ mode: 'keyboard', fetch })
  const { assets } = rt.MotionPad
  assert.equal(assets.url('assets/a.wav'), 'http://127.0.0.1:5000/assets/a.wav')
  for (const bad of ['/etc/passwd', '../x.png', 'a/../b.png', 'https://example.com/x.png', 'A.png', 'a//b.png', '']) {
    assert.throws(() => assets.url(bad), { name: 'TypeError' }, bad)
  }
  const progress = []
  const first = assets.load('stage', (p) => progress.push(p))
  assert.equal(assets.load('stage'), first)
  await first
  assert.deepEqual(progress, [0, 0.75, 1, 1])
  assert.deepEqual(fetched, ['http://127.0.0.1:5000/manifest.json', 'http://127.0.0.1:5000/assets/a.wav', 'http://127.0.0.1:5000/assets/b.png'])
  await assert.rejects(assets.load('nope'), /no group nope/)
  assets.release('stage')
  await assets.load('stage')
  assert.equal(fetched.length, 5)
})

test('players lists each player with the cells that are theirs, and __mpBoot sets the layout before the game runs', () => {
  const one = loadRuntime({ mode: 'keyboard' })
  assert.equal(one.MotionPad.layout, 'full')
  assert.deepEqual(plain(one.MotionPad.players), [{ player: 0, group: 0, cells: [1, 2, 3, 4, 6, 7, 8, 9] }])
  assert.ok(Object.isFrozen(one.MotionPad.players))
  const boot = { layout: { id: 'cross2', groups: [{ cells: { front: 1, left: 7, right: 3, back: 9 } }, { cells: { front: 2, left: 4, right: 6, back: 8 } }] }, seats: [1, 0] }
  const two = loadRuntime({ mode: 'keyboard', boot })
  assert.equal(two.MotionPad.layout, 'cross2')
  assert.deepEqual(plain(two.MotionPad.players), [{ player: 0, group: 1, cells: [2, 4, 6, 8] }, { player: 1, group: 0, cells: [1, 7, 3, 9] }])
  const seen = []
  two.MotionPad.on('down', (e) => seen.push([e.player, e.key, e.cell]))
  two.key('keydown', 'KeyA')
  two.key('keydown', 'KeyZ')
  assert.deepEqual(seen, [[0, 'left', 4], [1, 'left', 7]])
  const bad = loadRuntime({ mode: 'keyboard', boot: { layout: { id: 'x', groups: [] }, seats: [0] } })
  assert.equal(bad.MotionPad.layout, 'full')
})

test('storage: a value JSON cannot carry exactly, or longer than 64 KiB of UTF-8, rejects InvalidValue without a message', async () => {
  const rt = loadRuntime({ mode: 'android' })
  rt.deliver({ t: 'config', source: 'mat', host: 'test', storage: true })
  const sentBefore = rt.sent.length
  const cyclic = {}
  cyclic.self = cyclic
  const sparse = [1]
  sparse[2] = 3
  let deep = []
  for (let i = 0; i < 100000; i++) deep = [deep]
  const bad = [undefined, () => 1, NaN, Infinity, -Infinity, 1n, Symbol('s'), cyclic, sparse, deep, new Date(0), new Map(),
    { a: undefined }, { f() {} }, [NaN], { n: { m: Infinity } }, { toJSON: () => 1 },
    'x'.repeat(65535), 'é'.repeat(32768), '😀'.repeat(16384)]
  for (const value of bad) {
    let outcome = 'pending'
    rt.MotionPad.storage.set('k', value).then(() => { outcome = 'resolved' }, (e) => { outcome = e.name })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(outcome, 'InvalidValue', typeof value)
  }
  assert.equal(rt.sent.length, sentBefore)
  const shared = { a: 1 }
  for (const value of ['x'.repeat(65534), 'é'.repeat(32767), '😀'.repeat(16383) + 'ab', [shared, shared], -0, { '': [] }]) {
    rt.MotionPad.storage.set('k', value)
  }
  assert.deepEqual(rt.sent.slice(sentBefore).map((m) => m.id), [1, 2, 3, 4, 5, 6])
})

test('storage: only a storageResult may be longer than an ordinary host message', () => {
  const rt = loadRuntime({ mode: 'android' })
  const seen = []
  rt.MotionPad.on('status', (e) => seen.push(e.state))
  rt.deliver({ t: 'status', state: 'off', pad: 'x'.repeat(5000) })
  rt.deliver({ t: 'status', state: 'muted' })
  assert.deepEqual(seen, ['muted'])
})

// A fetch that records each request and answers when the test says so.
function fakeFetch() {
  const calls = []
  const fetch = (url, init) => new Promise((resolve, reject) => calls.push({ url, init, body: JSON.parse(init.body), resolve, reject }))
  const reply = (call, status, text) => call.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(text) })
  return { calls, fetch, reply }
}
const PREVIEW_BOOT = { storage: { url: '/__motionpad/storage' } }

function track(promise) {
  const out = { state: 'pending' }
  promise.then((value) => Object.assign(out, { state: 'ok', value }), (error) => Object.assign(out, { state: 'rejected', error: error.name }))
  return out
}

test('storage in keyboard mode: requests are posted to the boot path and settle on the answer', async () => {
  const f = fakeFetch()
  const rt = loadRuntime({ mode: 'keyboard', boot: PREVIEW_BOOT, fetch: f.fetch })
  assert.equal(rt.MotionPad.storage.available, true)
  const set = track(rt.MotionPad.storage.set('best', { score: 3 }))
  const get = track(rt.MotionPad.storage.get('best'))
  const missing = track(rt.MotionPad.storage.get('none'))
  const keys = track(rt.MotionPad.storage.keys())
  const remove = track(rt.MotionPad.storage.remove('best'))
  const clear = track(rt.MotionPad.storage.clear())
  assert.equal(f.calls.length, 6)
  for (const c of f.calls) {
    assert.equal(c.url, 'http://127.0.0.1:5000/__motionpad/storage')
    assert.equal(c.init.method, 'POST')
    assert.equal(c.init.mode, 'same-origin')
    assert.equal(c.init.headers['Content-Type'], 'application/json')
  }
  assert.deepEqual(f.calls.map((c) => c.body), [
    { t: 'storage', id: 1, op: 'set', key: 'best', value: '{"score":3}' },
    { t: 'storage', id: 2, op: 'get', key: 'best' },
    { t: 'storage', id: 3, op: 'get', key: 'none' },
    { t: 'storage', id: 4, op: 'keys' },
    { t: 'storage', id: 5, op: 'remove', key: 'best' },
    { t: 'storage', id: 6, op: 'clear' },
  ])
  assert.deepEqual(rt.debug, [])
  f.reply(f.calls[0], 200, JSON.stringify({ t: 'storageResult', id: 1, ok: true }))
  f.reply(f.calls[1], 200, JSON.stringify({ t: 'storageResult', id: 2, ok: true, value: '{"score":3}' }))
  f.reply(f.calls[2], 200, JSON.stringify({ t: 'storageResult', id: 3, ok: true }))
  f.reply(f.calls[3], 200, JSON.stringify({ t: 'storageResult', id: 4, ok: true, keys: ['best'] }))
  f.reply(f.calls[4], 200, JSON.stringify({ t: 'storageResult', id: 5, ok: true }))
  f.reply(f.calls[5], 200, JSON.stringify({ t: 'storageResult', id: 6, ok: true }))
  await flush()
  await flush()
  assert.deepEqual(plain([set, get, missing, keys, remove, clear]), plain([
    { state: 'ok', value: undefined }, { state: 'ok', value: { score: 3 } }, { state: 'ok', value: undefined },
    { state: 'ok', value: ['best'] }, { state: 'ok', value: undefined }, { state: 'ok', value: undefined },
  ]))
  assert.equal(missing.value, undefined)
  assert.deepEqual(rt.reported, [])
})

test('storage in keyboard mode: an error answer passes its name; HTTP, network and malformed answers are Failed', async () => {
  const f = fakeFetch()
  const rt = loadRuntime({ mode: 'keyboard', boot: PREVIEW_BOOT, fetch: f.fetch })
  const answers = [
    [200, JSON.stringify({ t: 'storageResult', id: 1, ok: false, error: 'QuotaExceeded' })],
    [200, JSON.stringify({ t: 'storageResult', id: 2, ok: false, error: 'Nope' })],
    [403, ''],
    [500, JSON.stringify({ t: 'storageResult', id: 4, ok: true })],
    [200, 'not json'],
    [200, JSON.stringify({ t: 'storageResult', id: 99, ok: true })],
    [200, JSON.stringify({ t: 'config', id: 7, ok: true })],
    [200, JSON.stringify([{ t: 'storageResult', id: 8, ok: true }])],
    [200, JSON.stringify({ t: 'storageResult', id: 9, ok: true, pad: 'x'.repeat(4 * 65536 + 4096) })],
    [200, JSON.stringify({ t: 'storageResult', id: 10, ok: true, value: 'not json' })],
  ]
  const outcomes = answers.map((_, i) => track(i === 9 ? rt.MotionPad.storage.get('k') : rt.MotionPad.storage.set('k', i)))
  const rejected = track(rt.MotionPad.storage.clear())
  answers.forEach(([status, text], i) => f.reply(f.calls[i], status, text))
  f.calls[10].reject(new TypeError('network'))
  for (let i = 0; i < 3; i++) await flush()
  assert.deepEqual(outcomes.map((o) => o.error), ['QuotaExceeded', 'Failed', 'Failed', 'Failed', 'Failed', 'Failed', 'Failed', 'Failed', 'Failed', 'Failed'])
  assert.equal(rejected.error, 'Failed')

  const throwing = loadRuntime({ mode: 'keyboard', boot: PREVIEW_BOOT, fetch: () => { throw new TypeError('blocked') } })
  const thrown = track(throwing.MotionPad.storage.keys())
  await flush()
  assert.equal(thrown.error, 'Failed')
  assert.deepEqual([...rt.reported, ...throwing.reported], [])
})

test('storage in keyboard mode: no answer in 10 s is Failed, and the late answer is ignored', async () => {
  const f = fakeFetch()
  const rt = loadRuntime({ mode: 'keyboard', boot: PREVIEW_BOOT, fetch: f.fetch })
  const get = track(rt.MotionPad.storage.get('k'))
  rt.advance(9999)
  await flush()
  assert.equal(get.state, 'pending')
  rt.advance(1)
  await flush()
  assert.equal(get.error, 'Failed')
  f.reply(f.calls[0], 200, JSON.stringify({ t: 'storageResult', id: 1, ok: true, value: '1' }))
  for (let i = 0; i < 3; i++) await flush()
  assert.equal(get.error, 'Failed')
  assert.deepEqual(rt.reported, [])
})

test('storage in keyboard mode: only a relative path of the page\'s own origin turns it on', () => {
  const bad = ['/__motionpad/storage', 'http://127.0.0.1:5000/s', '//127.0.0.1:5000/s', 's', '/', '/a//b', '/./a', '/a/.', '/a/../b', '/a/..', '/a\\b',
    '/a?b', '/a#b', '/a b', `/${'a'.repeat(201)}`, '/.hidden']
  for (const url of bad.slice(1)) {
    assert.equal(loadRuntime({ mode: 'keyboard', boot: { storage: { url } } }).MotionPad.storage.available, false, url)
  }
  for (const storage of [true, 'x', [], { url: 5 }, { url: ['/s'] }, null]) {
    assert.equal(loadRuntime({ mode: 'keyboard', boot: { storage } }).MotionPad.storage.available, false, JSON.stringify(storage))
  }
  assert.equal(loadRuntime({ mode: 'keyboard', boot: { storage: { url: bad[0] } } }).MotionPad.storage.available, true)
  assert.equal(loadRuntime({ mode: 'keyboard', boot: { storage: { url: `/${'a'.repeat(200)}` } } }).MotionPad.storage.available, true)
  assert.equal(loadRuntime({ mode: 'ios', boot: PREVIEW_BOOT }).MotionPad.storage.available, false)
})
