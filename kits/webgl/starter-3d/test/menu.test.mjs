import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMenu, followHostCaptain, presetSeats } from '../src/menu.js'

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

// The part of window.MotionPad the captain needs, as a host that names one has it.
function fakeHost(captain) {
  const listeners = []
  return {
    captain,
    on(type, fn) { assert.equal(type, 'captainchange'); listeners.push(fn) },
    name(player) { this.captain = player; for (const fn of listeners) fn({ type: 'captainchange', player }) },
  }
}

test('the captain the host names leads, a change holds at once, and a touch on a badge does not undo it', () => {
  const menu = createMenu({ seats, options: ['normal', 'short'] })
  const host = fakeHost(0)
  followHostCaptain(host, (player) => menu.hostCaptain(player))
  assert.equal(menu.captain, 0)
  assert.deepEqual(menu.feed(down(1, 'left')), [{ type: 'wave', player: 1 }])
  host.name(1)
  assert.equal(menu.captain, 1)
  assert.deepEqual(menu.setCaptain(0), [])
  assert.equal(menu.captain, 1)
})

test('an app without MotionPad.captain, or one that names nobody, leaves the lead with the first to step', () => {
  const older = { on(type) { throw new TypeError(`unknown event ${type}`) } }
  for (const host of [older, fakeHost(null)]) {
    const menu = createMenu({ seats, options: ['normal', 'short'] })
    followHostCaptain(host, (player) => menu.hostCaptain(player))
    menu.feed(down(1, 'left'))
    assert.equal(menu.captain, 1)
    menu.setCaptain(0)
    assert.equal(menu.captain, 0)
  }
})

test('a new page ignores steps for a moment, so feet still moving cannot step the results away', () => {
  const menu = createMenu({ seats, options: ['normal', 'short'], captain: 0 })
  menu.setPage({ options: ['again', 'title'] })
  assert.deepEqual(menu.feed(down(0, 'front')), [])
  menu.tick(1500)
  assert.deepEqual(menu.feed(down(0, 'front')), [{ type: 'confirm', id: 'again' }])
})

test('a touch picks an option for anyone, and one seated player shows no marker', () => {
  const menu = createMenu({ seats: presetSeats('full', [{ player: 0 }]), options: ['normal', 'short'] })
  assert.equal(menu.showMarker, false)
  assert.deepEqual(menu.pointer('short'), [{ type: 'confirm', id: 'short' }])
})
