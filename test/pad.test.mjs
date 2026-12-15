import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PRESETS, SENSING_CELLS, bootConfig, normalizePad, padProblem } from '../src/core/pad.js'

const vectors = JSON.parse(readFileSync(new URL('../contracts/motionpad-web/vectors/pad.json', import.meta.url), 'utf8'))

for (const c of vectors.cases) {
  test(`pad vector: ${c.name}`, () => {
    const problem = padProblem(c.pad)
    assert.equal(problem === null, c.ok, problem ?? 'accepted')
  })
}

test('every preset uses each sensing cell exactly once and never cell 5', () => {
  for (const [id, groups] of Object.entries(PRESETS)) {
    const cells = groups.flatMap(g => Object.values(g.cells)).sort((a, b) => a - b)
    assert.deepEqual(cells, [...SENSING_CELLS], id)
  }
  assert.deepEqual(PRESETS.cross2.map(g => g.cells), [{ front: 1, left: 7, right: 3, back: 9 }, { front: 2, left: 4, right: 6, back: 8 }])
  assert.deepEqual(PRESETS.pairs4.map(g => g.cells), [{ left: 1, right: 2 }, { left: 3, right: 6 }, { left: 9, right: 8 }, { left: 7, right: 4 }])
})

test('normalizePad fills defaults: one player on the whole mat without the field, as many as the largest layout seats otherwise', () => {
  assert.deepEqual(normalizePad(undefined).layouts.map(l => l.id), ['full'])
  assert.deepEqual(normalizePad(undefined).players, { min: 1, max: 1 })
  const pad = normalizePad({ layouts: ['cross2', 'pairs4'] })
  assert.deepEqual(pad.players, { min: 1, max: 4 })
  assert.equal(pad.checkin, 'host')
})

test('bootConfig picks the asked layout and player count, and falls back to the first layout and the most players', () => {
  const pad = { layouts: ['cross2', 'pairs4'], players: { min: 2, max: 3 } }
  assert.deepEqual(bootConfig(pad, {}).seats, [0, 1])
  assert.equal(bootConfig(pad, {}).layout.id, 'cross2')
  assert.deepEqual(bootConfig(pad, { layoutId: 'pairs4' }).seats, [0, 1, 2])
  assert.deepEqual(bootConfig(pad, { layoutId: 'pairs4', players: 2 }).seats, [0, 1])
  assert.deepEqual(bootConfig(pad, { layoutId: 'pairs4', players: 9 }).seats, [0, 1, 2])
  assert.equal(bootConfig(pad, { layoutId: 'nope' }).layout.id, 'cross2')
  assert.equal(bootConfig(undefined, { layoutId: 'cross2', players: 2 }).layout.id, 'full')
})

test('bootConfig seats the groups asked for, in that order, and ignores a list the game does not allow', () => {
  const pad = { layouts: ['cross2', 'pairs4'], players: { min: 1, max: 3 } }
  assert.deepEqual(bootConfig(pad, { seats: [1] }).seats, [1])
  assert.deepEqual(bootConfig(pad, { seats: [1, 0] }).seats, [1, 0])
  assert.deepEqual(bootConfig(pad, { layoutId: 'pairs4', seats: [3, 0] }).seats, [3, 0])
  assert.deepEqual(bootConfig(pad, { seats: [1, 0], players: 1 }).seats, [1, 0], 'seats win over players')
  for (const bad of [[], [2], [0, 0], [-1], [0.5], 'x', [0, 1, 2]]) assert.deepEqual(bootConfig(pad, { seats: bad }).seats, [0, 1], JSON.stringify(bad))
})

test('the preview server starts the runtime in the layout of the page address, and reads a bad pad as one player', async () => {
  const { startGameServer } = await import('../src/core/server.js')
  const page = Buffer.from('<!doctype html><html><head><title>x</title></head><body></body></html>')
  const serve = async (pad) => startGameServer({
    source: async (path) => (path === 'index.html' ? page : null),
    manifest: async () => Buffer.from(JSON.stringify({ pad })),
  })
  const good = await serve({ layouts: ['cross2', 'pairs4'] })
  try {
    const html = await (await fetch(`${good.url}?layout=pairs4&players=3&x=<script>`)).text()
    assert.match(html, /<head><script src="\/__motionpad\/runtime\.js\?layout=pairs4&players=3"><\/script>/)
    const plain = await (await fetch(good.url)).text()
    assert.match(plain, /<script src="\/__motionpad\/runtime\.js"><\/script>/)
    const js = await (await fetch(`${good.origin}/__motionpad/runtime.js?layout=pairs4&players=3`)).text()
    const boot = JSON.parse(/^window\.__mpBoot=(.*);\n/.exec(js)[1])
    assert.equal(boot.layout.id, 'pairs4')
    assert.deepEqual(boot.seats, [0, 1, 2])
    const seated = await (await fetch(`${good.origin}/__motionpad/runtime.js?layout=pairs4&seats=3,0`)).text()
    assert.deepEqual(JSON.parse(/^window\.__mpBoot=(.*);\n/.exec(seated)[1]).seats, [3, 0])
    const html2 = await (await fetch(`${good.url}?layout=pairs4&seats=3,0&x=1`)).text()
    assert.match(html2, /runtime\.js\?layout=pairs4&seats=3%2C0"/)
    const first = await (await fetch(`${good.origin}/__motionpad/runtime.js`)).text()
    assert.equal(JSON.parse(/^window\.__mpBoot=(.*);\n/.exec(first)[1]).layout.id, 'cross2')
  } finally {
    await good.close()
  }
  const bad = await serve({ layouts: ['nope'] })
  try {
    const js = await (await fetch(`${bad.origin}/__motionpad/runtime.js?layout=nope`)).text()
    assert.equal(JSON.parse(/^window\.__mpBoot=(.*);\n/.exec(js)[1]).layout.id, 'full')
  } finally {
    await bad.close()
  }
})

test('a project whose game.json has a wrong pad is refused before anything is packed', async () => {
  const { mkdtemp, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { readProjectConfig } = await import('../src/core/package.js')
  const dir = await mkdtemp(join(tmpdir(), 'mpstudio-pad-'))
  await writeFile(join(dir, 'game.json'), JSON.stringify({ id: 'x', title: 'x', version: '1', entry: 'index.html', pad: { layouts: ['cross2'], players: { min: 1, max: 5 } } }))
  await assert.rejects(readProjectConfig(dir), /pad\.players\.max/)
})
