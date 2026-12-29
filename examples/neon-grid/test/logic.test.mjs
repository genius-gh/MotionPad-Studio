import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  APPROACH_MS, COACH_MS, ExitHold, GOOD_MS, HOME_CELL, LATE_DELIVERY_MS, MISS_AFTER_MS, PERFECT_MS, RESULTS_LOCK_MS, RING_TAIL_MS,
  Scorer, TIGHT_GAP_MS,
  coachLines, eachRing, generateChart, isDoublePair, isQuickMove, judge, multiplier, nextRank, rank, tempoMap, timingSide,
} from '../src/logic.js'
import { nextSteps, shownSteps } from '../src/steps.js'

test('the chart is the same every run and differs for another seed', () => {
  assert.deepEqual(generateChart(), generateChart())
  assert.notDeepEqual(generateChart(1), generateChart())
})

test('a run that begins in the middle of the song counts only what comes after, and can be a perfect one', () => {
  const chart = generateChart()
  const from = tempoMap().sections[1].end * 1000 - 8000
  const scorer = new Scorer(chart)
  scorer.beginAt(from)
  const missed = []
  scorer.update(from, (note) => missed.push(note))
  assert.deepEqual([missed, scorer.judged, scorer.score, scorer.done], [[], 0, 0, false])
  const rings = []
  eachRing(scorer, from, (note) => rings.push(note.ms))
  assert.ok(rings.length > 0 && rings.every(ms => ms >= from))
  const rest = chart.filter(note => note.ms >= from)
  for (const note of rest) assert.equal(scorer.onDown(note.cell, note.ms)?.note, note)
  assert.deepEqual([scorer.done, scorer.maxCombo, scorer.counts.miss], [true, rest.length, 0])
})

test('play lasts about 60 s in three sections that speed up', () => {
  const map = tempoMap()
  const play = map.playEnd - map.playStart
  assert.ok(play > 58 && play < 62, `play is ${play} s`)
  assert.equal(map.sections.length, 3)
  for (let i = 1; i < 3; i++) assert.ok(map.sections[i].bpm > map.sections[i - 1].bpm)
  const notes = generateChart()
  for (const n of notes) assert.ok(n.ms >= map.playStart * 1000 && n.ms < map.playEnd * 1000)
  const perSection = [0, 1, 2].map(s => notes.filter(n => n.section === s).length)
  assert.ok(perSection[0] < perSection[1] && perSection[1] < perSection[2], `notes per section ${perSection}`)
})

test('every note can be reached from the previous one', () => {
  const notes = generateChart()
  const groups = []
  for (const n of notes) {
    if (groups.length && groups.at(-1)[0].group === n.group) groups.at(-1).push(n)
    else groups.push([n])
  }
  for (let i = 1; i < groups.length; i++) {
    const gap = groups[i][0].ms - groups[i - 1][0].ms
    assert.ok(gap > 0)
    if (gap >= TIGHT_GAP_MS) continue
    for (const n of groups[i]) {
      const near = groups[i - 1].some(p => isQuickMove(p.cell, n.cell))
      assert.ok(near, `note ${n.id} on cell ${n.cell} is not a quick move from ${groups[i - 1].map(p => p.cell)} with ${gap} ms`)
      assert.ok(!groups[i - 1].some(p => p.cell === n.cell), `note ${n.id} repeats cell ${n.cell} with ${gap} ms`)
    }
  }
})

test('the centre cell (no sensor on the mat) is never a target', () => {
  assert.equal(HOME_CELL, 5)
  for (const n of generateChart()) assert.notEqual(n.cell, 5, `note ${n.id}`)
  for (const seed of [1, 2, 3, 42]) for (const n of generateChart(seed)) assert.notEqual(n.cell, 5)
})

test('quick moves: ring steps and swaps across home, not long jumps', () => {
  assert.ok(isQuickMove(1, 2))
  assert.ok(isQuickMove(2, 4))
  assert.ok(isQuickMove(1, 9))
  assert.ok(isQuickMove(4, 6))
  assert.ok(!isQuickMove(1, 3))
  assert.ok(!isQuickMove(1, 8))
  assert.ok(isQuickMove(3, 7))
})

test('doubles are side-by-side or front-back pairs only', () => {
  const notes = generateChart()
  const doubles = new Map()
  for (const n of notes) if (n.double) doubles.set(n.group, [...(doubles.get(n.group) ?? []), n.cell])
  assert.ok(doubles.size >= 6, `${doubles.size} doubles`)
  for (const cells of doubles.values()) {
    assert.equal(cells.length, 2)
    assert.ok(isDoublePair(cells[0], cells[1]), `pair ${cells}`)
  }
})

test('no cell gets a second ring while its first is still closing', () => {
  const notes = generateChart()
  for (let i = 0; i < notes.length; i++) {
    for (let j = i + 1; j < notes.length && notes[j].ms - notes[i].ms < APPROACH_MS; j++) {
      assert.notEqual(notes[j].cell, notes[i].cell, `notes ${i} and ${j} share cell ${notes[i].cell}`)
    }
  }
})

test('every outer cell gets a fair share', () => {
  const notes = generateChart()
  const counts = new Array(10).fill(0)
  for (const n of notes) counts[n.cell]++
  const mean = notes.length / 8
  for (const c of [1, 2, 3, 4, 6, 7, 8, 9]) assert.ok(counts[c] > mean * 0.6 && counts[c] < mean * 1.5, `cell ${c}: ${counts[c]} vs mean ${mean.toFixed(1)}`)
})

test('judgement windows', () => {
  assert.equal(judge(0), 'perfect')
  assert.equal(judge(PERFECT_MS), 'perfect')
  assert.equal(judge(-PERFECT_MS), 'perfect')
  assert.equal(judge(PERFECT_MS + 1), 'good')
  assert.equal(judge(-GOOD_MS), 'good')
  assert.equal(judge(GOOD_MS + 1), 'miss')
  assert.equal(judge(-GOOD_MS - 1), 'miss')
})

test('scoring: combo multiplier, misses reset combo, stray steps cost nothing', () => {
  assert.equal(multiplier(1), 1)
  assert.equal(multiplier(10), 2)
  assert.equal(multiplier(25), 3)
  assert.equal(multiplier(500), 4)

  const notes = generateChart()
  const s = new Scorer(notes)
  assert.equal(s.onDown(notes[0].cell, notes[0].ms - GOOD_MS - 50), null, 'too early is ignored')
  const first = s.onDown(notes[0].cell, notes[0].ms + 10)
  assert.equal(first.grade, 'perfect')
  assert.equal(first.points, 1000)
  assert.equal(s.onDown((notes[1].cell % 9) + 1, notes[1].ms), null, 'wrong cell is ignored')
  assert.equal(s.onDown(notes[1].cell, notes[1].ms - 100).grade, 'good')
  assert.equal(s.combo, 2)
  const missed = []
  s.update(notes[2].ms + MISS_AFTER_MS + 1, n => missed.push(n.id))
  assert.ok(missed.includes(2))
  assert.equal(s.combo, 0)
  assert.equal(s.maxCombo, 2)
  assert.equal(s.score, 1500)
})

test('a perfect run scores the full mark and rank S', () => {
  const notes = generateChart()
  const s = new Scorer(notes)
  for (const n of notes) {
    s.update(n.ms)
    assert.equal(s.onDown(n.cell, n.ms).grade, 'perfect')
  }
  s.update(Infinity)
  assert.ok(s.done)
  assert.equal(s.counts.perfect, notes.length)
  assert.equal(s.maxCombo, notes.length)
  assert.equal(s.accuracy, 1)
  assert.equal(rank(s.accuracy), 'S')
  let expected = 0
  for (let c = 1; c <= notes.length; c++) expected += 1000 * multiplier(c)
  assert.equal(s.score, expected)
})

test('ranks', () => {
  assert.equal(rank(0.95), 'S')
  assert.equal(rank(0.9), 'A')
  assert.equal(rank(0.7), 'B')
  assert.equal(rank(0.5), 'C')
  assert.equal(rank(0.49), 'D')
})

test('judgement uses the step time, even when the step arrives up to 150 ms late', () => {
  assert.equal(LATE_DELIVERY_MS, 150)
  const notes = generateChart()
  const s = new Scorer(notes)
  // On time, delivered 150 ms late: the frame loop has already reached the arrival time.
  s.update(notes[0].ms + LATE_DELIVERY_MS, () => assert.fail('given up too early'))
  assert.equal(s.onDown(notes[0].cell, notes[0].ms).grade, 'perfect')
  // 100 ms late, delivered another 150 ms later: still Good, judged on its own time.
  s.update(notes[1].ms + 100 + LATE_DELIVERY_MS, () => assert.fail('given up too early'))
  const late = s.onDown(notes[1].cell, notes[1].ms + 100)
  assert.equal(late.grade, 'good')
  assert.equal(late.delta, 100)
  // No step at all: missed once no late step could still reach it.
  const missed = []
  s.update(notes[2].ms + MISS_AFTER_MS, n => missed.push(n.id))
  assert.deepEqual(missed, [])
  s.update(notes[2].ms + MISS_AFTER_MS + 1, n => missed.push(n.id))
  assert.deepEqual(missed, [2])
})

test('a note is given up before the next one is due, so miss feedback keeps its order', () => {
  const notes = generateChart()
  let minGap = Infinity
  for (let i = 1; i < notes.length; i++) if (notes[i].group !== notes[i - 1].group) minGap = Math.min(minGap, notes[i].ms - notes[i - 1].ms)
  assert.ok(minGap > MISS_AFTER_MS, `closest notes ${minGap} ms apart, miss decided after ${MISS_AFTER_MS} ms`)
})

test('Good steps record which side they missed Perfect on', () => {
  assert.equal(timingSide(0), null)
  assert.equal(timingSide(-PERFECT_MS), null)
  assert.equal(timingSide(-PERFECT_MS - 1), 'early')
  assert.equal(timingSide(PERFECT_MS + 1), 'late')
  const notes = generateChart()
  const s = new Scorer(notes)
  s.onDown(notes[0].cell, notes[0].ms - 100)
  s.onDown(notes[1].cell, notes[1].ms + 100)
  s.onDown(notes[2].cell, notes[2].ms - 90)
  assert.deepEqual([s.counts.early, s.counts.late, s.counts.good], [2, 1, 3])
})

test('next rank: how many more Perfects reach it', () => {
  assert.equal(nextRank({ perfect: 100, good: 0 }, 100), null)
  assert.deepEqual(nextRank({ perfect: 94, good: 0 }, 100), { rank: 'S', perfects: 1 })
  assert.deepEqual(nextRank({ perfect: 80, good: 4 }, 100), { rank: 'A', perfects: 3 })
  assert.deepEqual(nextRank({ perfect: 0, good: 0 }, 97), { rank: 'C', perfects: 49 })
  // Taking the advice lands exactly on the next rank.
  for (const [p, g] of [[60, 10], [70, 15], [40, 3], [91, 2]]) {
    const n = nextRank({ perfect: p, good: g }, 97)
    assert.equal(rank((p + n.perfects + 0.5 * g) / 97), n.rank)
    if (n.perfects > 1) assert.notEqual(rank((p + n.perfects - 1 + 0.5 * g) / 97), n.rank)
  }
})

test('results coaching: a goal line and a timing tip', () => {
  assert.deepEqual(coachLines({ perfect: 97, good: 0, miss: 0, early: 0, late: 0 }, 97), { next: null, tip: null })
  const { next, tip } = coachLines({ perfect: 60, good: 10, miss: 27, early: 8, late: 2 }, 97)
  assert.deepEqual(next, nextRank({ perfect: 60, good: 10 }, 97))
  assert.equal(tip, 'early')
  assert.equal(coachLines({ perfect: 60, good: 10, miss: 27, early: 1, late: 9 }, 97).tip, 'late')
  assert.equal(coachLines({ perfect: 50, good: 2, miss: 45, early: 1, late: 1 }, 97).tip, 'home')
  assert.equal(coachLines({ perfect: 85, good: 2, miss: 10, early: 1, late: 1 }, 97).tip, 'beat')
})

test('exit hold arms only on a fresh press after the lockout', () => {
  const x = new ExitHold(1, 1500, 2000)
  // Foot already on cell 1 when the screen appears (pressed before the lockout ends): never fires.
  x.down(1, 200)
  let fired = false
  for (let t = 0; t < 6000; t += 16) fired = x.update(16) || fired
  assert.equal(fired, false)
  assert.equal(x.progress, 0)
  // Other cells do not arm it.
  x.down(2, 1600)
  assert.equal(x.update(3000), false)
  // A fresh press after the lockout, held 2 s: fires once.
  x.down(1, 1600)
  assert.equal(x.update(1000), false)
  assert.equal(x.progress, 0.5)
  assert.equal(x.update(1000), true)
  assert.equal(x.update(1000), false)
  assert.equal(x.progress, 1)
})

test('results: no step, hold or touch counts before the score and the coach line have been up for a second', () => {
  assert.equal(RESULTS_LOCK_MS, 3000)
  assert.ok(RESULTS_LOCK_MS - COACH_MS >= 1000, `the coach line comes up at ${COACH_MS} ms`)
  const x = new ExitHold(1, RESULTS_LOCK_MS, 2000)
  x.down(1, 2999)
  assert.equal(x.update(2000), false, 'a foot put down too early leaves nothing')
  x.down(1, 3000)
  assert.equal(x.update(2000), true)
})

test('exit hold: lifting the foot or a pause starts it over', () => {
  const x = new ExitHold(1, 1500, 2000)
  x.down(1, 1600)
  x.update(1500)
  x.up(1)
  assert.equal(x.progress, 0)
  assert.equal(x.update(1000), false)
  x.down(1, 4000)
  x.update(1500)
  x.reset()
  assert.equal(x.update(1000), false)
  assert.equal(x.progress, 0)
})

// What window.__probe() tells simulated players: `next` by the rules, `shown` from the screen.
const ANY = [{ player: 0 }]
/** The screen as main.js hands it over; a state's own hints are off unless the test turns them on. */
const screenOf = (state, over = {}) => ({
  state, paused: false, loaded: true, loadFailed: false, startRequested: false, howtoOpen: false,
  startHint: false, goHint: false, replayHint: false, scorer: new Scorer(generateChart()), songMs: 0, drawnMs: over.songMs ?? 0, ...over,
})
const listsOf = (screen) => [nextSteps(screen), shownSteps(screen)]

test('steps: the title asks once it is loaded, and an earlier step is remembered, so it helps', () => {
  const loading = screenOf('title', { loaded: false })
  assert.deepEqual(listsOf(loading), [ANY, []])
  assert.deepEqual(listsOf({ ...loading, startRequested: true }), [[], []], 'the one step is already remembered')
  assert.deepEqual(listsOf({ ...loading, loadFailed: true }), [[], []], 'nothing starts a game that did not load')
  assert.deepEqual(listsOf(screenOf('title', { startHint: true })), [ANY, ANY])
})

test('steps: the how-to takes a start, and says so, only after its demo', () => {
  assert.deepEqual(listsOf(screenOf('howto')), [[], []])
  assert.deepEqual(listsOf(screenOf('howto', { howtoOpen: true, goHint: true })), [ANY, ANY])
})

test('steps: in the count-in and in play every closing ring is named with its moment, a double as two', () => {
  const chart = generateChart()
  const first = chart[0]
  assert.deepEqual(listsOf(screenOf('countdown', { songMs: first.ms - APPROACH_MS - 1 })), [[], []])
  assert.deepEqual(listsOf(screenOf('countdown', { songMs: first.ms - APPROACH_MS })), [[{ cell: first.cell, inMs: APPROACH_MS }], [{ cell: first.cell, inMs: APPROACH_MS }]])
  const pair = chart.filter(n => n.double).slice(0, 2)
  const scorer = new Scorer(chart)
  for (const n of chart) if (n.ms < pair[0].ms) scorer.state[n.id] = 1
  scorer.advance()
  const due = shownSteps(screenOf('play', { scorer, songMs: pair[0].ms - 100 })).filter(s => s.inMs === 100)
  assert.deepEqual(due, pair.map(n => ({ cell: n.cell, inMs: 100 })))
})

test('steps: a late step counts for a while, and a ring is shown until its trail has faded', () => {
  const chart = generateChart()
  const at = (late) => screenOf('play', { scorer: new Scorer(chart.slice(0, 1)), songMs: chart[0].ms + late })
  const due = (inMs) => [{ cell: chart[0].cell, inMs }]
  assert.deepEqual(listsOf(at(0)), [due(0), due(0)])
  assert.deepEqual(listsOf(at(GOOD_MS)), [due(-GOOD_MS), due(-GOOD_MS)])
  assert.deepEqual(listsOf(at(GOOD_MS + 1)), [[], due(-GOOD_MS - 1)], 'too late by the rules, and the trail is still there')
  assert.deepEqual(listsOf(at(RING_TAIL_MS + 1)), [[], []])
})

test('steps: a judged note is in neither list, and its ring is not drawn', () => {
  const chart = generateChart()
  const scorer = new Scorer(chart.slice(0, 1))
  scorer.onDown(chart[0].cell, chart[0].ms - 40)
  assert.deepEqual(listsOf(screenOf('play', { scorer, songMs: chart[0].ms - 30 })), [[], []])
  eachRing(scorer, chart[0].ms - 30, () => assert.fail('no ring'))
})

test('steps: 3-2-1 after a pause shows the rings that stand still, due when the song is back there', () => {
  const chart = generateChart()
  const drawnMs = chart[0].ms - 500
  assert.deepEqual(shownSteps(screenOf('play', { drawnMs, songMs: drawnMs - 3000 }))[0], { cell: chart[0].cell, inMs: 3500 })
  assert.deepEqual(nextSteps(screenOf('play', { drawnMs, songMs: drawnMs - 3000 })), [], 'no step helps for another second and more')
})

test('steps: paused, no screen asks for anything', () => {
  for (const state of ['boot', 'title', 'howto', 'countdown', 'play', 'results']) {
    const screen = screenOf(state, { paused: true, howtoOpen: true, startHint: true, goHint: true, replayHint: true, songMs: generateChart()[0].ms - 200 })
    assert.deepEqual(listsOf(screen), [[], []], state)
  }
})

test('steps: the results ask for another round once a step counts, and no step helps the round that is over', () => {
  assert.deepEqual(listsOf(screenOf('results')), [[], []])
  assert.deepEqual(listsOf(screenOf('results', { replayHint: true })), [[], ANY])
})

test('steps: the lists alone bring a player through the whole song, on real tiles of the one player', async () => {
  const chart = generateChart()
  const tool = await import('../../../src/core/play-steps.js').catch(() => null)
  const seats = [Object.fromEntries([1, 2, 3, 4, 6, 7, 8, 9].map(c => [String(c), c]))]
  for (const list of [nextSteps, shownSteps]) {
    const scorer = new Scorer(chart)
    for (let songMs = 0; !scorer.done; songMs += 8) {
      scorer.update(songMs)
      const steps = list(screenOf('play', { scorer, songMs }))
      assert.ok(steps.length <= 16)
      if (tool) assert.deepEqual(tool.readSteps(steps, seats).problems, [])
      for (const step of steps) {
        assert.ok(step.cell >= 1 && step.cell <= 9 && step.cell !== HOME_CELL)
        if (step.inMs <= 8) scorer.onDown(step.cell, songMs + step.inMs)
      }
    }
    assert.equal(scorer.counts.perfect, chart.length, list.name)
  }
})
