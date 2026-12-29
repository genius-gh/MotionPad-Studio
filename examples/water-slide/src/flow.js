// What the screens do with a step: the rules know the ring, this file knows the menus. The
// captain (the one the host names, else the first player to step) runs the course choice and the
// results page; everyone ticks the "ready" page for themselves; during a run every step is a push.
// No DOM, no clock of its own: it follows the game clock, so a pause stops the menu timers too.
import { createMenu, presetSeats, seatGroups } from './menu.js'

export const COURSE_IDS = Object.freeze(['course0', 'course1', 'course2'])
export const RESULT_IDS = Object.freeze(['again', 'next', 'title'])
const MENU_MODES = new Set(['title', 'results', 'summary'])
/** A run of the demonstration: which course, how far down it begins (just before the first stars), and how long its finish shows. */
export const ATTRACT = Object.freeze({ course: 2, from: 22, finishS: 3 })

/**
 * rules: the object from createRules. layout / players: MotionPad.layout and MotionPad.players.
 * captain: a player index when the host names one, otherwise the first seated stepper leads.
 * hooks: { setRoute(route), leave(), wave(player), captain(event) }, all optional.
 * attract: the game shows itself with nobody on the mat: show() begins, and one run follows another
 * without a menu, a page or results in between.
 */
export function createFlow({ rules, layout, players, captain = null, lang = 'en', hooks = {}, timings = {}, attract = false }) {
  const seats = []
  const groups = []
  const fill = (list) => { seats.length = 0; seats.push(...presetSeats(layout, list)); groups.length = 0; groups.push(...seatGroups(list)) }
  fill(players)
  const menu = createMenu({ seats, groups, options: COURSE_IDS, mode: 'choose', lang, timings: { pageIgnoreMs: 0, ...timings } })
  const st = rules.state()
  let lastMode = null
  let lastClock = null
  let host = captain
  menu.hostCaptain(host)

  const lockFor = () => (st.mode === 'title' ? 0.6 : st.mode === 'results' ? 2.4 : st.mode === 'summary' ? 3 : 0)
  const readyPage = () => st.mode === 'intro' && !st.introShort

  // The menu follows the game's mode, so a page change by any route (a confirm, a finished run, a
  // test that jumps straight to a course) lands the menu on the right page.
  function sync() {
    if (st.mode === lastMode && !(readyPage() && menu.mode !== 'ready')) return
    lastMode = st.mode
    if (st.mode === 'title') menu.setPage({ options: COURSE_IDS, mode: 'choose' })
    else if (st.mode === 'results') menu.setPage({ options: RESULT_IDS, mode: 'choose' })
    else if (st.mode === 'summary') menu.setPage({ options: ['title'], mode: 'choose' })
    else if (readyPage()) menu.setPage({ options: [], mode: 'ready' })
    hooks.setRoute?.(MENU_MODES.has(st.mode) || readyPage() ? 'menu' : 'game')
  }

  function act(events) {
    for (const e of events) {
      if (e.type === 'wave') hooks.wave?.(e.player)
      else if (e.type === 'captain') hooks.captain?.(e)
      else if (e.type === 'allReady') rules.startCountdown()
      else if (e.type === 'confirm') choose(e.id)
      else if (e.type === 'back' && st.mode === 'results') rules.toTitle()
      else if (e.type === 'leave') hooks.leave?.()
    }
    sync()
    return events
  }

  function choose(id) {
    if (st.mode === 'title') {
      const index = COURSE_IDS.indexOf(id)
      if (index >= 0 && index < rules.courses.length) rules.openCourse(index)
    } else if (st.mode === 'results') {
      if (id === 'again') rules.openCourse(st.courseIndex)
      else if (id === 'next') {
        if (st.courseIndex + 1 < rules.courses.length) rules.openCourse(st.courseIndex + 1)
        else rules.toSummary()
      } else if (id === 'title') rules.toTitle()
    } else if (st.mode === 'summary') rules.toTitle()
  }

  function show() {
    rules.openCourse(ATTRACT.course, { from: ATTRACT.from })
    sync()
  }

  sync()

  return {
    menu,
    show,
    get page() { return readyPage() ? 'ready' : MENU_MODES.has(st.mode) ? st.mode : null },
    get locked() { return MENU_MODES.has(st.mode) && st.modeT < lockFor() },
    /** A MotionPad down or up event. Menus take it from the captain; a run takes every step as a push. */
    feed(e) {
      if (MENU_MODES.has(st.mode)) return st.modeT < lockFor() ? [] : act(menu.feed(e))
      rules.feed(e)
      return readyPage() ? act(menu.feed(e)) : []
    },
    /** Advance to game time t (ms): the rules, then the menu by the time the rules really advanced. */
    tick(t) {
      rules.tick(t)
      if (attract && st.mode === 'finish' && st.modeT >= ATTRACT.finishS) show()
      const now = rules.clockMs()
      const moved = st.paused || lastClock === null ? 0 : Math.min(now - lastClock, 250)
      lastClock = now
      const out = moved > 0 ? act(menu.tick(moved)) : []
      sync()
      return out
    },
    /** A touch on an option (or on the start button of the ready page): anyone, any time. */
    pointer(id) { return act(menu.pointer(id)) },
    /** A hand picked a captain in the game. The host's captain is changed in the host, or the two would disagree. */
    setCaptain(player) { return host === null ? act(menu.setCaptain(player)) : [] },
    /** The host named a captain (a player index) or nobody (null); it holds at once, paused or in a run. */
    hostCaptain(player) {
      host = player
      return act(menu.hostCaptain(player))
    },
    /** The seated players changed (someone left, someone joined). */
    setPlayers(list) {
      fill(list)
      if (menu.captain !== null && !menu.seated.includes(menu.captain)) {
        menu.hostCaptain(null) // the menu lets nobody else change a captain the host named
        menu.setCaptain(null)
      }
      if (host !== null) act(menu.hostCaptain(host))
      rules.setSeats(list)
    },
    setLang(next) { menu.setLang(next) },
  }
}

/**
 * Keeps the flow's captain the host's: MotionPad.captain, then every captainchange. An older
 * runtime has no such member and throws for the event's name, so the member is looked for first.
 */
export function followHostCaptain(MP, flow) {
  if (!('captain' in MP)) return
  flow.hostCaptain(MP.captain)
  MP.on('captainchange', (e) => flow.hostCaptain(e.player))
}
