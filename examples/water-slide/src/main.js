// Water Slide: page wiring. The rules, the three.js view, the sound and the text each live in
// their own module; this file feeds mat events in, runs the frame loop and connects the parts.
import { Sound, MUSIC_FILE, SOUND_FILES } from './audio.js'
import { COURSES } from './courses.js'
import { createFlow, followHostCaptain } from './flow.js'
import { createHud, tipFits } from './hud.js'
import { createMenuView } from './menu-ui.js'
import { createRules } from './rules.js'
import { nextSteps, shownSteps } from './steps.js'
import { HTML_LANG, createText, fontOf, pickLanguage } from './strings.js'
import { createView } from './view.js'

const MP = window.MotionPad
// The game shows itself with nobody on the mat: a web site's demonstration, the preview video.
const attract = MP.attract === true
const params = new URLSearchParams(location.search)
// The app's display language when the host gives one; a browser without a host has its own.
let lang = pickLanguage(MP.language ?? navigator.language)
let t = createText(lang)
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
function showLanguage() {
  document.documentElement.lang = HTML_LANG[lang]
  document.title = t('title')
}
showLanguage()

const stage = document.getElementById('stage')
function fit() {
  const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
  stage.style.transform = `translate(${(window.innerWidth - 1920 * k) / 2}px, ${(window.innerHeight - 1080 * k) / 2}px) scale(${k})`
}
window.addEventListener('resize', fit)
fit()

const fixedScale = Number(params.get('scale'))
const view = createView(document.getElementById('view'), { scale: fixedScale > 0 ? fixedScale : 0.75, reducedMotion })
const layout = ['cross2', 'pairs4'].includes(MP.layout) ? MP.layout : 'pairs4'
const hud = createHud(document.getElementById('hud'), t, { layout })
document.getElementById('hud').classList.toggle('attract', attract)
const sound = new Sound()
const seatsNow = () => MP.players.map(p => ({ player: p.player, group: p.group ?? p.player, cells: [...p.cells] }))
const rules = createRules({ seats: seatsNow() })
const st = rules.state()
const flow = createFlow({
  rules,
  layout,
  players: seatsNow(),
  lang,
  attract,
  hooks: {
    setRoute: (route) => MP.setRoute(route),
    leave: () => MP.exit(),
    wave: (player) => { menuView.wave(player); sound.play(`push${flow.menu.group(player) % 4}`, { gain: 0.5 }) },
  },
})
const menuView = createMenuView(document.getElementById('menu'), {
  onPick: (id) => { sound.unlock(); handle(flow.pointer(id)) },
  onCaptain: (player) => flow.setCaptain(player),
})
hud.onCaptain((player) => flow.setCaptain(player))
followHostCaptain(MP, flow)
const menuLabels = () => {
  const label = {}
  COURSES.forEach((c, i) => {
    const b = st.bests[i]
    label[`course${i}`] = { text: t(`course${i}`), detail: t(`courseTag${i}`), best: b ? `★ ${b.stars}/${b.starsTotal}   ${b.score}` : '' }
  })
  label.again = { text: t('again') }
  label.next = { text: st.courseIndex + 1 < COURSES.length ? t('next') : t('allDone') }
  label.title = { text: t('backTitle') }
  return label
}

let tipAt = -1e9
let tipKey = null
const shown = {}
let lastSyncPop = -1e9
let weakRun = 0
let weakAt = 0
let spinSince = null
let lastSeatCount = st.seats.length
const clockNow = () => MP.now()

function tip(key, now, { once = false, gap = 9000, ms = 4200 } = {}) {
  if (attract || !tipFits(st) || (once && shown[key])) return
  if (now - (shown[`t${key}`] ?? -1e9) < 24000 || now - tipAt < gap) return
  shown[key] = true
  shown[`t${key}`] = now
  tipAt = now
  tipKey = key
  hud.showTip(t(key), ms)
}

function handle(events) {
  const now = clockNow()
  for (const e of events) {
    view.onEvent(e, st)
    switch (e.type) {
      case 'push':
        sound.play(`push${e.group % 4}`, { gain: e.sync ? 1 : 0.9 })
        hud.bumpCard(e.seat)
        if (e.weak) {
          weakRun = now - weakAt < 3000 ? weakRun + 1 : 1
          weakAt = now
          if (weakRun >= 5) { tip('mashTip', now); weakRun = 0 }
        }
        break
      case 'sync':
        sound.play('sync')
        if (st.mode === 'play' && now - lastSyncPop > 6000) { lastSyncPop = now; hud.popText(t('syncPop')) }
        break
      case 'hit':
        sound.play('bump')
        break
      case 'scrape': sound.play('scrape'); break
      case 'bump':
        if (e.kind === 'wall') sound.play('bump')
        hud.popText(t('bumpPop'))
        break
      case 'star': sound.star(now); break
      case 'boost': sound.play('boost'); hud.popText(t('boostPop')); break
      case 'count': hud.countText(String(e.n)); sound.play('count'); break
      case 'go': hud.countText(t('go')); sound.play('go'); break
      case 'finish': sound.play('finish'); hud.popText(t('finish')); sound.duck(0.3, 0.4); break
      case 'rescue': sound.play('splash'); break
      case 'idle': tip('idleTip', now, { gap: 4000 }); break
      case 'mode':
        if (e.mode === 'results') { sound.play('results'); sound.duck(0.5, 0.4) }
        else if (e.mode === 'intro' || e.mode === 'title') sound.duck(1, 0.8)
        else if (e.mode === 'play') sound.duck(1, 1)
        if (e.mode === 'play' || e.mode === 'intro') spinSince = null
        break
      case 'course': sound.play('select'); break
      case 'move': sound.play('select', { gain: 0.5 }); break
      default:
    }
  }
}

function onMatEvent(e) {
  sound.unlock()
  sound.startMusic()
  handle(flow.feed(e))
  handle(rules.drain())
}

MP.on('down', onMatEvent)
MP.on('up', (e) => { flow.feed(e) })
MP.on('pause', () => { rules.pause(); sound.freeze(); handle(rules.drain()) })
MP.on('resume', () => { rules.resume(); sound.thaw(); handle(rules.drain()) })

// The host's first language may arrive after the first screen is drawn, so every text is redrawn.
function setLanguage(tag) {
  const next = pickLanguage(tag)
  if (next === lang) return
  lang = next
  t = createText(lang)
  showLanguage()
  hud.setText(t)
  flow.setLang(lang)
}
try {
  MP.on('languagechange', (e) => setLanguage(e.language))
} catch {
  // A host older than languagechange refuses the event name; the language read at boot stays.
}

function watchSeats(now) {
  const seats = seatsNow()
  if (seats.length !== lastSeatCount || JSON.stringify(seats) !== JSON.stringify(st.seats.map(s => ({ player: s.player, group: s.group, cells: s.cells })))) {
    if (seats.length < lastSeatCount && st.mode !== 'title') { hud.showTip(t('leave'), 5000); tipKey = 'leave'; tipAt = now }
    lastSeatCount = seats.length
    flow.setPlayers(seats)
  }
}

window.__probe = () => ({
  // Until its first run begins a demonstration names no steps at all, or the time would count against it.
  next: attract && st.mode === 'title' ? undefined : nextSteps(st, flow),
  shown: shownSteps(st, flow, hud.el.tip.classList.contains('show') ? tipKey : null),
  state: st.mode,
  layout,
  score: st.mode === 'play' || st.mode === 'finish' ? Math.round(st.s) + st.stars * 100 : st.result?.score ?? 0,
  courseIndex: st.courseIndex,
  s: st.s, x: st.x, vx: st.vx, v: st.v, yaw: st.yaw, timeS: st.timeS, countdown: st.countdown,
  stars: st.stars, bumps: st.bumps, syncs: st.syncs, paused: st.paused, assist: st.assist,
  page: flow.page, ticks: flow.menu.ticks, introShort: st.introShort,
  menu: { captain: flow.menu.captain, focus: flow.menu.focus, options: flow.menu.options, scheme: flow.menu.scheme, roles: flow.menu.roles, hint: flow.menu.hint },
  seats: st.seats.map(s => ({ player: s.player, group: s.group, cells: s.cells, deg: s.deg, idle: s.idle })),
  collected: st.collected, calls: view.info().render.calls, triangles: view.info().render.triangles, scale: view.renderScale,
})

// Adaptive resolution: drop the render scale when frames run long, never below a floor. True when it
// changed, which leaves the canvas empty until it is drawn again.
const frames = { sum: 0, n: 0, last: null, lock: 0, ms: [] }
function adapt(dtMs) {
  if (fixedScale > 0) return false
  frames.sum += dtMs
  frames.n++
  if (frames.n < 90) return false
  const avg = frames.sum / frames.n
  frames.sum = 0
  frames.n = 0
  if (frames.lock > 0) { frames.lock--; return false }
  const before = view.renderScale
  if (avg > 22 && view.renderScale > 0.5) { view.setRenderScale(view.renderScale - 0.1); frames.lock = 1 }
  else if (avg < 13 && view.renderScale < 0.9) { view.setRenderScale(view.renderScale + 0.05); frames.lock = 3 }
  return view.renderScale !== before
}

let lastFrame = null
function frame(nowPage) {
  const now = clockNow()
  const dtMs = lastFrame === null ? 16.7 : Math.min(60, nowPage - lastFrame)
  lastFrame = nowPage
  const dt = dtMs / 1000
  if (!st.paused) {
    handle(flow.tick(now))
    watchSeats(now)
    handle(rules.drain())
  } else flow.tick(now)
  if (st.mode === 'play' && Math.abs(st.yaw) > 0.5) {
    spinSince ??= now
    if (now - spinSince > 1400) { tip('spinTip', now); spinSince = null }
  } else spinSince = null
  view.update(st, st.paused ? 0 : dt, COURSES)
  const ui = { ticks: flow.menu.ticks, captain: flow.menu.captain, marker: flow.menu.showMarker }
  hud.update(st, ui)
  menuView.update(flow.menu, {
    show: flow.page !== null && !attract,
    kind: flow.page,
    labels: menuLabels(),
    startLabel: t('introStart'),
    captainNow: (n) => t('captainNow').replace('{n}', n),
  })
  view.render()
  if (adapt(dtMs)) view.render()
  requestAnimationFrame(frame)
}

async function boot() {
  hud.setLoad(0.05)
  try { await document.fonts.load(`800 40px "${fontOf(lang).family}"`, t('title')) } catch { /* the page falls back to a system font */ }
  await MP.assets.load('boot', (p) => hud.setLoad(0.05 + p * 0.3))
  hud.update(st)
  view.update(st, 0.016, COURSES)
  view.warm()
  view.render()
  requestAnimationFrame((nowPage) => {
    frame(nowPage)
    MP.ready()
  })
  await MP.assets.load('stage', (p) => hud.setLoad(0.35 + p * 0.65))
  hud.setLoad(1)
  await Promise.all([...SOUND_FILES, MUSIC_FILE].map(f => sound.decode(f)))
  sound.startMusic()
  if (attract) flow.show()
}

boot()
