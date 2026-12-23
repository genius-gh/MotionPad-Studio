// The renderer on a context that only remembers what was asked of it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGL } from '../src/render/gl.js'
import { fakeCanvas } from './fake-page.mjs'

test('a context that came back empty gets its program, its buffers and the plain texture again', () => {
  const canvas = fakeCanvas()
  const gl = createGL(canvas, 1920, 1080)
  const before = { ...canvas.made }
  assert.deepEqual(before, { program: 1, buffer: 2, texture: 1 })
  gl.rect(0, 0, 10, 10, 1, 1, 1)
  gl.restore()
  assert.deepEqual(canvas.made, { program: 2, buffer: 4, texture: 2 })
  canvas.bound.length = 0
  gl.rect(0, 0, 10, 10, 1, 1, 1)
  assert.deepEqual(canvas.bound, [{ texture: 2 }], 'nothing of the lost context is drawn with')
})
