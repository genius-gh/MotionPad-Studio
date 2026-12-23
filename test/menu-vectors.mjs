// Runs one scripted case from the shared vector file against the menu module and returns the log
// the GDScript test produces line for line: every event and every snapshot, as text.
const fmt = (v) => (Array.isArray(v) ? `[${v.join(',')}]` : String(v))
const eventLine = (e) => `event ${Object.keys(e).sort().map((k) => `${k}=${fmt(e[k])}`).join(' ')}`
const num = (x) => x.toFixed(3)

export function snapshot(m) {
  return [
    'snap',
    `captain=${m.captain === null ? 'none' : m.captain}`,
    `focus=${m.focus === null ? 'none' : m.focus}`,
    `scheme=${m.scheme === null ? 'none' : m.scheme}`,
    `hold=${num(m.holdProgress)}`,
    `marker=${m.showMarker}`,
    `changed=${m.changed}`,
    `idle=${m.idleHint}`,
    `ticks=${fmt(m.ticks)}`,
    `hint=${m.hint}`,
  ].join(' | ')
}

export function runCase(createMenu, c) {
  const m = createMenu({ seats: c.seats, options: c.options, mode: c.mode ?? 'choose', captain: c.captain ?? null, roles: c.roles ?? {}, timings: c.timings ?? {}, lang: c.lang ?? 'en' })
  const log = []
  const take = (events) => events.forEach((e) => log.push(eventLine(e)))
  for (const [op, a, b] of c.steps) {
    if (op === 'down' || op === 'up') take(m.feed({ type: op, player: a, key: b }))
    else if (op === 'tick') take(m.tick(a))
    else if (op === 'pointer') take(m.pointer(a))
    else if (op === 'captain') take(m.setCaptain(a < 0 ? null : a)) // a hand in the game
    else if (op === 'host') take(m.hostCaptain(a < 0 ? null : a))
    else if (op === 'page') m.setPage({ options: a, mode: b })
    else if (op === 'snap') log.push(snapshot(m))
    else if (op === 'idle') log.push(`idle ${m.idleText}`)
    else throw new Error(`unknown step ${op}`)
  }
  return log
}
