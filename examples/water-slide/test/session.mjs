// A scripted session through the flow (menus and rules together), the way the page drives it.
import { menuMove } from '../src/autopilot.js'
import { createFlow } from '../src/flow.js'
import { POSITION_CELLS, seatsFor } from '../src/pad-map.js'
import { STEP_MS, createRules } from '../src/rules.js'

export function createSession(layout, { count, players = null, captain = null, lang = 'en', timings, attract } = {}) {
  const seats = seatsFor(layout, count, players)
  const rules = createRules({ seats })
  const routes = []
  const waves = []
  const flow = createFlow({
    rules, layout, players: seats, captain, lang, timings, attract,
    hooks: { setRoute: (r) => routes.push(r), wave: (p) => waves.push(p), leave: () => routes.push('exit') },
  })
  const session = {
    layout, rules, flow, routes, waves, clock: 0, log: [],
    st: rules.state(),
    /** Advance the game clock by ms; returns the menu events produced. */
    adv(ms) {
      const end = session.clock + ms
      const out = []
      while (session.clock < end) {
        session.clock = Math.min(end, session.clock + STEP_MS)
        out.push(...flow.tick(session.clock))
      }
      session.log.push(...rules.drain().map(e => e.type))
      return out
    },
    /** Steps by one seat on several tiles at the same moment (a chord), then their releases. */
    chord(player, names) {
      const cells = names.map(name => [name, POSITION_CELLS[layout][seats[player].group][name]])
      const out = []
      for (const [name, cell] of cells) out.push(...flow.feed({ type: 'down', player, key: name, cell, t: session.clock, strength: 1 }))
      for (const [name, cell] of cells) out.push(...flow.feed({ type: 'up', player, key: name, cell, t: session.clock }))
      return out
    },
    /** A step by a seat on the tile with this position name (and its release). */
    step(player, name, { hold = 0 } = {}) {
      const cell = POSITION_CELLS[layout][seats[player].group][name]
      const e = { type: 'down', player, key: name, cell, t: session.clock, strength: 1 }
      const out = flow.feed(e)
      if (hold) session.adv(hold)
      out.push(...flow.feed({ type: 'up', player, key: name, cell, t: session.clock }))
      return out
    },
    /** A step on some tile of the seat (the name does not matter in a run). */
    anyStep(player) { return session.step(player, Object.keys(POSITION_CELLS[layout][seats[player].group])[0]) },
    /** What the captain presses to reach `target` on a choose-one page, until the page changes. */
    navigate(target, { maxSteps = 20 } = {}) {
      const page = flow.page
      for (let i = 0; i < maxSteps && flow.page === page && session.st.mode === modeOf(page); i++) {
        const m = menuMove({ ...pick(flow.menu), options: flow.menu.options }, target)
        if (m.claim) session.anyStep(flow.menu.seated[0])
        else if (m.touch) flow.pointer(target)
        else if (m.wait) session.adv(500)
        else if (m.chord) session.chord(flow.menu.captain, m.chord.map(r => flow.menu.roles[r]))
        else session.step(flow.menu.captain, flow.menu.roles[m.role])
        session.adv(250)
      }
    },
  }
  return session
}

const modeOf = (page) => (page === 'ready' ? 'intro' : page)
const pick = (menu) => ({ captain: menu.captain, focus: menu.focus, scheme: menu.scheme, roles: menu.roles })
