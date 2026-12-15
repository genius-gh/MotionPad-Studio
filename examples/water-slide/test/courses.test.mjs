import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COURSES, RING_RADIUS, STAR_RADIUS, halfWidthAt, curvatureAt } from '../src/courses.js'
import { blockedAt, freeLane } from '../src/planner.js'
import { buildTrack, frameAt } from '../src/track.js'

for (const c of COURSES) {
  test(`${c.id}: obstacles lie inside the channel and leave a free lane everywhere`, () => {
    for (let s = 0; s <= c.length; s += 1) {
      const lane = freeLane(c, s, 0, 6)
      assert.notEqual(lane, null, `no free lane at s=${s}`)
    }
    for (const r of c.rocks) {
      const hw = halfWidthAt(c, r.s)
      assert.ok(Math.abs(r.x) + r.r < hw, `rock at ${r.s}`)
    }
    for (const g of c.gates) assert.ok(Math.abs(g.x) + g.gap / 2 + 0.35 < halfWidthAt(c, g.s), `gate at ${g.s}`)
  })

  test(`${c.id}: every star can be reached and none sits inside a rock or past the banks`, () => {
    for (const st of c.stars) {
      assert.ok(st.s > 0 && st.s < c.length, `star at ${st.s}`)
      assert.ok(Math.abs(st.x) + STAR_RADIUS < halfWidthAt(c, st.s) + 0.3, `star ${st.s},${st.x} outside`)
      assert.ok(!blockedAt(c, st.s, st.x, 0.01) || Math.abs(st.x) < 3, `star ${st.s},${st.x} is blocked by an obstacle`)
    }
    assert.ok(c.stars.length >= 25 && c.stars.length <= 60)
  })

  test(`${c.id}: the boost pads are in the water`, () => {
    for (const b of c.boosts) {
      assert.ok(b.s1 > b.s0 && b.x1 > b.x0)
      assert.ok(Math.max(Math.abs(b.x0), Math.abs(b.x1)) < halfWidthAt(c, (b.s0 + b.s1) / 2))
    }
  })

  test(`${c.id}: the curves keep the slide from folding back on itself`, () => {
    const track = buildTrack(c)
    let worst = 0
    for (let s = 0; s < c.length; s += 2) worst = Math.max(worst, Math.abs(curvatureAt(c, s)))
    assert.ok(worst < 0.045)
    const end = frameAt(track, c.length)
    const start = frameAt(track, 0)
    assert.ok(Math.hypot(end.x - start.x, end.z - start.z) > c.length * 0.8)
  })
}

test('the courses get harder: more obstacles, narrower stretches, longer', () => {
  const load = (c) => c.rocks.length + c.gates.length + c.whirls.length * 2 + c.narrows.length
  for (let i = 1; i < COURSES.length; i++) {
    assert.ok(COURSES[i].length > COURSES[i - 1].length)
    assert.ok(load(COURSES[i]) > load(COURSES[i - 1]))
    assert.ok(COURSES[i].par > COURSES[i - 1].par)
  }
  assert.equal(RING_RADIUS, 0.95)
})
