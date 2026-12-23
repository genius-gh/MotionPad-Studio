import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createMenu, resolveRoles, TIMINGS } from '../kits/webgl/starter-3d/src/menu.js'
import { runCase } from './menu-vectors.mjs'
import { loadRuntime } from './runtime-harness.mjs'

const CROSS = [['front', 'left', 'right', 'back'], ['front', 'left', 'right', 'back']]
const TRIO = [['top', 'mid', 'low'], ['top', 'mid', 'low'], ['front', 'back']] // 3, 3 and 2 cells
const PAIRS = [['left', 'right'], ['left', 'right'], ['left', 'right'], ['left', 'right']]
const SOLO = [['step'], ['step'], ['step']]
const OPTIONS = ['a', 'b', 'c']
const make = (seats, extra = {}) => createMenu({ seats, options: OPTIONS, ...extra })
const down = (player, key) => ({ type: 'down', player, key })
const up = (player, key) => ({ type: 'up', player, key })
const types = (events) => events.map((e) => e.type)

test('the first seated stepper is the captain, and that step only claims', () => {
  const m = make(CROSS)
  assert.equal(m.captain, null)
  assert.deepEqual(m.feed({ type: 'down', player: null, key: 'left' }), [])
  assert.deepEqual(m.feed(down(7, 'left')), [])
  assert.equal(m.captain, null)
  assert.deepEqual(m.feed(down(1, 'right')), [{ type: 'captain', player: 1, changed: false }])
  assert.equal(m.captain, 1)
  assert.equal(m.focus, 'a')
})

test('a captain named from outside wins over the first stepper', () => {
  const m = make(CROSS, { captain: 1 })
  assert.deepEqual(m.feed(down(0, 'right')), [{ type: 'wave', player: 0 }])
  assert.equal(m.captain, 1)
})

test('fuzz: steps by anyone but the captain never move the focus, confirm, go back or leave', () => {
  let seed = 12345
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  for (const [seats, captain] of [[CROSS, 0], [TRIO, 1], [PAIRS, 2], [SOLO, 0]]) {
    const m = make(seats, { captain })
    const others = seats.map((_, p) => p).filter((p) => p !== captain)
    for (let i = 0; i < 2000; i++) {
      const p = others[Math.floor(random() * others.length)]
      const names = seats[p]
      const key = names[Math.floor(random() * names.length)]
      const events = [...m.feed(down(p, key)), ...m.tick(random() * 700), ...m.feed(up(p, key))]
      assert.ok(events.every((e) => e.type === 'wave' && e.player === p), JSON.stringify(events))
      assert.equal(m.focus, 'a')
    }
  }
})

test('four cells: left and right move round the list, front confirms, back goes back', () => {
  const m = make(CROSS, { captain: 0 })
  assert.equal(m.scheme, 'dpad')
  assert.deepEqual(m.feed(down(0, 'right')), [{ type: 'move', dir: 1, focus: 'b' }])
  assert.deepEqual(m.feed(down(0, 'left')), [{ type: 'move', dir: -1, focus: 'a' }])
  assert.deepEqual(m.feed(down(0, 'left')), [{ type: 'move', dir: -1, focus: 'c' }])
  assert.deepEqual(m.feed(down(0, 'front')), [{ type: 'confirm', id: 'c' }])
  assert.deepEqual([...m.feed(down(0, 'back')), ...m.feed(up(0, 'back'))], [{ type: 'back' }])
})

test('the full layout uses the cross of cells 4 6 2 8 and ignores the corners', () => {
  const names = ['1', '2', '3', '4', '6', '7', '8', '9']
  assert.deepEqual(resolveRoles(names).roles, { prev: '4', next: '6', confirm: '2', back: '8' })
  const m = make([names], { captain: 0 })
  assert.deepEqual(m.feed(down(0, '1')), [])
  assert.deepEqual(m.feed(down(0, '6')), [{ type: 'move', dir: 1, focus: 'b' }])
})

test('three cells: first is previous, last is next, the middle confirms; a custom layout of 3, 3 and 2 cells', () => {
  const m = make(TRIO, { captain: 0 })
  assert.equal(m.scheme, 'three')
  assert.deepEqual(m.feed(down(0, 'low')), [{ type: 'move', dir: 1, focus: 'b' }])
  assert.deepEqual(m.feed(down(0, 'top')), [{ type: 'move', dir: -1, focus: 'a' }])
  assert.deepEqual(m.feed(down(0, 'mid')), [{ type: 'confirm', id: 'a' }])
  assert.deepEqual(m.feed(down(2, 'front')), [{ type: 'wave', player: 2 }])
  const two = make(TRIO, { captain: 2 })
  assert.equal(two.scheme, 'pair')
  assert.deepEqual(two.feed(down(2, 'back')), [])
  assert.deepEqual(two.tick(TIMINGS.chordMs + 1), [{ type: 'move', dir: 1, focus: 'b' }])
  two.feed(down(2, 'front'))
  assert.deepEqual(two.tick(TIMINGS.chordMs + 1), [{ type: 'move', dir: -1, focus: 'a' }])
})

test('two cells: one cell moves after the chord window, both together confirm, standing still does nothing', () => {
  const m = make(PAIRS, { captain: 2 })
  assert.equal(m.scheme, 'pair')
  assert.deepEqual(m.feed(down(2, 'right')), [], 'the move waits one chord window')
  assert.deepEqual(m.tick(TIMINGS.chordMs), [])
  assert.deepEqual(m.tick(1), [{ type: 'move', dir: 1, focus: 'b' }])
  assert.deepEqual(m.tick(60000), [], 'standing still never confirms')
  m.feed(down(2, 'right'))
  m.tick(TIMINGS.chordMs - 10)
  assert.deepEqual(m.feed(down(2, 'left')), [{ type: 'confirm', id: 'b' }], 'a chord confirms the option focused before the first foot')
  assert.deepEqual(m.tick(1000), [], 'neither half of a chord moves afterwards')
  assert.equal(m.focus, 'b')
})

test('two cells: the chord works in either order, the first foot may lift, two moves in a row both land', () => {
  const m = make(PAIRS, { captain: 0 })
  m.feed(down(0, 'left'))
  m.feed({ type: 'up', player: 0, key: 'left' })
  m.tick(20)
  assert.deepEqual(m.feed(down(0, 'right')), [{ type: 'confirm', id: 'a' }])
  m.feed(down(0, 'right'))
  m.tick(TIMINGS.chordMs + 1)
  m.feed(down(0, 'left'))
  assert.deepEqual(m.tick(TIMINGS.chordMs + 1), [{ type: 'move', dir: -1, focus: 'a' }])
  m.feed(down(0, 'right'))
  assert.deepEqual(m.feed(down(0, 'right')), [{ type: 'move', dir: 1, focus: 'b' }], 'the same cell again is a second move, not a chord')
  assert.deepEqual(m.tick(TIMINGS.chordMs + 1), [{ type: 'move', dir: 1, focus: 'c' }])
  m.feed(down(0, 'left'))
  m.tick(TIMINGS.chordMs + 1)
  assert.deepEqual(m.feed(down(0, 'right')), [], 'too late for a chord: the second foot is a move of its own')
})

test('two cells: a touch, a new page or a captain change drops a waiting half chord; the claiming step is not half of one', () => {
  const t = make(PAIRS, { captain: 0 })
  t.feed(down(0, 'right'))
  t.pointer('c')
  assert.deepEqual(t.tick(1000), [])
  t.feed(down(0, 'right'))
  t.setPage({ options: ['x', 'y'] })
  assert.deepEqual(t.tick(1000), [])
  const c = make(PAIRS)
  assert.deepEqual(types(c.feed(down(1, 'left'))), ['captain'])
  assert.deepEqual(c.feed(down(1, 'right')), [], 'the claim made the captain only; this is a move')
  assert.deepEqual(c.tick(TIMINGS.chordMs + 1), [{ type: 'move', dir: 1, focus: 'b' }])
  c.feed(down(1, 'right'))
  c.setCaptain(3)
  assert.deepEqual(c.tick(TIMINGS.chordMs + 1), [])
  const one = make(PAIRS, { captain: 0, options: ['only'] })
  one.feed(down(0, 'left'))
  assert.deepEqual(one.feed(down(0, 'right')), [{ type: 'confirm', id: 'only' }])
})

test('two cells: the hint shows both tiles lit for the chord', () => {
  const m = make(PAIRS, { captain: 0 })
  assert.equal(m.hint, 'left = previous · right = next · both together = OK')
  const chord = m.hintItems.at(-1)
  assert.deepEqual(chord.key, ['left', 'right'])
  assert.deepEqual(chord.glyph.tiles.map((t) => t.lit), [true, true])
  assert.equal(chord.word, 'OK')
  m.setLang('zh-TW')
  assert.match(m.hint, /兩格一起踩＝確定/)
})

test('one cell: the foot never moves the focus, it confirms the current option, and the hint says to tap', () => {
  const m = make(SOLO, { captain: 1 })
  assert.equal(m.scheme, 'tap')
  assert.match(m.hint, /Tap the screen/)
  for (let i = 0; i < 5; i++) assert.deepEqual(types(m.feed(down(1, 'step'))), ['confirm'])
  assert.equal(m.focus, 'a')
  assert.deepEqual(m.tick(60000), [])
  assert.deepEqual(m.feed(down(0, 'step')), [{ type: 'wave', player: 0 }])
})

test('a touch on an option selects and confirms it, from any player, in every scheme', () => {
  for (const seats of [CROSS, TRIO, PAIRS, SOLO]) {
    const m = make(seats, { captain: 0 })
    assert.deepEqual(m.pointer('c'), [{ type: 'confirm', id: 'c' }])
    assert.equal(m.focus, 'c')
    assert.deepEqual(m.pointer('nope'), [])
  }
  const fresh = make(CROSS)
  assert.deepEqual(fresh.pointer('b'), [{ type: 'confirm', id: 'b' }], 'it works before anyone has stepped')
})

test('a custom layout may name which cells play which role', () => {
  const m = make(CROSS, { captain: 0, roles: { prev: 'back', next: 'front', confirm: 'left', back: 'right', leave: 'right' } })
  assert.deepEqual(m.feed(down(0, 'front')), [{ type: 'move', dir: 1, focus: 'b' }])
  assert.deepEqual(m.feed(down(0, 'left')), [{ type: 'confirm', id: 'b' }])
  assert.deepEqual(resolveRoles(['a', 'b'], { prev: 'zzz' }).roles, { prev: 'a', next: 'b' })
  assert.equal(resolveRoles(CROSS[0], { leave: 'left' }).leave, null, 'the leave cell cannot also be previous, next or confirm')
})

test('all ready: every seated player ticks any own cell; the last tick starts', () => {
  const m = make(CROSS, { mode: 'ready' })
  assert.deepEqual(types(m.feed(down(1, 'left'))), ['captain', 'ready'])
  assert.deepEqual(m.feed(down(1, 'front')), [], 'a second tick of the same player changes nothing')
  assert.deepEqual(m.feed(down(0, 'back')), [{ type: 'ready', player: 0 }, { type: 'allReady', players: [0, 1], forced: false }])
  assert.deepEqual(m.feed(down(0, 'back')), [])
})

test('all ready: after the wait the captain steps again to start with those who ticked', () => {
  const m = make(PAIRS, { mode: 'ready' })
  m.feed(down(1, 'left'))
  m.feed(down(3, 'right'))
  assert.equal(m.hint, 'Everyone: step on one of your own cells when ready')
  m.tick(TIMINGS.readyWaitMs - 1)
  assert.deepEqual(m.feed(down(1, 'left')), [], 'too early')
  m.tick(1)
  assert.match(m.hint, /Captain: step again/)
  assert.deepEqual(m.feed(down(0, 'left')), [{ type: 'ready', player: 0 }], 'a late tick by someone else still just ticks')
  assert.deepEqual(m.feed(down(1, 'left')), [{ type: 'allReady', players: [0, 1, 3], forced: true }])
  assert.deepEqual(m.ticks, [0, 1, 3])
})

test('all ready: a player who did not tick is not counted, and a non-captain cannot start it', () => {
  const m = make(PAIRS, { mode: 'ready', captain: 0 })
  m.tick(TIMINGS.readyWaitMs)
  m.feed(down(2, 'left'))
  assert.deepEqual(m.feed(down(2, 'left')), [])
  assert.deepEqual(m.feed(down(0, 'left')), [{ type: 'ready', player: 0 }])
  assert.deepEqual(m.feed(down(0, 'left')), [{ type: 'allReady', players: [0, 2], forced: true }])
})

test('a captain change swaps the scheme, flags it, and ignores steps for a moment', () => {
  const m = make(TRIO)
  m.feed(down(0, 'low'))
  assert.deepEqual(m.setCaptain(2), [{ type: 'captain', player: 2, changed: true }])
  assert.equal(m.scheme, 'pair')
  assert.equal(m.changed, true)
  assert.deepEqual(m.feed(down(2, 'back')), [])
  assert.deepEqual(m.feed(down(0, 'top')), [])
  m.tick(TIMINGS.changeIgnoreMs - 1)
  assert.deepEqual(m.feed(down(2, 'back')), [])
  m.tick(1)
  assert.equal(m.changed, false)
  assert.deepEqual(m.feed(down(2, 'back')), [])
  assert.deepEqual(types(m.tick(TIMINGS.chordMs + 1)), ['move'])
  assert.deepEqual(m.setCaptain(2), [], 'naming the same captain changes nothing')
  assert.deepEqual(m.setCaptain(9), [], 'a player who is not seated cannot lead')
})

test('the host naming the first captain is not a change; naming nobody lets the next stepper lead', () => {
  const m = make(CROSS)
  assert.deepEqual(m.setCaptain(0), [{ type: 'captain', player: 0, changed: false }])
  assert.equal(m.changed, false)
  assert.deepEqual(types(m.feed(down(0, 'right'))), ['move'])
  m.setCaptain(null)
  assert.equal(m.captain, null)
  assert.deepEqual(m.feed(down(1, 'left')), [{ type: 'captain', player: 1, changed: false }])
})

// The runtime contracts/ carried before MotionPad.captain, which hosts already out ship.
const RUNTIME_130 = readFileSync(new URL('./fixtures/motionpad-1.3.0.js', import.meta.url), 'utf8')
const PAIR_BOOT = { layout: { id: 'pairs4', groups: [{ cells: { left: 1, right: 2 } }, { cells: { left: 3, right: 6 } }, { cells: { left: 9, right: 8 } }, { cells: { left: 7, right: 4 } }] }, seats: [0, 1, 2, 3] }

test('followHostCaptain: the captain MotionPad.captain names leads from the start, and every captainchange holds at once, in a pause too', async () => {
  const { followHostCaptain } = await import('../kits/webgl/starter-3d/src/menu.js')
  const rt = loadRuntime({ boot: { ...PAIR_BOOT, captain: 0 } })
  const m = make(PAIRS)
  followHostCaptain(rt.MotionPad, (player) => m.hostCaptain(player))
  assert.equal(m.captain, 0, 'player 0 is a captain')
  rt.deliver({ t: 'pause' })
  rt.deliver({ t: 'captain', player: 3 })
  assert.equal(m.captain, 3, 'the app changes the captain while the game is paused')
  rt.deliver({ t: 'resume' })
  assert.deepEqual(m.setCaptain(1), [], 'a touch on a badge does not change the captain the host named')
  assert.equal(m.captain, 3)
  rt.deliver({ t: 'captain', player: null })
  assert.equal(m.captain, null)
  assert.deepEqual(m.setCaptain(1), [{ type: 'captain', player: 1, changed: false }])
  assert.deepEqual(rt.reported, [])
})

test('followHostCaptain on a runtime without a captain, and on a host that names nobody, leaves the game its own captain', async () => {
  const { followHostCaptain } = await import('../kits/webgl/starter-3d/src/menu.js')
  const old = loadRuntime({ source: RUNTIME_130, boot: PAIR_BOOT })
  assert.equal(old.MotionPad.runtimeVersion, '1.3.0')
  assert.throws(() => old.MotionPad.on('captainchange', () => {}), /unknown event/, 'why the member is looked for first')
  for (const rt of [old, loadRuntime({ boot: PAIR_BOOT })]) {
    const m = make(PAIRS)
    followHostCaptain(rt.MotionPad, (player) => m.hostCaptain(player))
    assert.equal(m.captain, null)
    assert.deepEqual(m.feed(down(2, 'left')), [{ type: 'captain', player: 2, changed: false }], 'the first to step leads')
    assert.deepEqual(m.setCaptain(1), [{ type: 'captain', player: 1, changed: true }], 'a touch on a badge changes it')
    const lone = make([PAIRS[0]])
    followHostCaptain(rt.MotionPad, (player) => lone.hostCaptain(player))
    assert.equal(lone.captain, 0)
  }
})

test('the host changing the captain cancels a waiting half chord and a leave hold', () => {
  const chord = make(PAIRS)
  chord.hostCaptain(0)
  chord.feed(down(0, 'right'))
  chord.hostCaptain(2)
  assert.deepEqual(chord.tick(TIMINGS.chordMs + 1), [])
  const hold = make(CROSS)
  hold.hostCaptain(0)
  hold.feed(down(0, 'back'))
  hold.tick(1000)
  hold.hostCaptain(1)
  assert.deepEqual([hold.holdProgress, hold.tick(5000)], [0, []])
})

test('feet never change the captain, and a quiet captain keeps the lead; others stepping only raise a hint', () => {
  const m = make(CROSS)
  m.feed(down(0, 'front'))
  m.tick(TIMINGS.idleMs - 1)
  m.feed(down(1, 'left'))
  assert.equal(m.idleHint, false)
  m.tick(1)
  m.feed(down(1, 'left'))
  assert.equal(m.idleHint, true)
  assert.equal(m.captain, 0)
  m.tick(TIMINGS.idleHintMs)
  assert.equal(m.idleHint, false)
  m.tick(10 * 60 * 1000)
  assert.equal(m.captain, 0)
  assert.equal(m.idleHint, false, 'quiet alone shows nothing: someone else has to step')
})

test('one seated player: no marker, and no claiming step is needed', () => {
  const m = make([CROSS[0], null])
  assert.equal(m.captain, 0)
  assert.equal(m.showMarker, false)
  assert.deepEqual(types(m.feed(down(0, 'right'))), ['move'])
  assert.deepEqual(m.feed(down(1, 'right')), [], 'an empty seat does nothing')
  assert.equal(make(CROSS, { captain: 0 }).showMarker, true)
  assert.equal(make(CROSS).showMarker, false, 'no marker until someone leads')
})

test('leaving needs the back cell held; letting go early cancels and counts as a plain back', () => {
  const m = make(CROSS, { captain: 0 })
  m.feed(down(0, 'back'))
  assert.deepEqual(m.tick(1000), [])
  assert.equal(m.holdProgress, 0.5)
  assert.deepEqual(m.feed(up(0, 'back')), [{ type: 'back' }])
  assert.equal(m.holdProgress, 0)
  m.feed(down(0, 'back'))
  assert.deepEqual(m.tick(TIMINGS.holdLeaveMs - 1), [])
  assert.deepEqual(m.tick(1), [{ type: 'leave' }])
  assert.deepEqual(m.tick(5000), [], 'it leaves once')
  assert.deepEqual(m.feed(up(0, 'back')), [], 'letting go after leaving is not a back')
  m.feed(down(0, 'back'))
  m.setCaptain(1)
  assert.equal(m.holdProgress, 0, 'a captain change cancels the hold')
})

test('without a leave cell, back is immediate', () => {
  const m = make(CROSS, { captain: 0, roles: { leave: '' } })
  assert.deepEqual(m.feed(down(0, 'back')), [{ type: 'back' }])
  assert.deepEqual(m.tick(5000), [])
})

test('the hint is written from the captain scheme, in both languages', () => {
  const en = make(CROSS, { captain: 0 })
  assert.equal(en.hint, 'left = previous · right = next · front = OK · back = back (hold 2 s = leave)')
  const zh = make(CROSS, { captain: 0, lang: 'zh-TW' })
  assert.equal(zh.hint, '左＝上一個 · 右＝下一個 · 前＝確定 · 後＝返回 (按住 2 秒＝離開)')
  assert.equal(make(PAIRS, { captain: 0, lang: 'zh-TW' }).hint, '左＝上一個 · 右＝下一個 · 兩格一起踩＝確定')
  assert.equal(make(SOLO).hint, 'The first player to step runs the menu')
})

test('a new page keeps the captain and clears focus, ticks and the wait', () => {
  const m = make(CROSS, { captain: 1 })
  m.feed(down(1, 'right'))
  m.setPage({ options: ['x', 'y'], mode: 'ready' })
  assert.deepEqual([m.captain, m.focus, m.mode], [1, 'x', 'ready'])
  m.feed(down(0, 'left'))
  m.setPage({ options: ['x', 'y'], mode: 'choose' })
  assert.deepEqual(m.ticks, [])
})

const vectors = JSON.parse(readFileSync(new URL('../kits/godot/starter/project/test/menu_vectors.json', import.meta.url), 'utf8'))
for (const c of vectors.cases) {
  test(`shared vector: ${c.name}`, () => {
    assert.deepEqual(runCase(createMenu, c), c.expect)
  })
}

test('the 2D starter ships the same menu module and menu picture as the 3D starter', () => {
  const read = (p) => readFileSync(new URL(`../kits/webgl/${p}`, import.meta.url))
  for (const file of ['menu.js', 'menu-ui.js']) assert.ok(read(`starter-2d/src/${file}`).equals(read(`starter-3d/src/${file}`)), file)
})

test('presetSeats gives the position names of a preset for the seated players only', async () => {
  const { presetSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
  assert.deepEqual(presetSeats('cross2', [{ player: 0 }, { player: 1 }]), CROSS)
  assert.deepEqual(presetSeats('pairs4', [{ player: 2 }]), [[], [], ['left', 'right']])
  assert.deepEqual(presetSeats('mine', [{ player: 0 }]), [[]])
})

test('a seat marker follows the mat group, and falls back to the player index when a host sends no group', async () => {
  const { seatGroups, seatMarker, SEAT_FILLS, SEAT_SHAPES } = await import('../kits/webgl/starter-3d/src/menu.js')
  // One person checked in on the second cross of cross2: player 0, group 1, drawn as seat 2.
  const lone = [{ player: 0, group: 1 }]
  assert.deepEqual(seatGroups(lone), [1])
  assert.deepEqual(seatMarker(1), { number: 2, colour: SEAT_FILLS[1], shape: 'square', ring: false })
  assert.deepEqual(seatMarker(0), { number: 1, colour: SEAT_FILLS[0], shape: 'circle', ring: false })
  const m = make(CROSS, { groups: seatGroups(lone) })
  assert.deepEqual(m.marker(0), seatMarker(1))
  assert.equal(m.group(0), 1)
  // Seats [1, 0]: player 0 stands on group 1, player 1 on group 0.
  assert.deepEqual(seatGroups([{ player: 0, group: 1 }, { player: 1, group: 0 }]), [1, 0])
  // An older host: no group, so the player's own index stands in.
  assert.deepEqual(seatGroups([{ player: 0 }, { player: 1 }]), [0, 1])
  assert.deepEqual(make(CROSS).marker(1), seatMarker(1))
  // Groups 5 to 8 repeat colours and shapes and add a ring; shapes and colours cycle together.
  assert.deepEqual(seatMarker(4), { number: 5, colour: SEAT_FILLS[0], shape: SEAT_SHAPES[0], ring: true })
  assert.equal(new Set(Array.from({ length: 4 }, (_, g) => seatMarker(g).shape)).size, 4)
})

test('presetSeats picks position names by group when the host sends one', async () => {
  const { presetSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
  assert.deepEqual(presetSeats('cross2', [{ player: 0, group: 1 }]), [CROSS[0]])
  assert.deepEqual(presetSeats('full', [{ player: 0, group: 0 }]), [['1', '2', '3', '4', '6', '7', '8', '9']])
})

test('cells named by a digit read as directions in the hint, never as numbers', () => {
  const m = make([['1', '2', '3', '4', '6', '7', '8', '9']])
  assert.equal(m.hint, 'left = previous · right = next · front = OK · back = back (hold 2 s = leave)')
  assert.match(make([['1', '2', '3', '4', '6', '7', '8', '9']], { lang: 'zh-TW' }).hint, /^左＝上一個/)
})

test('the menu hint for every preset layout names no cell number, and lights the tile to step', async () => {
  const { presetSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
  const players = Array.from({ length: 8 }, (_, player) => ({ player }))
  // Seconds in the hint ("hold 2 s", "按住 2 秒") are digits too; only a cell number is wrong.
  const noSeconds = (text) => text.replace(/\d+(\.\d+)? ?(s|秒)/g, '')
  for (const layout of ['full', 'cross2', 'pairs4', 'solo8']) {
    for (const lang of ['en', 'zh-TW', 'zh-Hans', 'ja']) {
      const m = make(presetSeats(layout, players), { captain: 0, lang })
      assert.doesNotMatch(noSeconds(m.hint), /\d/, `${layout} ${lang}: ${m.hint}`)
      const stepped = m.hintItems.filter((i) => i.key !== null)
      assert.ok(stepped.length > 0, `${layout} ${lang} names a tile to step`)
      for (const i of stepped) {
        assert.doesNotMatch(noSeconds(i.word), /\d/, `${layout} ${lang}: ${i.word}`)
        const keys = Array.isArray(i.key) ? i.key : [i.key]
        assert.deepEqual(i.glyph.tiles.filter((t) => t.lit).length, keys.length, `${layout} ${lang} ${i.key} lights the tiles to step`)
      }
      assert.equal(m.hint, m.hintItems.map((i) => i.text).join(' · '))
    }
  }
})

test('tileGlyph draws a seat as it lies, the home spot faded, and gives up on names it cannot place', async () => {
  const { tileGlyph } = await import('../kits/webgl/starter-3d/src/menu.js')
  const lit = (g) => g.tiles.filter((t) => t.lit).map((t) => [t.x, t.y])
  const cross = tileGlyph(['front', 'left', 'right', 'back'], 'front')
  assert.deepEqual([cross.cols, cross.rows, cross.home, lit(cross)], [3, 3, [1, 1], [[1, 0]]])
  const pair = tileGlyph(['left', 'right'], 'right')
  assert.deepEqual([pair.cols, pair.rows, pair.home, lit(pair)], [3, 1, [1, 0], [[2, 0]]])
  const full = tileGlyph(['1', '2', '3', '4', '6', '7', '8', '9'], '7')
  assert.deepEqual([full.cols, full.rows, full.tiles.length, lit(full)], [3, 3, 8, [[0, 2]]])
  assert.deepEqual(tileGlyph(['step'], 'step'), { cols: 1, rows: 1, home: null, tiles: [{ x: 0, y: 0, lit: true }] })
  assert.equal(tileGlyph(['top', 'mid', 'low'], 'top'), null)
  assert.equal(tileGlyph(['left', 'right'], 'front'), null)
})

const glyphs = JSON.parse(readFileSync(new URL('../kits/godot/starter/project/test/glyph_vectors.json', import.meta.url), 'utf8'))
for (const c of glyphs.cases) {
  test(`shared glyph vector: ${c.name}`, async () => {
    const { setupSeat, tileGlyph } = await import('../kits/webgl/starter-3d/src/menu.js')
    const seat = setupSeat(glyphs.padSetup, c.layout, c.group, c.cells)
    assert.equal(seat !== null, c.placed)
    assert.deepEqual(tileGlyph(Object.keys(c.cells), c.key, seat), c.expect)
  })
}

// A setupSeats result as the vectors write it: numbers to 4 decimals, null for no seat.
const r4 = (v) => Math.round(v * 10000) / 10000 + 0
const shownSeat = (s) => s && { turn: s.turn, home: s.home.map(r4), spots: Object.fromEntries(Object.entries(s.spots).map(([k, p]) => [k, p.map(r4)])) }

for (const c of glyphs.seats) {
  test(`shared seat vector: ${c.name}`, async () => {
    const { setupSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
    assert.deepEqual(setupSeats(glyphs.padSetup, c.layout, c.players, c.table).map(shownSeat), c.expect)
  })
}

test('setupSeats takes MotionPad.players as the runtime builds it, with the layout\'s table', async () => {
  const { setupSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
  const c = glyphs.seats[0]
  const rt = loadRuntime({ mode: 'host', boot: { layout: { id: c.layout, groups: c.table.map((cells) => ({ cells })) }, seats: [1] } })
  assert.deepEqual(JSON.parse(JSON.stringify(rt.MotionPad.players)), c.players, 'the vector\'s players are the runtime\'s')
  assert.deepEqual(setupSeats(glyphs.padSetup, rt.MotionPad.layout, rt.MotionPad.players, c.table).map(shownSeat), c.expect)
})

test('with setupSeats the hint bar draws the captain\'s seat as pad-setup.json lays it out; without, as before', async () => {
  const { createMenu, setupSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
  const table = glyphs.seats[1].table
  const names = Object.keys(table[0])
  const laid = createMenu({ seats: [names], options: ['a', 'b'], setup: setupSeats(glyphs.padSetup, 'diag2', [{ player: 0, group: 0, cells: Object.values(table[0]) }], table) })
  const glyph = laid.hintItems.find((i) => i.glyph)?.glyph
  assert.equal(glyph.turn, 45)
  assert.equal(glyph.tiles.filter((t) => t.lit).length, 1)
  assert.deepEqual(setupSeats(glyphs.padSetup, 'diag2', [{ player: 1, group: 0, cells: Object.values(table[0]) }], table).map((s) => s && s.home), [null, [1, 1]])
  const plain = createMenu({ seats: [names], options: ['a', 'b'] })
  assert.ok(plain.hintItems.every((i) => i.glyph === null), 'a custom layout without the file is words only')
})

// The same pairs as the GDScript test of pick_lang.
const PICKS = [
  ['zh-TW', 'zh-TW'], ['zh-Hant', 'zh-TW'], ['zh-HK', 'zh-TW'], ['zh_MO', 'zh-TW'], ['zh-Hant-CN', 'zh-TW'],
  ['zh', 'zh-Hans'], ['zh-CN', 'zh-Hans'], ['zh_SG', 'zh-Hans'], ['zh-Hans', 'zh-Hans'], ['zh-Hans-TW', 'zh-Hans'],
  ['ja', 'ja'], ['ja-JP', 'ja'], ['JA_jp', 'ja'], ['en-US', 'en'], ['fr', 'en'], ['jav', 'en'], ['', 'en'],
]

test('pickLang maps a language tag to the menu words: script first, then region, else English', async () => {
  const { pickLang } = await import('../kits/webgl/starter-3d/src/menu.js')
  for (const [tag, want] of PICKS) assert.equal(pickLang(tag), want, tag)
  for (const none of [undefined, null, 7]) assert.equal(pickLang(none), 'en')
})

test('the captain has one name in each language, the one the player app uses', () => {
  const words = { en: /captain/i, 'zh-TW': /隊長/, 'zh-Hans': /队长/, ja: /キャプテン/ }
  for (const [lang, word] of Object.entries(words)) {
    const m = make(PAIRS, { captain: 0, lang, mode: 'ready' })
    m.feed(down(0, 'left'))
    m.tick(TIMINGS.readyWaitMs)
    for (const text of [m.idleText, m.hint]) assert.match(text, word, lang)
  }
})

test('every menu language has every word: no hint or idle text says undefined', async () => {
  const { presetSeats } = await import('../kits/webgl/starter-3d/src/menu.js')
  for (const lang of ['en', 'zh-TW', 'zh-Hans', 'ja']) {
    const texts = []
    for (const seats of [CROSS, [['1', '2', '3', '4', '6', '7', '8', '9']], [['left', 'right']], [['step']], [['top', 'mid', 'low']]]) {
      const m = make(seats, { captain: 0, lang, roles: { leave: seats[0].at(-1) } })
      texts.push(m.hint, m.idleText, make(seats, { lang }).hint)
      m.setPage({ options: ['go'], mode: 'ready' })
      texts.push(m.hint)
    }
    texts.push(make(presetSeats('full', [{ player: 0 }]), { captain: 0, lang }).hint)
    for (const t of texts) {
      assert.equal(typeof t, 'string', lang)
      assert.doesNotMatch(t, /undefined|\[object|NaN/, `${lang}: ${t}`)
    }
  }
})
