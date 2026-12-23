// Menu control for a floor-mat game, with no DOM, no timers and no clock of its own. The game
// feeds in steps (`feed`) and elapsed time (`tick`); every call returns the events it caused.
// The captain is the one the host names (`hostCaptain`), else the first seated player to step, and the
// only one whose steps move the menu.
// Every timing below is an untested starting point: nobody has stepped on a real mat with it.

export const TIMINGS = Object.freeze({
  chordMs: 100, // two-cell captain: the second cell's down within this long of the first confirms
  holdLeaveMs: 2000, // hold the leave cell this long to leave
  readyWaitMs: 10000, // an all-ready page: after this the captain may start with those who ticked
  changeIgnoreMs: 1500, // after a captain change, steps are ignored for this long
  pageIgnoreMs: 1500, // and after setPage: feet still moving would step a results page away unread
  idleMs: 20000, // captain quiet this long, and someone else steps: show the idle hint
  idleHintMs: 4000,
})

const WORDS = {
  en: {
    names: {},
    cells: { 1: 'front-left', 2: 'front', 3: 'front-right', 4: 'left', 6: 'right', 7: 'back-left', 8: 'back', 9: 'back-right' },
    prev: 'previous', next: 'next', confirm: 'OK', back: 'back',
    both: 'both together',
    leave: (s) => `hold ${s} s = leave`,
    tap: 'Tap the screen to choose',
    yours: 'your cell',
    noCaptain: 'The first player to step runs the menu',
    ready: 'Everyone: step on one of your own cells when ready',
    forceStart: 'Captain: step again to start with those who are ready',
    idle: 'Captain idle - change it by hand',
    idleHost: 'Captain idle - pause to change the captain in the app',
    eq: (a, b) => `${a} = ${b}`,
  },
  'zh-TW': {
    names: { front: '前', back: '後', left: '左', right: '右' },
    cells: { 1: '左前', 2: '前', 3: '右前', 4: '左', 6: '右', 7: '左後', 8: '後', 9: '右後' },
    prev: '上一個', next: '下一個', confirm: '確定', back: '返回',
    both: '兩格一起踩',
    leave: (s) => `按住 ${s} 秒＝離開`,
    tap: '用手點畫面來選',
    yours: '踩你的格',
    noCaptain: '第一個踩的人操作選單',
    ready: '大家準備好就踩自己的任一格',
    forceStart: '隊長再踩一次，帶已準備好的人先開始',
    idle: '隊長沒動？可以用手換隊長',
    idleHost: '隊長沒動？暫停後在 App 換隊長',
    eq: (a, b) => `${a}＝${b}`,
  },
  'zh-Hans': {
    names: { front: '前', back: '后', left: '左', right: '右' },
    cells: { 1: '左前', 2: '前', 3: '右前', 4: '左', 6: '右', 7: '左后', 8: '后', 9: '右后' },
    prev: '上一个', next: '下一个', confirm: '确定', back: '返回',
    both: '两格一起踩',
    leave: (s) => `按住 ${s} 秒＝离开`,
    tap: '用手点屏幕来选',
    yours: '踩你的格',
    noCaptain: '第一个踩的人操作菜单',
    ready: '大家准备好就踩自己的任意一格',
    forceStart: '队长再踩一次，带已准备好的人先开始',
    idle: '队长没动？可以用手换队长',
    idleHost: '队长没动？暂停后在 App 换队长',
    eq: (a, b) => `${a}＝${b}`,
  },
  ja: {
    names: { front: '前', back: '後ろ', left: '左', right: '右' },
    cells: { 1: '左前', 2: '前', 3: '右前', 4: '左', 6: '右', 7: '左後ろ', 8: '後ろ', 9: '右後ろ' },
    prev: '前の項目', next: '次の項目', confirm: '決定', back: '戻る',
    both: '両方同時に踏む',
    leave: (s) => `${s}秒踏み続ける＝終了`,
    tap: '画面をタップして選ぶ',
    yours: '自分のマスを踏む',
    noCaptain: '最初に踏んだ人がメニューを操作します',
    ready: '準備ができたら、自分のマスのどれかを踏んでください',
    forceStart: 'キャプテン：もう一度踏むと、準備ができた人だけで始めます',
    idle: 'キャプテンが動かない？手で交代できます',
    idleHost: 'キャプテンが動かない？一時停止してアプリでキャプテンを変更',
    eq: (a, b) => `${a}＝${b}`,
  },
}

/**
 * The WORDS key for a BCP 47 language tag (MotionPad.language when the host gives it, else
 * navigator.language): 'en', 'zh-TW' (Traditional Chinese), 'zh-Hans' or 'ja'. Case and the
 * separator (- or _) do not matter. For Chinese a script subtag decides, then the region (TW, HK
 * and MO are Traditional, every other region Simplified). Anything else, or no tag, is English.
 */
export function pickLang(tag) {
  if (typeof tag !== 'string') return 'en'
  const parts = tag.toLowerCase().split(/[-_]/)
  if (parts[0] === 'ja') return 'ja'
  if (parts[0] !== 'zh') return 'en'
  const script = parts[1]?.length === 4 ? parts[1] : null
  if (script === 'hant') return 'zh-TW'
  if (script === 'hans') return 'zh-Hans'
  return ['tw', 'hk', 'mo'].includes(parts[script ? 2 : 1]) ? 'zh-TW' : 'zh-Hans'
}

const CROSS_NAMES = ['front', 'left', 'right', 'back']
const PRESETS = {
  full: [['1', '2', '3', '4', '6', '7', '8', '9']],
  cross2: [CROSS_NAMES, CROSS_NAMES],
  pairs4: [['left', 'right'], ['left', 'right'], ['left', 'right'], ['left', 'right']],
  solo8: Array.from({ length: 8 }, () => ['step']),
}

/**
 * Position names for a preset layout, indexed by player, for the players MotionPad.players lists.
 * A custom layout has no preset: write its table from game.json.
 */
/**
 * Every character the menu can show in these languages (BCP 47 tags, read as pickLang reads them).
 * A game that bundles a font subset checks it against the languages it declares in game.json.
 */
export function menuCharacters(tags) {
  const out = new Set()
  const add = (v) => {
    if (typeof v === 'string') for (const ch of v) out.add(ch)
    else if (typeof v === 'function') add(v('', ''))
    else if (v && typeof v === 'object') for (const x of Object.values(v)) add(x)
  }
  for (const tag of tags) add(WORDS[pickLang(tag)])
  return [...out].sort().join('')
}

export function presetSeats(layout, players) {
  const names = PRESETS[layout] ?? []
  const seats = []
  for (const { player, group } of players) {
    while (seats.length <= player) seats.push([])
    seats[player] = names[group ?? player] ?? []
  }
  return seats
}

/**
 * Where each player stands, indexed by player, for the players MotionPad.players lists. A host
 * that does not send `group` (an older one) gets the player's own index.
 */
export function seatGroups(players) {
  const groups = []
  for (const { player, group } of players) groups[player] = group ?? player
  return groups
}

/**
 * Calls take(player) with the captain the host names: MotionPad.captain now, then every
 * captainchange, a player index (0 is one) or null for nobody. An app older than the captain has no
 * such member and its runtime throws for the event's name, so the member is looked for first; take
 * is then never called.
 */
export function followHostCaptain(MP, take) {
  if (!('captain' in MP)) return
  take(MP.captain)
  MP.on('captainchange', (e) => take(e.player))
}

// A player's number, colour and shape follow the mat group they stand on, never the order they
// arrived in. Groups 5 to 8 repeat the colours and shapes of 1 to 4 and add a ring.
export const SEAT_FILLS = Object.freeze(['#d32f36', '#f2b300', '#2fa37a', '#6a4fd6'])
export const SEAT_SHAPES = Object.freeze(['circle', 'square', 'triangle', 'diamond'])

/** { number, colour, shape, ring } of a mat group (0-based). The number is always printed too. */
export function seatMarker(group) {
  return { number: group + 1, colour: SEAT_FILLS[group % 4], shape: SEAT_SHAPES[group % 4], ring: group >= 4 }
}

// Where each position name lies in its laid-out group (column, row), the player's home spot in
// the middle. Cells 1 to 9 lie as on the whole mat.
const SPOTS = { front: [1, 0], left: [0, 1], right: [2, 1], back: [1, 2] }
const cellSpot = (n) => (/^[1-46-9]$/.test(n) ? [(n - 1) % 3, Math.floor((n - 1) / 3)] : null)

/**
 * Where a seat's tiles lie once the mat is laid out as the last step of the layout's
 * pad-setup.json leaves it, for tileGlyph: { turn, home: [x, y], spots: { <name>: [x, y] } }, the
 * centres in tiles (y grows away from the phone), `home` where the player's feet are and `turn`
 * the angle the seat's piece is turned by. `file` is the parsed pad-setup.json of a game whose
 * game.json names one ("padSetup"; the package has it at the top, next to the entry page),
 * `group` the seat's mat group and `cells` that group's { position name: cell }, as game.json
 * declares the layout. Null when the file gives the layout no steps or does not place every cell
 * of the seat.
 */
export function setupSeat(file, layoutId, group, cells) {
  const steps = file?.layouts?.[layoutId]?.steps
  const last = Array.isArray(steps) ? steps[steps.length - 1] : undefined
  const feet = Array.isArray(last?.feet) ? last.feet.find((f) => Array.isArray(f) && f[2] === group) : undefined
  if (!feet || !Array.isArray(last.pieces) || !cells) return null
  let turn = null
  const spots = {}
  for (const [name, cell] of Object.entries(cells)) {
    const piece = last.pieces.find((p) => p && p.tiles && Object.hasOwn(p.tiles, String(cell)))
    if (!piece) return null
    // A group is laid in one piece, so every tile of a seat turns by the same angle.
    if (turn !== null && (piece.turn ?? 0) !== turn) return null
    turn = piece.turn ?? 0
    const [dx, dy] = piece.tiles[String(cell)]
    const a = (turn * Math.PI) / 180
    spots[name] = [piece.at[0] + dx * Math.cos(a) - dy * Math.sin(a), piece.at[1] + dx * Math.sin(a) + dy * Math.cos(a)]
  }
  return turn === null ? null : { turn, home: [feet[0], feet[1]], spots }
}

/**
 * setupSeat for each player MotionPad.players lists, indexed by player (null for a seat it cannot
 * place). `table` is the layout as game.json declares it: one { position name: cell } per group.
 * MotionPad.players gives each player's cells without their names, so the names come from the
 * table, never from the order of those cells.
 */
export function setupSeats(file, layoutId, players, table) {
  const seats = []
  for (const { player, group } of players) {
    while (seats.length <= player) seats.push(null)
    const cells = table?.[group ?? player]
    seats[player] = cells ? setupSeat(file, layoutId, group ?? player, cells) : null
  }
  return seats
}

const round4 = (v) => Math.round(v * 10000) / 10000 + 0

// A glyph from setupSeat: the seat's tiles round the player's feet, as the laid-out mat has them.
function seatGlyph(names, keys, seat) {
  if (!names.every((n) => Object.hasOwn(seat.spots, n))) return null
  const a = (seat.turn * Math.PI) / 180
  const half = 0.5 * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)))
  const centres = names.length === 1 ? [seat.spots[names[0]]] : [seat.home, ...names.map((n) => seat.spots[n])]
  const x0 = Math.min(...centres.map((c) => c[0])) - half
  const y0 = Math.min(...centres.map((c) => c[1])) - half
  const box = (c) => [round4(c[0] - 0.5 - x0), round4(c[1] - 0.5 - y0)]
  return {
    cols: round4(Math.max(...centres.map((c) => c[0])) + half - x0),
    rows: round4(Math.max(...centres.map((c) => c[1])) + half - y0),
    turn: seat.turn,
    home: names.length === 1 ? null : box(seat.home),
    tiles: names.map((n) => {
      const [x, y] = box(seat.spots[n])
      return { x, y, lit: keys.includes(n) }
    }),
  }
}

/**
 * A small picture of a seat's own tiles with the ones to step lit, so a player sees which tile to
 * step without reading a cell number: { cols, rows, home, tiles: [{ x, y, lit }] }, `home` being
 * the faded spot the player stands on ([x, y] or null). `key` is one position name, or an array
 * of them for tiles stepped together. Null for names it cannot place (a custom layout): show the
 * name instead.
 * With `seat` (setupSeat of a game with a pad-setup.json) the picture is the seat as that file
 * lays it out, any custom layout included, and carries `turn`: each tile (and the home spot) is
 * the box at x, y turned by `turn` degrees about its middle, and x, y, cols and rows may be
 * fractions.
 */
export function tileGlyph(names, key, seat = null) {
  const keys = Array.isArray(key) ? key : [key]
  if (!names || !keys.length || !keys.every((k) => names.includes(k))) return null
  if (seat) return seatGlyph(names, keys, seat)
  if (names.length === 1) return { cols: 1, rows: 1, home: null, tiles: [{ x: 0, y: 0, lit: true }] }
  const spots = names.every((n) => Object.hasOwn(SPOTS, n)) ? names.map((n) => SPOTS[n]) : names.map(cellSpot)
  if (spots.includes(null)) return null
  const all = [...spots, [1, 1]]
  const x0 = Math.min(...all.map((s) => s[0]))
  const y0 = Math.min(...all.map((s) => s[1]))
  return {
    cols: Math.max(...all.map((s) => s[0])) - x0 + 1,
    rows: Math.max(...all.map((s) => s[1])) - y0 + 1,
    home: [1 - x0, 1 - y0],
    tiles: names.map((n, i) => ({ x: spots[i][0] - x0, y: spots[i][1] - y0, lit: keys.includes(n) })),
  }
}

const seconds = (ms) => String(Number((ms / 1000).toFixed(1)))

/**
 * Which role each of a seat's position names plays, from how many cells the seat has.
 * `overrides` is { prev, next, confirm, back, leave } by position name; a name the seat does not
 * have is ignored. `leave` is the cell that must be held to leave; it defaults to `back`.
 */
export function resolveRoles(names, overrides = {}) {
  const has = (n) => names.includes(n)
  let scheme
  const roles = {}
  if (names.length >= 4) {
    scheme = 'dpad'
    if (['left', 'right', 'front', 'back'].every(has)) Object.assign(roles, { prev: 'left', next: 'right', confirm: 'front', back: 'back' })
    else if (['4', '6', '2', '8'].every(has)) Object.assign(roles, { prev: '4', next: '6', confirm: '2', back: '8' })
    else Object.assign(roles, { prev: names[0], next: names[1], confirm: names[2], back: names[3] })
  } else if (names.length === 3) {
    scheme = 'three'
    Object.assign(roles, { prev: names[0], confirm: names[1], next: names[2] })
  } else if (names.length === 2) {
    scheme = 'pair'
    Object.assign(roles, { prev: names[0], next: names[1] })
  } else {
    scheme = 'tap'
    if (names.length === 1) roles.confirm = names[0]
  }
  if (scheme !== 'tap') {
    for (const role of ['prev', 'next', 'confirm', 'back']) {
      const name = overrides[role]
      if (name === undefined || !has(name)) continue
      for (const other of Object.keys(roles)) if (roles[other] === name) delete roles[other]
      roles[role] = name
    }
  }
  let leave = null
  if (scheme !== 'tap') {
    const wanted = overrides.leave !== undefined ? overrides.leave : roles.back
    const taken = ['prev', 'next', 'confirm'].some((r) => roles[r] === wanted)
    if (wanted && has(wanted) && !taken) leave = wanted
  }
  return { scheme, roles, leave }
}

/**
 * seats: one array of position names per player, in the order the layout declares them; a missing
 * or empty entry is a player who is not seated.
 * groups: the mat group of each player (seatGroups); a player without one stands for themselves.
 * options: the ids of the choices, in the order they are drawn.
 * mode: 'choose' (pick one option) or 'ready' (every seated player ticks; see setPage).
 * captain: a player index who leads from the start; otherwise the first seated stepper. The captain a
 * host names goes through hostCaptain.
 * setup: setupSeats of a game with a pad-setup.json, indexed by player; the hint bar's pictures
 * then show each seat as that file lays it out.
 */
export function createMenu({ seats, groups = [], options = [], mode = 'choose', captain = null, roles = {}, timings = {}, lang = 'en', setup = [] }) {
  const T = { ...TIMINGS, ...timings }
  const seated = () => seats.map((names, p) => (names && names.length ? p : -1)).filter((p) => p >= 0)
  let clock = 0
  let ids = [...options]
  let pageMode = mode
  let focusIndex = 0
  let who = captain !== null && seated().includes(captain) ? captain : null
  let plan = who === null ? null : resolveRoles(seats[who], roles)
  let host = null // the captain the host named
  let ignoreUntil = -1
  let changedUntil = -1
  let idleUntil = -1
  let lastCaptainStep = 0
  let pageStart = 0
  let half = null // { key, dir, at }: the first cell of a possible chord, its move not yet made
  let hold = null // { key, since, done }
  let ticked = []
  let done = false
  let language = lang

  // With one seated player there is nobody to compete with: that player leads without stepping.
  function adoptSoleSeat() {
    const s = seated()
    if (who === null && s.length === 1) assign(s[0])
  }

  function assign(p) {
    who = p
    plan = resolveRoles(seats[p], roles)
    half = null
    hold = null
    lastCaptainStep = clock
  }

  // What was under way ends with the page, and with a captain who no longer leads.
  function cancelPending() { half = null; hold = null; idleUntil = -1 }

  function lead(p) {
    if (p === null) { who = null; plan = null; changedUntil = -1; cancelPending(); return [] }
    if (!seated().includes(p) || p === who) return []
    const replaced = who !== null
    assign(p)
    if (replaced) {
      changedUntil = ignoreUntil = clock + T.changeIgnoreMs
      idleUntil = -1
    }
    return [{ type: 'captain', player: p, changed: replaced }]
  }

  function focusId() { return ids[focusIndex] }

  function move(dir) {
    if (ids.length < 2) return []
    focusIndex = (focusIndex + dir + ids.length) % ids.length
    return [{ type: 'move', dir, focus: focusId() }]
  }

  function captainDown(key) {
    const out = []
    lastCaptainStep = clock
    const role = Object.keys(plan.roles).find((r) => plan.roles[r] === key)
    // Two cells: a step waits one chord window before it moves, so a chord confirms the option
    // that was focused before the first foot landed.
    if (plan.scheme === 'pair' && plan.roles.prev !== undefined && plan.roles.next !== undefined && (role === 'prev' || role === 'next')) {
      if (half && half.key !== key && clock - half.at <= T.chordMs) {
        half = null
        return ids.length ? [{ type: 'confirm', id: focusId() }] : []
      }
      if (half) out.push(...move(half.dir))
      half = { key, dir: role === 'prev' ? -1 : 1, at: clock }
      return out
    }
    if (plan.leave === key) hold = { key, since: clock, done: false }
    if (role === 'prev') out.push(...move(-1))
    else if (role === 'next') out.push(...move(1))
    else if (role === 'confirm' && ids.length) out.push({ type: 'confirm', id: focusId() })
    else if (role === 'back' && plan.leave !== key) out.push({ type: 'back' })
    return out
  }

  function tickReady(p) {
    if (ticked.includes(p)) return []
    ticked.push(p)
    const out = [{ type: 'ready', player: p }]
    if (seated().every((s) => ticked.includes(s))) out.push(finishReady(false))
    return out
  }

  function finishReady(forced) {
    done = true
    return { type: 'allReady', players: [...ticked].sort((a, b) => a - b), forced }
  }

  const api = {
    /** A MotionPad `down` or `up` event (player, key). Returns what it caused. */
    feed(e) {
      const p = e.player
      if (p === null || p === undefined || !seats[p] || !seats[p].length) return []
      if (e.type === 'up') {
        if (hold && p === who && hold.key === e.key) {
          const wasTap = !hold.done && plan.roles.back === hold.key
          hold = null
          return wasTap ? [{ type: 'back' }] : []
        }
        return []
      }
      if (e.type !== 'down' || done || clock < ignoreUntil) return []
      const out = []
      if (who === null) {
        assign(p)
        out.push({ type: 'captain', player: p, changed: false })
        if (pageMode === 'ready') out.push(...tickReady(p))
        return out
      }
      if (p !== who) {
        if (clock - lastCaptainStep >= T.idleMs) idleUntil = clock + T.idleHintMs
        return pageMode === 'ready' ? tickReady(p) : [{ type: 'wave', player: p }]
      }
      if (pageMode === 'ready') {
        lastCaptainStep = clock
        if (!ticked.includes(p)) return tickReady(p)
        return clock - pageStart >= T.readyWaitMs ? [finishReady(true)] : []
      }
      return captainDown(e.key)
    },

    /** Elapsed milliseconds since the last tick: the game clock, which does not run while paused. */
    tick(dtMs) {
      clock += dtMs
      const out = []
      if (hold && !hold.done && clock - hold.since >= T.holdLeaveMs) {
        hold.done = true
        out.push({ type: 'leave' })
      }
      if (half && clock - half.at > T.chordMs) {
        out.push(...move(half.dir))
        half = null
      }
      return out
    },

    /** A touch or click on an option, from anyone: select it and confirm it. */
    pointer(id) {
      if (pageMode === 'ready') return done ? [] : [finishReady(true)]
      const i = ids.indexOf(id)
      if (i < 0) return []
      focusIndex = i
      lastCaptainStep = clock
      half = null
      return [{ type: 'confirm', id }]
    },

    /** Select an option without confirming it (a touch that only highlights). */
    focusOn(id) {
      const i = ids.indexOf(id)
      if (i >= 0) focusIndex = i
    },

    /**
     * A hand in the game picked a captain (a touch on a seat badge). A change announces itself and
     * ignores steps for a moment. It does nothing while the host names one: that captain is changed
     * in the host, or the two would disagree.
     */
    setCaptain(p) { return host === null ? lead(p) : [] },

    /**
     * The host named a captain (a player index), or nobody (null): then the first to step leads. It
     * holds at once, on any page, in play and in a pause.
     */
    hostCaptain(p) {
      const named = seated().includes(p) ? p : null
      if (named === host) return []
      host = named
      return lead(named)
    },

    /** Start another page (title, results, an all-ready page). The captain stays; steps count again after pageIgnoreMs, a touch at once. */
    setPage({ options: next = ids, mode: nextMode = pageMode, focus = 0 } = {}) {
      ids = [...next]
      pageMode = nextMode
      focusIndex = Math.min(Math.max(focus, 0), Math.max(ids.length - 1, 0))
      ticked = []
      done = false
      pageStart = clock
      lastCaptainStep = clock
      ignoreUntil = clock + T.pageIgnoreMs
      cancelPending()
    },

    setLang(next) { language = next },

    get captain() { return who },
    get focus() { return focusId() ?? null },
    get focusIndex() { return focusIndex },
    get options() { return [...ids] },
    get mode() { return pageMode },
    get scheme() { return plan ? plan.scheme : null },
    get roles() { return plan ? { ...plan.roles, leave: plan.leave } : null },
    get holdProgress() { return hold === null ? 0 : hold.done ? 1 : Math.min(1, (clock - hold.since) / T.holdLeaveMs) },
    get showMarker() { return who !== null && seated().length >= 2 },
    get changed() { return clock < changedUntil },
    get idleHint() { return clock < idleUntil },
    get ticks() { return [...ticked].sort((a, b) => a - b) },
    get seated() { return seated() },
    /** The mat group a player stands on, which decides their number, colour and shape. */
    group(p) { return groups[p] ?? p },
    marker(p) { return seatMarker(groups[p] ?? p) },
    /** What the idle hint says: a captain the host named is changed in the host, which has the game paused then. */
    get idleText() { return WORDS[language][host === null ? 'idle' : 'idleHost'] },
    /**
     * The fixed hint bar as entries, written from the captain's own input scheme. Each entry is
     * { key, glyph, word, text }: `key` is the position name to step (null for plain text),
     * `glyph` is tileGlyph of the captain's seat for that key (with its `setup`), `word` follows the glyph, and
     * `text` says the same in words alone, for screen readers and for a bar drawn as text.
     */
    get hintItems() {
      const W = WORDS[language] ?? WORDS.en
      const plain = (text) => [{ key: null, glyph: null, word: text, text }]
      if (who === null) return plain(W.noCaptain)
      if (pageMode === 'ready') {
        const waited = clock - pageStart >= T.readyWaitMs
        return plain(waited && ticked.includes(who) && ticked.length < seated().length ? W.forceStart : W.ready)
      }
      const label = (n) => W.names[n] ?? W.cells[n] ?? n
      const item = (key, word, text) => ({ key, glyph: tileGlyph(seats[who], key, setup[who] ?? null), word, text })
      if (plan.scheme === 'tap') {
        const own = plan.roles.confirm
        return own === undefined ? plain(W.tap) : [...plain(W.tap), item(own, W.confirm, W.eq(W.yours, W.confirm))]
      }
      const part = (role) => (plan.roles[role] !== undefined ? item(plan.roles[role], W[role], W.eq(label(plan.roles[role]), W[role])) : null)
      const items = [part('prev'), part('next')]
      if (plan.scheme === 'pair' && plan.roles.confirm === undefined && plan.roles.prev !== undefined && plan.roles.next !== undefined) {
        items.push(item([plan.roles.prev, plan.roles.next], W.confirm, W.eq(W.both, W.confirm)))
      } else items.push(part('confirm'))
      const back = part('back')
      const leaveText = W.leave(seconds(T.holdLeaveMs))
      if (back && plan.leave === plan.roles.back) items.push({ ...back, word: `${back.word} (${leaveText})`, text: `${back.text} (${leaveText})` })
      else {
        if (back) items.push(back)
        if (plan.leave) items.push(item(plan.leave, leaveText, `${label(plan.leave)}: ${leaveText}`))
      }
      return items.filter(Boolean)
    },
    /** The hint bar as one line of words. */
    get hint() { return api.hintItems.map((i) => i.text).join(' · ') },
  }
  adoptSoleSeat()
  return api
}
