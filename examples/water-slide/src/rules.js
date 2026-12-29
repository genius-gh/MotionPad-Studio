// The whole game as plain data and a fixed time step: no DOM, no three.js, no sound. The page
// feeds it mat events and a clock, and reads the state and the events it emits. A test can play
// a full run without a browser.
//
//   feed(event)  one MotionPad event ({ type, cell, player, t, strength }); only pushes during a run
//                (the menus and the everyone-ready page live in flow.js)
//   tick(t)      advance to time t (milliseconds, the clock the events use) in 1/60 s steps
//   state()      the live state object (read only)
//   drain()      the events emitted since the last call
import { COURSES, RING_RADIUS, STAR_RADIUS, curvatureAt, currentAt, halfWidthAt, starTotal } from './courses.js'
import { directionsFor, pushVector } from './pad-map.js'
import { blockedAt, freeLane } from './planner.js'

export const STEP_MS = 1000 / 60
const DT = STEP_MS / 1000

export const TUNING = Object.freeze({
  // input
  cellDebounceMs: 50, // one foot bouncing on one cell is one step
  seatDebounceMs: 90, // two cells of one player this close are one hop
  syncWindowMs: 150, // steps by different players this close add up
  syncBonus: 1.3,
  minPower: 0.45, // mashing never gives less than this share of a stroke
  fullStrokeGapS: 0.49, // the gap between one player's steps that gives a full stroke
  weakStroke: 0.7, // a stroke under this share is weak: enough of them bring the tip to slow down
  teamScale: [1, 1.5, 1.35, 1.15, 1],
  // water and ring
  dragForward: 0.9,
  dragSide: 1.25,
  centrifugal: 1,
  driveImpulse: 1.5,
  sideImpulse: 2.4,
  spinImpulse: 1.5,
  minSpeed: 2,
  maxSpeed: 10.5,
  boostSpeed: 11.5,
  boostAcceleration: 14,
  wallLoss: 0.9,
  rockLoss: 0.55,
  postLoss: 0.8,
  invulnerableS: 0.9,
  resumeGraceS: 1.6,
  // help for a team that struggles; it only steers around rocks and posts, never off a bank
  idleAfterS: 12,
  assistPerMissing: 0.1,
  assistPerBump: 0.06,
  assistDecayPerS: 0.02,
  assistMax: 0.35,
  assistGain: 1.4,
  towAfterPar: 1.8,
  // flow
  introPoolM: 10,
  introShortS: 2.8,
  countdownS: 3.4,
  finishS: 3.6,
  resultsLockS: 2.4,
  summaryLockS: 3,
  titleLockS: 0.6,
  finishSpeed: 7.5,
  stuckAfterS: 3.5,
  maxCatchUpMs: 250,
})

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function scoreOf({ stars, bumps, syncs, timeS, par }) {
  const timeBonus = Math.max(0, Math.round((par * 1.5 - timeS) * 20))
  return Math.max(0, 1000 + stars * 120 + timeBonus + syncs * 10 - bumps * 60)
}

export function medalsOf({ stars, starsTotal, bumps, timeS, par, smoothMax }) {
  return { time: timeS <= par, stars: stars >= Math.ceil(starsTotal * 0.6), smooth: bumps <= smoothMax }
}

export function createRules({ seats = [], courses = COURSES, options = {} } = {}) {
  let seatList = seats.map(s => ({ player: s.player, group: s.group ?? s.player, cells: [...s.cells] }))
  let calm = options.calm === true
  let simMs = null
  let paused = false
  const events = []
  const emit = (e) => events.push(e)
  const lastDown = new Map()
  const bests = courses.map(() => null)
  let introSeen = false

  const st = {
    mode: 'title',
    modeT: 0,
    paused: false,
    courseIndex: 0,
    course: courses[0],
    s: 0, x: 0, v: 0, vx: 0, yaw: 0, yawRate: 0,
    timeS: 0,
    bumps: 0,
    stars: 0,
    starsTotal: starTotal(courses[0]),
    syncs: 0,
    collected: [],
    inBoost: false,
    invulnerable: 0,
    grace: 0,
    assist: 0,
    bumpAssist: 0,
    countdown: 0,
    introShort: false,
    seats: [],
    result: null,
    bests,
    calm,
    pushes: 0,
  }

  const pushState = []
  let recent = []
  let lastSyncT = -1e9

  function rebuildSeats() {
    while (pushState.length < seatList.length) pushState.push({ lastT: -1e9, pushes: 0, idle: false, active: simMs ?? 0 })
    pushState.length = seatList.length
    const deg = directionsFor(seatList.map(s => s.group))
    st.seats = seatList.map((s, i) => ({ player: s.player, group: s.group, cells: s.cells, deg: deg.get(s.group), idle: pushState[i].idle, pushes: pushState[i].pushes }))
    updateAssistFloor()
  }

  const activeSeats = () => pushState.map((p, i) => i).filter(i => !pushState[i].idle)

  // A seat that went quiet takes its direction out of the team. Only that costs the team help: while
  // everyone steps, a lone pusher still drives the ring into the bank.
  let assistFloor = 0
  function updateAssistFloor() {
    const sides = new Set(activeSeats().map(i => Math.sign(Math.round(st.seats[i].deg))))
    const missing = [1, -1].filter(k => !sides.has(k)).length
    const lost = st.seats.some(s => s.idle) ? missing : 0
    assistFloor = lost * TUNING.assistPerMissing + (calm ? 0.25 : 0)
  }

  function teamScale() {
    const n = clamp(activeSeats().length, 1, 4)
    return TUNING.teamScale[n]
  }

  function setMode(mode) {
    st.mode = mode
    st.modeT = 0
    emit({ type: 'mode', mode })
  }

  /** from: a run that is under way already, this many metres down the slide, with no page before it and no countdown. */
  function startCourse(index, { from = null } = {}) {
    st.courseIndex = index
    st.course = courses[index]
    st.starsTotal = starTotal(st.course)
    st.collected = new Array(st.course.stars.length).fill(false)
    Object.assign(st, {
      s: 0, x: 0, v: 0, vx: 0, yaw: 0, yawRate: 0, timeS: 0, bumps: 0, stars: 0, syncs: 0, inBoost: false,
      invulnerable: 0, grace: 0, bumpAssist: 0, countdown: 0, result: null,
    })
    mark.s = 0
    mark.t = 0
    touching.clear()
    pushState.forEach((p, i) => { p.idle = false; p.active = 0; p.lastT = -1e9; p.pushes = 0 })
    recent = []
    rebuildSeats()
    st.introShort = introSeen
    setMode('intro')
    emit({ type: 'course', index })
    if (from === null) return
    st.s = from
    st.v = currentAt(st.course, from)
    pushState.forEach(p => { p.active = simMs })
    setMode('play')
  }

  function registerBump(kind) {
    if (st.mode !== 'play' || st.invulnerable > 0 || st.grace > 0) return false
    st.bumps++
    st.invulnerable = TUNING.invulnerableS
    st.bumpAssist = Math.min(TUNING.assistMax, st.bumpAssist + TUNING.assistPerBump)
    emit({ type: 'bump', kind, s: st.s, x: st.x })
    return true
  }

  function applyPush(seat, strength, t) {
    const p = pushState[seat]
    if (!p) return
    if (t - p.lastT < TUNING.seatDebounceMs) return
    const gap = (t - p.lastT) / 1000
    let power = clamp((gap - 0.09) / (TUNING.fullStrokeGapS - 0.09), TUNING.minPower, 1)
    const base = power
    power *= 0.6 + 0.4 * clamp(strength ?? 1, 0, 1)
    const weak = base < TUNING.weakStroke
    recent = recent.filter(r => t - r.t <= TUNING.syncWindowMs)
    const partners = recent.filter(r => r.seat !== seat)
    if (partners.length) power *= TUNING.syncBonus
    // Feet that run on the spot always land close to somebody else's: that is no agreement to count.
    const real = base > TUNING.minPower
    const synced = real && partners.some(r => r.real)
    recent.push({ seat, t, real })
    if (synced && t - lastSyncT > 300) {
      lastSyncT = t
      if (st.mode === 'play') st.syncs++
      emit({ type: 'sync', seat, player: seatList[seat].player, group: seatList[seat].group })
    }
    p.lastT = t
    p.pushes++
    p.active = simMs
    if (p.idle) {
      p.idle = false
      st.seats[seat].idle = false
      updateAssistFloor()
      emit({ type: 'back', seat, player: seatList[seat].player, group: seatList[seat].group })
    }
    st.seats[seat].pushes = p.pushes
    st.pushes++

    const dir = pushVector(st.seats[seat].deg)
    const k = power * teamScale()
    st.vx += dir.x * TUNING.sideImpulse * k
    st.v += dir.f * TUNING.driveImpulse * k * Math.cos(st.yaw)
    st.vx += dir.f * TUNING.driveImpulse * k * Math.sin(st.yaw)
    // A push from one side turns the ring away from that side; pushes from both sides cancel.
    st.yawRate -= Math.sign(dir.x) * Math.min(1, Math.abs(dir.x) / 0.6) * TUNING.spinImpulse * k * 0.8
    st.v = clamp(st.v, st.mode === 'play' ? TUNING.minSpeed : 0, TUNING.maxSpeed)
    emit({ type: 'push', seat, player: seatList[seat].player, group: seatList[seat].group, deg: st.seats[seat].deg, power: k, sync: synced, weak })
  }

  function physics(mode) {
    const c = st.course
    let target = 0
    if (mode === 'play') {
      target = currentAt(c, st.s) * (calm ? 0.88 : 1)
      const slow = st.timeS - c.par * TUNING.towAfterPar
      if (slow > 0) target += Math.min(5, slow * 0.12)
    } else if (mode === 'finish') {
      target = TUNING.finishSpeed
    }

    // Whirlpools slow the water and swing the ring around their centre.
    let ax = 0
    if (mode === 'play') {
      for (const w of c.whirls) {
        const dx = st.x - w.x
        const ds = st.s - w.s
        const d = Math.hypot(dx, ds)
        if (d < w.r && d > 0.05) {
          const f = 1 - d / w.r
          ax += (-ds / d) * 4.2 * f
          st.v += (dx / d) * 3.0 * f * DT
          target *= 1 - 0.25 * f
          st.yawRate += 2.2 * f * DT
        }
      }
    }
    st.v += (target - st.v) * (1 - Math.exp(-TUNING.dragForward * DT))
    ax += curvatureAt(c, st.s) * st.v * st.v * TUNING.centrifugal

    // Help: steer away from what the ring is about to hit, more when the team is short of hands.
    st.assist = clamp(assistFloor + st.bumpAssist, 0, TUNING.assistMax)
    if (mode === 'play' && st.assist > 0.02 && blockedAt(c, st.s, st.x + st.vx * 0.35, 14)) {
      const want = freeLane(c, st.s, st.x + st.vx * 0.3, 18)
      if (want !== null) ax += clamp(want - st.x, -2.5, 2.5) * st.assist * TUNING.assistGain
    }
    st.bumpAssist = Math.max(0, st.bumpAssist - TUNING.assistDecayPerS * DT)

    st.vx += ax * DT
    if (mode === 'finish') st.vx += (-st.x * 2 - st.vx) * (1 - Math.exp(-3 * DT))
    st.vx *= Math.exp(-TUNING.dragSide * DT)

    // Boost gates.
    let boosting = false
    if (mode === 'play') {
      for (const b of c.boosts) {
        if (st.s >= b.s0 && st.s <= b.s1 && st.x >= b.x0 && st.x <= b.x1) boosting = true
      }
      if (boosting) {
        st.v = Math.min(TUNING.boostSpeed, st.v + TUNING.boostAcceleration * DT)
        if (!st.inBoost) emit({ type: 'boost', s: st.s, x: st.x })
      }
    }
    st.inBoost = boosting

    st.yawRate += (-6 * st.yaw - 3.5 * st.yawRate) * DT
    st.yaw = clamp(st.yaw + st.yawRate * DT, -0.9, 0.9)

    st.v = clamp(st.v, mode === 'play' ? TUNING.minSpeed : 0, TUNING.boostSpeed)
    st.s += st.v * DT
    st.x += st.vx * DT

    if (mode === 'intro' || mode === 'countdown') {
      if (st.s > TUNING.introPoolM) { st.s = TUNING.introPoolM; st.v = 0 }
      if (st.s < 0) { st.s = 0; st.v = Math.max(0, st.v) }
    }

    // Banks.
    const lim = halfWidthAt(c, st.s) - RING_RADIUS
    if (Math.abs(st.x) > lim) {
      const side = Math.sign(st.x)
      const into = st.vx * side
      st.x = side * lim
      if (into > 0) {
        st.vx = -into * 0.35 * side
        if (into > 1.4) {
          st.v *= TUNING.wallLoss
          if (!registerBump('wall')) emit({ type: 'scrape', x: st.x })
        } else if (into > 0.5) emit({ type: 'scrape', x: st.x })
      }
    }

    if (mode === 'play') collide(c)
  }

  const mark = { s: 0, t: 0 }
  function rescue() {
    // Wedged between a rock and a bank: the lifeguard's wave lifts the ring over to the free lane.
    const lane = freeLane(st.course, st.s, st.x, 12)
    mark.s = st.s
    mark.t = st.timeS
    st.grace = 1.4
    st.v = Math.max(st.v, 4)
    if (lane !== null) st.vx += clamp(lane - st.x, -4, 4) * 1.2
    emit({ type: 'rescue' })
  }

  const touching = new Set()
  const touchingNow = new Set()

  function hit(key, cx, cs, r, loss, kind) {
    const dx = st.x - cx
    const ds = st.s - cs
    const minD = RING_RADIUS + r
    const d = Math.hypot(dx, ds)
    if (d >= minD) return
    let nx = d > 1e-6 ? dx / d : 0
    const ns = d > 1e-6 ? ds / d : -1
    if (Math.abs(nx) < 0.25) nx = (dx >= 0 ? 1 : -1) * 0.25
    const inv = Math.hypot(nx, ns)
    const ux = nx / inv
    const us = ns / inv
    st.x = cx + ux * minD
    st.s = cs + us * minD
    touchingNow.add(key)
    if (touching.has(key)) {
      // Still in contact: slide along it, do not hit it again.
      const into = -(st.vx * ux)
      if (into > 0) st.vx += ux * into
      return
    }
    if (us < 0.2) {
      st.v = Math.max(TUNING.minSpeed, st.v * loss)
      st.vx += ux * 1.9
      st.yawRate += ux * 1.6
    }
    registerBump(kind)
    emit({ type: 'hit', kind, x: cx, s: cs })
  }

  function collide(c) {
    if (st.grace > 0) return
    const near = (o) => Math.abs(o.s - st.s) < 5
    touchingNow.clear()
    c.rocks.forEach((r, i) => { if (near(r)) hit(`r${i}`, r.x, r.s, r.r, TUNING.rockLoss, 'rock') })
    c.gates.forEach((g, i) => {
      if (!near(g)) return
      hit(`g${i}l`, g.x - g.gap / 2, g.s, 0.35, TUNING.postLoss, 'post')
      hit(`g${i}r`, g.x + g.gap / 2, g.s, 0.35, TUNING.postLoss, 'post')
    })
    touching.clear()
    for (const o of touchingNow) touching.add(o)
    for (let i = 0; i < c.stars.length; i++) {
      const sr = c.stars[i]
      if (st.collected[i] || Math.abs(sr.s - st.s) > 2) continue
      if (Math.hypot(sr.x - st.x, sr.s - st.s) < RING_RADIUS + STAR_RADIUS) {
        st.collected[i] = true
        st.stars++
        emit({ type: 'star', index: i, count: st.stars })
      }
    }
  }

  function finishCourse() {
    const c = st.course
    const summary = { stars: st.stars, starsTotal: st.starsTotal, bumps: st.bumps, syncs: st.syncs, timeS: st.timeS, par: c.par, smoothMax: c.smoothMax }
    st.result = { id: c.id, index: st.courseIndex, ...summary, medals: medalsOf(summary), score: scoreOf(summary) }
    const best = bests[st.courseIndex]
    if (!best || st.result.score > best.score) bests[st.courseIndex] = st.result
    st.result.isBest = bests[st.courseIndex] === st.result
    setMode('finish')
    emit({ type: 'finish', result: st.result })
  }

  function step() {
    st.modeT += DT
    const mode = st.mode
    if (st.invulnerable > 0) st.invulnerable = Math.max(0, st.invulnerable - DT)
    if (st.grace > 0) st.grace = Math.max(0, st.grace - DT)
    if (mode === 'title' || mode === 'results' || mode === 'summary') return

    physics(mode)

    if (mode === 'intro') {
      if (st.introShort && st.modeT >= TUNING.introShortS) beginCountdown()
    } else if (mode === 'countdown') {
      const left = TUNING.countdownS - st.modeT
      const n = Math.ceil(left - 0.4)
      if (n !== st.countdown && n >= 1) { st.countdown = n; emit({ type: 'count', n }) }
      if (left <= 0.4 && st.countdown !== 0) { st.countdown = 0; emit({ type: 'go' }) }
      if (left <= 0) {
        introSeen = true
        st.v = Math.max(st.v, 3)
        pushState.forEach(p => { p.active = simMs })
        setMode('play')
      }
    } else if (mode === 'play') {
      st.timeS += DT
      if (st.s > mark.s + 0.6) { mark.s = st.s; mark.t = st.timeS }
      else if (st.timeS - mark.t > TUNING.stuckAfterS) rescue()
      pushState.forEach((p, i) => {
        if (!p.idle && (simMs - p.active) / 1000 > TUNING.idleAfterS) {
          p.idle = true
          st.seats[i].idle = true
          updateAssistFloor()
          emit({ type: 'idle', seat: i })
        }
      })
      if (st.s >= st.course.length) finishCourse()
    } else if (mode === 'finish') {
      if (st.modeT >= TUNING.finishS) setMode('results')
    }
  }

  function beginCountdown() {
    st.countdown = 4
    setMode('countdown')
  }

  function feed(e) {
    if (paused || !e) return
    if (e.type !== 'down') return
    if (e.player === null || e.player === undefined) return
    const seat = seatList.findIndex(s => s.player === e.player)
    if (seat < 0 || !seatList[seat].cells.includes(e.cell)) return
    const t = e.t ?? simMs ?? 0
    const last = lastDown.get(e.cell)
    if (last !== undefined && t - last < TUNING.cellDebounceMs) return
    lastDown.set(e.cell, t)
    const mode = st.mode
    if (mode === 'intro' || mode === 'countdown' || mode === 'play') applyPush(seat, e.strength, t)
  }

  function tick(t) {
    if (simMs === null) simMs = t
    if (paused) { simMs = t; return }
    // After a hitch (or a page in the background) the game drops the missed time instead of
    // racing through it.
    if (t - simMs > TUNING.maxCatchUpMs) simMs = t - TUNING.maxCatchUpMs
    while (simMs + STEP_MS <= t) {
      simMs += STEP_MS
      step()
    }
  }

  rebuildSeats()
  setMode('title')
  events.length = 0

  return {
    feed,
    tick,
    state: () => st,
    drain() { return events.splice(0, events.length) },
    setSeats(next) {
      seatList = next.map(s => ({ player: s.player, group: s.group ?? s.player, cells: [...s.cells] }))
      rebuildSeats()
    },
    setOptions(o) {
      if (o.calm !== undefined) { calm = o.calm; st.calm = calm; updateAssistFloor() }
    },
    pause() {
      if (paused) return
      paused = true
      st.paused = true
      emit({ type: 'pause' })
    },
    resume() {
      if (!paused) return
      paused = false
      st.paused = false
      st.grace = TUNING.resumeGraceS
      emit({ type: 'resume' })
    },
    openCourse: startCourse,
    startCountdown() { if (st.mode === 'intro') beginCountdown() },
    toTitle() { setMode('title') },
    toSummary() { setMode('summary') },
    clockMs: () => simMs ?? 0,
    courses,
  }
}
