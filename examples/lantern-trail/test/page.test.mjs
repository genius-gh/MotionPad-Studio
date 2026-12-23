// src/main.js on a page that is not one (fake-page.mjs): what a browser would run, without a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPage } from './fake-page.mjs'

const page = await openPage()
const step = (key) => { page.feed('down', { player: 0, key, strength: 1 }); page.feed('up', { player: 0, key }) }

test('each animation frame draws one picture', () => {
  page.frames(5)
  const before = page.canvas.drawn.pictures
  page.frames(60)
  assert.equal(page.canvas.drawn.pictures - before, 60)
  assert.ok(Math.abs(page.probe().frameMs - 1000 / 60) < 1, `the frame time it reports: ${page.probe().frameMs}`)
})

test('a lost picture: the run waits, everything is loaded again, and the run goes on', async () => {
  step('front')
  page.frames(200)
  assert.equal(page.probe().state, 'stage/0/play')
  page.feed('down', { player: 0, key: 'right', strength: 1 })
  const { score } = page.probe()
  const textures = page.canvas.made.texture
  page.canvas.fire('webglcontextlost')
  assert.equal(page.canvas.drawn.kept, true, 'the browser is told that the game wants it back')
  page.frames(300)
  await page.settle()
  assert.equal(page.probe().score, score, 'no star is collected in the dark')
  assert.deepEqual([page.probe().next, page.probe().shown], [[], []], 'and no step is asked for')
  page.canvas.fire('webglcontextrestored')
  await page.settle()
  assert.equal(page.canvas.made.texture - textures, textures, 'all pictures again')
  const pictures = page.canvas.drawn.pictures
  page.frames(120)
  assert.equal(page.canvas.drawn.pictures - pictures, 120)
  assert.ok(page.probe().score > score, 'walking on')
})

test('lost again while it loads: from the start again', async () => {
  page.canvas.fire('webglcontextlost')
  page.canvas.fire('webglcontextrestored')
  page.canvas.fire('webglcontextlost')
  await page.settle()
  assert.deepEqual(page.probe().shown, [])
  page.canvas.fire('webglcontextrestored')
  await page.settle()
  const pictures = page.canvas.drawn.pictures
  page.frames(10)
  assert.equal(page.canvas.drawn.pictures - pictures, 10)
})

const back = async (times) => {
  const { made, drawn, errors } = page.canvas
  const before = made.texture
  page.canvas.fire('webglcontextlost')
  for (let i = 0; i < times; i++) {
    page.frames(20)
    page.canvas.fire('webglcontextrestored', { again: true })
    await page.settle()
    page.canvas.fire('webglcontextlost')
    await page.settle()
    assert.deepEqual(page.probe().shown, [], 'still dark')
  }
  page.canvas.fire('webglcontextrestored')
  await page.settle()
  const pictures = drawn.pictures
  page.frames(10)
  assert.equal(drawn.pictures - pictures, 10)
  assert.deepEqual(errors, [])
  return made.texture - before
}

test('lost again at the moment it comes back, once or three times running: it is there after the last time, loaded once', async () => {
  const once = await back(0)
  assert.equal(await back(1), once)
  assert.equal(await back(3), once)
})

test('the same while the game is paused', async () => {
  page.feed('pause')
  const once = await back(0)
  assert.equal(await back(2), once)
  const { score } = page.probe()
  page.frames(60)
  assert.equal(page.probe().score, score, 'the pause goes on')
  page.feed('resume')
  page.frames(60)
  assert.deepEqual(page.canvas.errors, [])
})
