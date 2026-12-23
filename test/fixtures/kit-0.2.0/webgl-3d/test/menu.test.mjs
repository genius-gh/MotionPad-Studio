import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMenu, presetSeats } from '../src/menu.js'

const down = (player, key) => ({ type: 'down', player, key })
const seats = presetSeats('cross2', [{ player: 0 }, { player: 1 }])

test('the first player to step leads; their step only claims the lead', () => {
  const menu = createMenu({ seats, options: ['normal', 'short'] })
  assert.deepEqual(menu.feed(down(1, 'left')), [{ type: 'captain', player: 1, changed: false }])
  assert.equal(menu.focus, 'normal')
})

test('only the captain moves the menu; anyone else just waves', () => {
  const menu = createMenu({ seats, options: ['normal', 'short'], captain: 0 })
  assert.deepEqual(menu.feed(down(1, 'right')), [{ type: 'wave', player: 1 }])
  assert.deepEqual(menu.feed(down(0, 'right')), [{ type: 'move', dir: 1, focus: 'short' }])
  assert.deepEqual(menu.feed(down(0, 'front')), [{ type: 'confirm', id: 'short' }])
})

test('a touch picks an option for anyone, and one seated player shows no marker', () => {
  const menu = createMenu({ seats: presetSeats('full', [{ player: 0 }]), options: ['normal', 'short'] })
  assert.equal(menu.showMarker, false)
  assert.deepEqual(menu.pointer('short'), [{ type: 'confirm', id: 'short' }])
})
