// 霓虹九宮格: flow, clock and input. Screens: boot → title → howto → countdown → play → results.
import { Sound } from './audio.js'
import {
  APPROACH_MS, BEATS_PER_BAR, COACH_MS, ExitHold, HOME_CELL, RESULTS_LOCK_MS, RING_TAIL_MS, TARGET_CELLS, COUNT_IN, OUTRO_BARS, SECTIONS,
  Scorer, beatSeconds, cellCol, cellRow, coachLines, countInCalls, eachRing, generateChart, multiplier, rank, tempoMap, timingSide,
} from './logic.js'
import { COLORS, Stage } from './scene.js'
import { nextSteps, shownSteps } from './steps.js'
import { HTML_KEYS, STRINGS, chooseLanguage, coachText } from './strings.js'

const MP = window.MotionPad
const $ = (id) => document.getElementById(id)
const browserLanguages = () => (navigator.languages?.length ? navigator.languages : [navigator.language])

const MAP = tempoMap()
const CHART = generateChart()
const PLAY_START_MS = MAP.playStart * 1000
const PLAY_END_MS = MAP.playEnd * 1000
const RESULTS_AFTER_MS = PLAY_END_MS + 700
const EXIT_HOLD_MS = 2000
const RESUME_COUNT_MS = 3000
const STAGE_FILES = ['assets/track.m4a', 'assets/hit-perfect.wav', 'assets/hit-good.wav', 'assets/miss.wav', 'assets/tap.wav', 'assets/count.wav', 'assets/go.wav', 'assets/results.wav']
const BOOT_FILES = ['assets/title.wav', 'assets/select.wav']
const COUNT_CALLS = countInCalls()
const MISS_STREAK_HINT = 3
// The game shows itself with nobody on the mat (a web site's demonstration, the preview video): no
// menus and no results, but the last bars before the fastest section and that section, over and over.
const ATTRACT = MP.attract === true
const ATTRACT_SECTION = SECTIONS.length - 2
const ATTRACT_FROM_MS = (MAP.sections[ATTRACT_SECTION].end - 4 * BEATS_PER_BAR * beatSeconds(SECTIONS[ATTRACT_SECTION].bpm)) * 1000

// Demo choreography: { cells, at } steps repeating every `period` ms; the demo foot lifts off
// home LIFT_MS before each step and is back home RETURN_MS after it.
const HOWTO_DEMO = { steps: [[2], [9], [4, 6]], first: 1000, period: 1000 }
// The how-to takes a start only after the demo has shown every step once.
const HOWTO_MIN_MS = HOWTO_DEMO.first + (HOWTO_DEMO.steps.length - 1) * HOWTO_DEMO.period + 200
const TITLE_DEMO = { steps: [[2], [6], [8], [4], [1], [9], [3], [7], [4, 6], [2, 8]], first: 1400, period: 2100 }
const LIFT_MS = 380
const STAY_MS = 220
const RETURN_MS = 320

// Results: numbers count up, then the rank lands.
const COUNT_FROM_MS = 650
const COUNT_UP_MS = 900
const COUNT_STEPS = 30
const REVEAL_MS = 1450

// Every beat of the song in ms, for the pulse on the floor and the tiles.
const BEATS = []
{
  let t = 0
  const segs = [{ bpm: COUNT_IN.bpm, bars: COUNT_IN.bars }, ...SECTIONS, { bpm: SECTIONS.at(-1).bpm, bars: OUTRO_BARS }]
  for (const s of segs) {
    const b = beatSeconds(s.bpm) * 1000
    for (let i = 0; i < s.bars * BEATS_PER_BAR; i++) BEATS.push({ ms: t, down: i % BEATS_PER_BAR === 0 }), t += b
  }
}

const hud = $('hud')
const el = {
  title: $('title'), logo: $('logo'), loadFill: $('load-fill'), loadText: $('load-text'), leave: $('leave-text'),
  combo: $('combo'), mult: $('mult'), score: $('score'), banner: $('banner'), hint: $('hint'),
  timefill: $('timefill'), section: $('section-label'), count: $('count'),
  howto: $('howto'),
  results: $('results'), rank: $('rank'), rankFlash: $('rank-flash'), resScore: $('res-score'), resCombo: $('res-combo'), resAcc: $('res-acc'),
  resP: $('res-p'), resG: $('res-g'), resM: $('res-m'), holdFill: $('hold-fill'), coachHead: $('coach-head'), coachTip: $('coach-tip'),
  actions: document.querySelector('.res-actions'),
}
const judges = [...document.querySelectorAll('.judge')].map(node => ({
  node, pop: node.querySelector('.pop'), word: node.querySelector('.word'), side: node.querySelector('.side'),
}))
let judgeNext = 0

const stage = new Stage($('view'))
const sound = new Sound()
const exitHold = new ExitHold(1, RESULTS_LOCK_MS, EXIT_HOLD_MS)

let state = 'boot'
let paused = false
let loaded = false
let startRequested = false
let scorer = new Scorer(CHART)
let songOrigin = 0
let screenMs = 0
let resumeUntil = 0
let pausedSongMs = 0
let beatIndex = 0
let sectionShown = -1
let countShown = -1
let exitSent = false
let holdShown = -1
let missStreak = 0
let lastTimePermille = -1
let shownScore = -1
let shownCombo = -1
let shownMult = -1
let hudW = 1920
let hudH = 1080
let demoHit = -1
let countIndex = -1
let revealed = false
let coached = false
let coach = { next: null, tip: null }
let loadPercent = 0
let loadFailed = false
let lang = chooseLanguage(MP.language, browserLanguages())
let T = STRINGS[lang]
// Count-up text for the results, built once per results screen so the frames only pick from it.
const countText = { score: [], combo: [], acc: [], p: [], g: [], m: [] }

window.__probe = () => {
  const songMs = MP.now() - songOrigin
  const screen = {
    state, paused, loaded, loadFailed, startRequested, howtoOpen: screenMs >= HOWTO_MIN_MS, scorer, songMs,
    drawnMs: resumeUntil ? pausedSongMs : songMs,
    startHint: el.title.classList.contains('loaded'),
    goHint: el.howto.classList.contains('ready'),
    replayHint: !el.results.classList.contains('locked'),
  }
  // Until everything is loaded a demonstration names no steps at all, or the time would count against it.
  const next = ATTRACT && !loaded ? undefined : nextSteps(screen)
  return { state, score: scorer.score, combo: scorer.combo, paused, lang, next, shown: shownSteps(screen) }
}

// --- language ------------------------------------------------------------------------------------

function sectionName(s) { return T.sections[SECTIONS[s].id] }

/** Shows every text in `next`, the ones on screen now included. */
function applyLanguage(next) {
  lang = next
  T = STRINGS[lang]
  const root = document.documentElement
  root.lang = lang
  root.style.setProperty('--font', T.font)
  // The logo keeps its Traditional Chinese letterforms, as on the cover, except in Simplified.
  el.logo.lang = lang === 'zh-Hans' ? 'zh-Hans' : 'zh-Hant'
  root.style.setProperty('--font-logo', lang === 'zh-Hans' ? STRINGS['zh-Hans'].font : STRINGS['zh-Hant'].font)
  document.title = T.logo
  for (const node of document.querySelectorAll('[data-t]')) {
    const text = T[node.dataset.t]
    if (HTML_KEYS.includes(node.dataset.t)) node.innerHTML = text
    else node.textContent = text
  }
  el.leave.textContent = T.leave(EXIT_HOLD_MS / 1000)
  el.loadText.textContent = loadFailed ? T.loadError : T.loading(loadPercent)
  stage.setLabels(T.tileLeave, T.tileHome, T.font)
  fitActions()
  if (state === 'countdown' && sectionShown < 0) showReady()
  else if (state === 'countdown' || state === 'play') showSection(sectionShown)
  if (state === 'results') showCoach()
}

function showReady() {
  el.section.textContent = T.ready(SECTIONS.length, Math.round(MAP.playEnd - MAP.playStart))
}

function showSection(s) {
  el.section.textContent = `${s + 1} / ${SECTIONS.length}　${sectionName(s)} · ${SECTIONS[s].bpm} BPM`
}

function showCoach() {
  const text = coachText(T, coach)
  el.coachHead.innerHTML = text.head
  el.coachTip.textContent = text.tip
}

// --- screens -------------------------------------------------------------------------------------

function setScreen(next) {
  state = next
  screenMs = 0
  hud.className = next
  stage.setView(next === 'boot' || next === 'howto' ? 'title' : next === 'countdown' ? 'play' : next)
  const menu = next === 'title' || next === 'howto' || next === 'results' || next === 'boot'
  MP.setRoute(menu ? 'menu' : 'game')
  for (let c = 1; c <= 9; c++) {
    stage.setMood(c, COLORS.idle, next === 'results' ? 0.04 : 0.25)
    stage.setLabel(c, 0)
    stage.setHold(c, 0)
  }
  if (next !== 'title' && next !== 'boot' && next !== 'howto') stage.hideFeet()
  demoHit = -1
}

function toTitle() {
  setScreen('title')
  sound.startTitle()
}

function toHowto() {
  sound.play('select')
  setScreen('howto')
  el.howto.classList.remove('ready')
}

function startGame() {
  sound.stopTitle()
  sound.play('select')
  scorer = new Scorer(CHART)
  missStreak = 0
  resetHud()
  setScreen('countdown')
  showReady()
  // A short lead lets the audio thread take the schedule before song time 0.
  songOrigin = MP.now() + 250
  beatIndex = 0
  sectionShown = -1
  countShown = -1
  scheduleCountIn()
  sound.startSong(songOrigin, 0)
}

/** A round of the demonstration, in the middle of the song: no count-in, and the first ring opens at its full size. */
function startAttract() {
  scorer = new Scorer(CHART)
  scorer.beginAt(ATTRACT_FROM_MS + APPROACH_MS)
  missStreak = 0
  resetHud()
  setScreen('play')
  const at = MP.now() + 250
  songOrigin = at - ATTRACT_FROM_MS
  beatIndex = BEATS.findIndex(beat => beat.ms >= ATTRACT_FROM_MS)
  sectionShown = ATTRACT_SECTION
  showSection(sectionShown)
  sound.startSong(at, ATTRACT_FROM_MS / 1000)
}

function scheduleCountIn() {
  COUNT_CALLS.forEach((sec, i) => sound.play(i < 3 ? 'count' : 'go', songOrigin + sec * 1000))
}

function toResults() {
  setScreen('results')
  sound.stopSong(0.9)
  sound.play('results')
  const acc = scorer.accuracy
  const r = rank(acc)
  el.rank.textContent = r
  el.rank.className = `r-${r.toLowerCase()}`
  el.rankFlash.className = `r-${r.toLowerCase()}`
  buildCountText(countText.score, scorer.score, v => v.toLocaleString('en-US'))
  buildCountText(countText.combo, scorer.maxCombo, String)
  buildCountText(countText.acc, acc * 1000, v => `${(v / 10).toFixed(1)}%`)
  buildCountText(countText.p, scorer.counts.perfect, String)
  buildCountText(countText.g, scorer.counts.good, String)
  buildCountText(countText.m, scorer.counts.miss, String)
  countIndex = -1
  showCount(0)
  coach = coachLines(scorer.counts, CHART.length)
  showCoach()
  el.results.classList.add('locked')
  el.results.classList.remove('revealed', 'coached')
  revealed = false
  coached = false
  exitHold.reset()
  exitSent = false
  holdShown = -1
}

/** The tiles and the buttons say what a step does from the moment it does it. */
function openResults() {
  el.results.classList.remove('locked')
  for (const c of TARGET_CELLS) stage.setMood(c, c === 1 ? COLORS.leave : COLORS.replay, c === 1 ? 0.9 : 0.4)
  stage.setLabel(1, 1)
}

function buildCountText(list, value, format) {
  list.length = 0
  for (let i = 0; i <= COUNT_STEPS; i++) {
    const k = i / COUNT_STEPS
    const e = 1 - (1 - k) * (1 - k) * (1 - k)
    list.push(format(Math.round(value * e)))
  }
}

function showCount(i) {
  if (i === countIndex) return
  countIndex = i
  el.resScore.textContent = countText.score[i]
  el.resCombo.textContent = countText.combo[i]
  el.resAcc.textContent = countText.acc[i]
  el.resP.textContent = countText.p[i]
  el.resG.textContent = countText.g[i]
  el.resM.textContent = countText.m[i]
}

function resetHud() {
  shownScore = shownCombo = shownMult = lastTimePermille = -1
  el.section.textContent = ''
  el.banner.className = ''
  el.count.className = ''
  el.hint.className = ''
  for (const j of judges) j.node.className = 'judge'
  updateHud(0)
}

// --- feedback ------------------------------------------------------------------------------------

function restartAnimation(node, className) {
  node.className = ''
  void node.offsetWidth
  node.className = className
}

const projected = { x: 0, y: 0 }
const JUDGE_WORD = { perfect: 'PERFECT', good: 'GOOD', miss: 'MISS' }

const projected2 = { x: 0, y: 0 }

/**
 * The judgement pops up on the tile it belongs to, on the frame the step arrives; a double's
 * judgement sits once, between its two tiles. pairCell: the double's other cell, or 0.
 */
function judgeOn(cell, grade, side, pairCell = 0) {
  const j = judges[judgeNext]
  judgeNext = (judgeNext + 1) % judges.length
  stage.project(cell, projected)
  if (pairCell) {
    stage.project(pairCell, projected2)
    projected.x = (projected.x + projected2.x) / 2
    projected.y = (projected.y + projected2.y) / 2
  }
  j.node.style.left = `${Math.round(projected.x * hudW)}px`
  j.node.style.top = `${Math.round(projected.y * hudH)}px`
  j.word.textContent = JUDGE_WORD[grade]
  j.side.textContent = side ? T[side] : ''
  restartAnimation(j.node, `judge show ${grade}`)
}

function updateHud(songMs) {
  if (scorer.score !== shownScore) {
    shownScore = scorer.score
    el.score.textContent = shownScore.toLocaleString('en-US')
  }
  if (scorer.combo !== shownCombo) {
    const up = scorer.combo > shownCombo
    shownCombo = scorer.combo
    el.combo.textContent = String(shownCombo)
    if (shownCombo === 0) el.combo.className = 'zero'
    else if (up) restartAnimation(el.combo, 'bump')
  }
  const m = multiplier(scorer.combo)
  if (m !== shownMult) {
    const up = m > shownMult && shownMult > 0
    shownMult = m
    el.mult.textContent = `×${m}`
    if (m === 1) el.mult.className = 'x1'
    else if (up) restartAnimation(el.mult, 'up')
    else el.mult.className = ''
  }
  const permille = Math.max(0, Math.min(1000, Math.round(((songMs - PLAY_START_MS) / (PLAY_END_MS - PLAY_START_MS)) * 1000)))
  if (permille !== lastTimePermille) {
    lastTimePermille = permille
    el.timefill.style.transform = `scaleX(${permille / 1000})`
  }
}

/** The other note of a double, or null. */
function partner(note) {
  if (!note.double) return null
  const a = CHART[note.id - 1]
  const b = CHART[note.id + 1]
  return a && a.group === note.group ? a : b && b.group === note.group ? b : null
}

function onMiss(note) {
  stage.missFlash(note.cell)
  const other = partner(note)
  // A double is judged once: the second note of a fully missed double adds nothing more.
  if (other && other.id < note.id && scorer.state[other.id] === 3) return
  // Both feet missed (the partner, due at the same moment, is missed in this same update).
  const bothMissed = other && scorer.state[other.id] !== 1 && scorer.state[other.id] !== 2
  judgeOn(note.cell, 'miss', null, bothMissed ? other.cell : 0)
  sound.play('miss')
  if (++missStreak === MISS_STREAK_HINT) restartAnimation(el.hint, 'show')
}

// --- input ---------------------------------------------------------------------------------------

MP.on('down', (e) => {
  // The centre has no sensor on the real mat; keyboard and demo input for it is ignored too.
  if (e.player !== 0 || e.cell === HOME_CELL) return
  sound.unlock()
  stage.press(e.cell, e.strength)
  switch (state) {
    case 'boot':
    case 'title':
      if (loaded) toHowto()
      else startRequested = true
      return
    case 'howto':
      if (screenMs >= HOWTO_MIN_MS) startGame()
      return
    case 'countdown':
    case 'play': {
      if (resumeUntil) return
      const hit = scorer.onDown(e.cell, e.t - songOrigin)
      if (!hit) {
        sound.play('tap')
        return
      }
      missStreak = 0
      stage.hit(e.cell, hit.grade, e.strength)
      const other = partner(hit.note)
      // The second foot of a double: the first already showed the pair's judgement.
      if (!other || scorer.state[other.id] === 0) judgeOn(e.cell, hit.grade, timingSide(hit.delta), other ? other.cell : 0)
      sound.play(hit.grade === 'perfect' ? 'hit-perfect' : 'hit-good')
      return
    }
    case 'results':
      exitHold.down(e.cell, screenMs)
      if (screenMs >= RESULTS_LOCK_MS && e.cell !== 1) startGame()
  }
})

MP.on('up', (e) => {
  if (e.player === 0) exitHold.up(e.cell)
})

// Menus take a touch as well as a step (the app passes touches while the route is "menu"): a tap
// anywhere starts from the title and the how-to; on the results the two buttons are the targets.
// Play itself takes steps only.
window.addEventListener('pointerdown', (e) => {
  if (paused || !e.isPrimary) return
  sound.unlock()
  switch (state) {
    case 'boot':
    case 'title':
      if (loaded) toHowto()
      else startRequested = true
      return
    case 'howto':
      if (screenMs >= HOWTO_MIN_MS) startGame()
      return
    case 'results': {
      if (screenMs < RESULTS_LOCK_MS || exitSent) return
      const act = e.target instanceof Element ? e.target.closest('.act') : null
      if (act?.classList.contains('leave')) {
        exitSent = true
        MP.exit()
      } else if (act?.classList.contains('replay')) startGame()
    }
  }
})

// MotionPad.on throws for an event the runtime does not have: runtimes before 1.2.0 have neither
// MotionPad.language nor languagechange, and there the game keeps the browser's language.
if ('language' in MP) {
  MP.on('languagechange', (e) => {
    const next = chooseLanguage(e.language, browserLanguages())
    if (next !== lang) applyLanguage(next)
  })
}

MP.on('pause', () => {
  if (paused) return
  paused = true
  hud.classList.add('paused')
  exitHold.reset()
  if (state === 'countdown' || state === 'play') {
    pausedSongMs = resumeUntil ? pausedSongMs : MP.now() - songOrigin
    resumeUntil = 0
    el.count.className = ''
  }
  sound.freeze()
})

MP.on('resume', () => {
  if (!paused) return
  paused = false
  hud.classList.remove('paused')
  if (state !== 'countdown' && state !== 'play') {
    sound.thaw()
    return
  }
  // 3-2-1, then the song continues from where it stopped, on the audio clock too.
  const now = MP.now()
  resumeUntil = now + RESUME_COUNT_MS
  songOrigin = resumeUntil - pausedSongMs
  sound.startSong(resumeUntil, pausedSongMs / 1000)
  const origin = songOrigin
  sound.thaw().then(() => {
    if (paused || songOrigin !== origin) return
    // The pause fade can hold the first call back a little; it still plays, just late.
    const late = MP.now() - 150
    for (let i = 0; i < 3; i++) if (now + i * 1000 > late) sound.play('count', now + i * 1000)
    // Count-in calls the pause cancelled.
    COUNT_CALLS.forEach((sec, i) => {
      if (sec * 1000 >= pausedSongMs) sound.play(i < 3 ? 'count' : 'go', origin + sec * 1000)
    })
  })
})

/** The count-in call already shown at song time ms, in the form countShown uses. */
function countInShown(ms) {
  for (let i = COUNT_CALLS.length - 1; i >= 0; i--) if (ms >= COUNT_CALLS[i] * 1000) return 10 + i
  return -1
}

// --- loading -------------------------------------------------------------------------------------

function setLoad(p) {
  el.loadFill.style.transform = `scaleX(${p})`
  loadPercent = Math.round(p * 100)
  el.loadText.textContent = T.loading(loadPercent)
}

async function load() {
  try {
    await MP.assets.load('boot')
    await Promise.all(BOOT_FILES.map(p => sound.decode(p)))
    // A phone's audio context can start suspended and nobody touches the screen on a mat: ask it to
    // run before the first sound instead of waiting for the first step.
    sound.unlock()
    if (!ATTRACT) sound.startTitle()
    await MP.assets.load('stage', (p) => setLoad(p * 0.85))
    // The runtime keeps the loaded bytes to itself; decoding fetches each file once more.
    let done = 0
    await Promise.all(STAGE_FILES.map(p => sound.decode(p).then(() => setLoad(0.85 + 0.15 * (++done / STAGE_FILES.length)))))
    loaded = true
    if (ATTRACT) return startAttract()
    el.title.classList.add('loaded')
    if (startRequested && (state === 'title' || state === 'boot')) toHowto()
  } catch (error) {
    loadFailed = true
    el.loadText.textContent = T.loadError
    console.warn(`neon-grid: ${error && error.message}`)
  }
}

// --- frame ---------------------------------------------------------------------------------------

const heldFn = (cell) => MP.isHeld(cell)
let last = MP.now()
let lost = false
let frameAvg = 16.7
let frameCheckMs = 0

function frame() {
  requestAnimationFrame(frame)
  const now = MP.now()
  const dtMs = Math.min(100, now - last)
  last = now
  if (lost) return
  adaptQuality(dtMs)
  if (paused) {
    stage.render()
    return
  }
  const dt = dtMs / 1000
  screenMs += dtMs

  if (state === 'title' || state === 'boot') {
    const t = stage.time
    for (let c = 1; c <= 9; c++) {
      const wave = Math.max(0, Math.sin(t * 2.2 - (cellRow(c) + cellCol(c)) * 0.75))
      stage.setMood(c, c % 2 ? COLORS.idle : COLORS.charge, 0.12 + wave * wave * 0.7)
    }
    demo(TITLE_DEMO, false)
  } else if (state === 'howto') {
    demo(HOWTO_DEMO, true)
    if (screenMs >= HOWTO_MIN_MS && !el.howto.classList.contains('ready')) el.howto.classList.add('ready')
  } else if (state === 'countdown' || state === 'play') {
    playFrame(now)
  } else if (state === 'results') {
    resultsFrame(dtMs)
  }
  stage.update(dt, heldFn)
  stage.render()
}

/** Which foot steps on `cell`: left column left foot, right column right foot. */
function footFor(cells, k) {
  if (cells.length === 2) return k
  return cellCol(cells[0]) === 0 ? 0 : 1
}

/**
 * The demo player: rings close on the demo's cells and a glowing foot steps from home onto each
 * at its moment, then back. `judged` also pops the judgement the real game would show.
 */
function demo(d, judged) {
  const n = d.steps.length
  // The step in progress: from its lift-off until its foot is home again.
  const since = screenMs - d.first
  const idx = Math.max(0, Math.floor((since + LIFT_MS) / d.period))
  for (let k = idx - 1; k <= idx + 1; k++) {
    if (k < 0) continue
    const at = d.first + k * d.period
    const cells = d.steps[k % n]
    const ahead = at - screenMs
    if (ahead <= APPROACH_MS && ahead >= -RING_TAIL_MS) for (const c of cells) stage.setRing(c, ahead / APPROACH_MS, -ahead / 1000)
  }
  const at = d.first + idx * d.period
  const cells = d.steps[idx % n]
  const local = screenMs - at
  let move = null
  if (local >= -LIFT_MS && local < 0) move = (local + LIFT_MS) / LIFT_MS
  else if (local >= 0 && local < STAY_MS) move = 1
  else if (local >= STAY_MS && local < STAY_MS + RETURN_MS) move = 1 - (local - STAY_MS) / RETURN_MS
  const fade = Math.min(1, Math.max(0, (screenMs - 250) / 400))
  const alpha = 0.85 * fade
  const used0 = move !== null && (cells.length === 2 || footFor(cells, 0) === 0)
  const used1 = move !== null && (cells.length === 2 || footFor(cells, 0) === 1)
  stage.setFoot(0, HOME_CELL, used0 ? cells[0] : HOME_CELL, used0 ? move : 0, alpha)
  stage.setFoot(1, HOME_CELL, used1 ? cells[cells.length - 1] : HOME_CELL, used1 ? move : 0, alpha)
  if (local >= 0 && demoHit !== idx) {
    demoHit = idx
    for (const c of cells) {
      stage.hit(c, 'perfect', 0.6)
      stage.press(c, 0.6)
      if (judged) judgeOn(c, 'perfect', null)
    }
  }
}

const drawRing = (note, ahead) => stage.setRing(note.cell, ahead / APPROACH_MS, -ahead / 1000)

function playFrame(now) {
  if (resumeUntil) {
    const left = resumeUntil - now
    const n = Math.ceil(left / 1000)
    if (left <= 0) {
      resumeUntil = 0
      countShown = countInShown(pausedSongMs)
    } else if (n !== countShown) {
      countShown = n
      el.count.textContent = String(n)
      restartAnimation(el.count, 'show resume')
    }
  }
  const songMs = resumeUntil ? pausedSongMs : now - songOrigin

  if (state === 'countdown' && !resumeUntil) {
    for (let i = COUNT_CALLS.length - 1; i >= 0; i--) {
      if (songMs >= COUNT_CALLS[i] * 1000) {
        if (countShown !== 10 + i) {
          countShown = 10 + i
          el.count.textContent = i < 3 ? String(3 - i) : 'GO!'
          restartAnimation(el.count, i < 3 ? 'show' : 'show go')
        }
        break
      }
    }
    if (songMs >= PLAY_START_MS) {
      state = 'play'
      hud.className = 'play'
    }
  }

  while (beatIndex < BEATS.length && BEATS[beatIndex].ms <= songMs) {
    stage.beat(BEATS[beatIndex].down ? 1 : 0.55)
    beatIndex++
  }
  for (let s = SECTIONS.length - 1; s >= 0; s--) {
    if (songMs >= MAP.sections[s].start * 1000) {
      if (sectionShown !== s) {
        sectionShown = s
        showSection(s)
        if (s > 0) {
          el.banner.innerHTML = T.banner(sectionName(s), SECTIONS[s].bpm)
          restartAnimation(el.banner, 'show')
        }
      }
      break
    }
  }

  if (!resumeUntil) scorer.update(songMs, onMiss)
  eachRing(scorer, songMs, drawRing)
  updateHud(songMs)
  if (songMs >= RESULTS_AFTER_MS && scorer.done) ATTRACT ? startAttract() : toResults()
}

function resultsFrame(dtMs) {
  const k = Math.min(1, Math.max(0, (screenMs - COUNT_FROM_MS) / COUNT_UP_MS))
  showCount(Math.round(k * COUNT_STEPS))
  if (!revealed && screenMs >= REVEAL_MS) {
    revealed = true
    el.results.classList.add('revealed')
    const r = el.rank.textContent
    stage.celebrate(r === 'S' ? COLORS.perfect : r === 'A' ? COLORS.idle : r === 'B' ? COLORS.good : COLORS.charge)
    sound.play('hit-perfect', undefined, 0.8)
  }
  if (!coached && screenMs >= COACH_MS) {
    coached = true
    el.results.classList.add('coached')
  }
  if (screenMs >= RESULTS_LOCK_MS && el.results.classList.contains('locked')) openResults()
  if (!exitSent && exitHold.update(dtMs)) {
    exitSent = true
    MP.exit()
  }
  const p = exitHold.progress
  stage.setHold(1, p)
  const permille = Math.round(p * 1000)
  if (permille !== holdShown) {
    holdShown = permille
    el.holdFill.style.transform = `scaleX(${permille / 1000})`
  }
}

function adaptQuality(dtMs) {
  frameAvg += (dtMs - frameAvg) * 0.05
  frameCheckMs += dtMs
  if (frameCheckMs < 2000) return
  frameCheckMs = 0
  if (frameAvg > 21 && stage.dpr > 1) stage.setPixelRatio(Math.max(1, stage.dpr - 0.25))
}

function layout() {
  const w = window.innerWidth
  const h = window.innerHeight
  stage.resize(w, h)
  const s = Math.min(w / 1920, h / 1080)
  hudW = w / s
  hudH = h / s
  hud.style.width = `${hudW}px`
  hud.style.height = `${hudH}px`
  hud.style.transform = `scale(${s})`
  fitActions()
}

// The results buttons in English and Japanese are together wider than a 16:9 HUD (and system
// fonts differ between phones): the row is scaled to fit, keeping each label on one line.
const ACTIONS_MARGIN = 60
function fitActions() {
  const first = el.actions.firstElementChild
  const last = el.actions.lastElementChild
  const need = last.offsetLeft + last.offsetWidth - first.offsetLeft
  const room = hudW - 2 * ACTIONS_MARGIN
  el.actions.style.transform = need > room ? `scale(${room / need})` : ''
}

const canvas = $('view')
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true })
canvas.addEventListener('webglcontextrestored', () => { stage.markTexturesDirty(); lost = false })
window.addEventListener('resize', layout)

// The system's reduced-motion setting calms the hits: no shake, softer flashes, fewer sparks.
const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')
stage.setCalm(!!calm?.matches)
calm?.addEventListener?.('change', (e) => stage.setCalm(e.matches))

applyLanguage(lang)
layout()
setScreen('boot')
el.title.classList.remove('loaded')
stage.update(0, heldFn)
stage.render()
requestAnimationFrame(() => {
  MP.ready()
  state = 'title'
  hud.className = 'title'
  requestAnimationFrame(frame)
})
load()
