// Presentation-only effects: a fixed pool of particles and text pop-ups, and the trauma-based
// camera shake. None of this feeds back into the rules, so it may use Math.random.
const MAX = 360

export function createFx() {
  const ps = Array.from({ length: MAX }, () => ({ on: false, k: '', x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0, max: 1, sz: 1, rot: 0, spin: 0, r: 1, gr: 1, b: 1, text: '' }))
  let cursor = 0
  let trauma = 0
  const rnd = (a, b) => a + Math.random() * (b - a)

  function emit(k, x, y, o = {}) {
    const p = ps[cursor]
    cursor = (cursor + 1) % MAX
    p.on = true; p.k = k; p.x = x; p.y = y
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.g = o.g ?? 0
    p.life = p.max = o.life ?? 30
    p.sz = o.sz ?? 1; p.rot = o.rot ?? 0; p.spin = o.spin ?? 0
    p.r = o.r ?? 1; p.gr = o.gr ?? 1; p.b = o.b ?? 1; p.text = o.text ?? ''
    return p
  }

  const burst = (k, x, y, n, speed, o = {}) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283
      const s = rnd(speed * 0.4, speed)
      emit(k, x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up ?? 0), g: o.g ?? 0, life: o.life ?? 26, sz: o.sz ?? 1, spin: rnd(-8, 8), r: o.r, gr: o.gr, b: o.b })
    }
  }

  function addTrauma(v, cap = 0.6) { trauma = Math.min(cap, trauma + v) }

  /** Turns the rules' events into particles, pop-ups and shake. */
  function onEvent(e, t, lang) {
    switch (e.type) {
      case 'jump': burst('puff', e.x, e.y - 6, 3, 120, { life: 22, sz: 0.5 }); break
      case 'land': burst('puff', e.x, e.y - 6, 4, 150, { life: 22, sz: 0.55 }); break
      case 'swing': break
      case 'hit': burst('spark', e.x, e.y, 7, 520, { life: 16, sz: 0.5, r: 1, gr: 0.9, b: 0.5 }); emit('flash', e.x, e.y, { life: 8, sz: 1.2 }); addTrauma(0.12); break
      case 'clink': burst('spark', e.x, e.y, 4, 380, { life: 12, sz: 0.4, r: 0.8, gr: 0.9, b: 1 }); break
      case 'kill': burst('puff', e.x, e.y, 6, 260, { life: 30, sz: 0.8 }); emit('text', e.x, e.y - 40, { vy: -90, life: 46, text: `+${e.value}`, sz: 0.9, gr: 0.9, b: 0.4 }); addTrauma(0.18); break
      case 'team': burst('star', e.x, e.y, 10, 520, { life: 34, sz: 0.7 }); emit('ring', e.x, e.y, { life: 22, sz: 0.4, vy: 0 }); emit('text', e.x, e.y - 90, { vy: -70, life: 70, text: `${t.combo} x${e.n}`, sz: 1.3, gr: 0.85, b: 0.3 }); addTrauma(0.25); break
      case 'hurt': burst('spark', e.x, e.y, 8, 420, { life: 20, sz: 0.5, r: 1, gr: 0.4, b: 0.4 }); addTrauma(0.3); break
      case 'down': burst('puff', e.x, e.y - 60, 8, 200, { life: 34, sz: 0.8 }); break
      case 'revive': burst('star', e.x, e.y - 60, 12, 460, { life: 36, sz: 0.7 }); emit('ring', e.x, e.y - 60, { life: 26, sz: 0.5 }); break
      case 'star': burst('spark', e.x, e.y, 4, 260, { life: 16, sz: 0.4, r: 1, gr: 0.9, b: 0.3 }); break
      case 'heart': burst('heart', e.x, e.y, 5, 200, { life: 40, sz: 0.5, up: 120 }); break
      case 'flame': burst('spark', e.x, e.y, 14, 520, { life: 30, sz: 0.6, r: 1, gr: 0.6, b: 0.2 }); break
      case 'potBreak': burst('shard', e.x, e.y, 9, 420, { life: 40, sz: 1, g: 1800 }); burst('puff', e.x, e.y, 3, 120, { life: 22, sz: 0.5 }); break
      case 'spawn': burst('puff', e.x, e.y + 30, 5, 180, { life: 28, sz: 0.7 }); break
      case 'vanish': burst('puff', e.x, e.y, 6, 200, { life: 30, sz: 0.8 }); break
      case 'thud': burst('puff', e.x, e.y - 8, 5, 200, { life: 24, sz: 0.7 }); addTrauma(0.1); break
      case 'slam': burst('puff', e.x, e.y - 8, 10, 380, { life: 30, sz: 1.1 }); emit('ring', e.x, e.y - 30, { life: 26, sz: 0.8 }); addTrauma(0.5, 0.7); break
      case 'orbPop': burst('spark', e.x, e.y, 6, 300, { life: 18, sz: 0.5, r: 1, gr: 0.5, b: 1 }); break
      case 'orbShot': burst('spark', e.x, e.y, 4, 200, { life: 14, sz: 0.4, r: 1, gr: 0.5, b: 1 }); break
      case 'bubblePop': burst('spark', e.x, e.y, 10, 340, { life: 24, sz: 0.5, r: 0.7, gr: 0.95, b: 1 }); emit('ring', e.x, e.y, { life: 20, sz: 0.5, r: 0.7, gr: 0.95, b: 1 }); break
      case 'gateOpen': case 'plateOn': burst('spark', e.x, 780, 8, 260, { life: 24, sz: 0.5, r: 0.6, gr: 0.95, b: 1 }); break
      case 'shieldBreak': burst('star', e.x, e.y, 12, 560, { life: 34, sz: 0.8, r: 0.6, gr: 0.9, b: 1 }); addTrauma(0.3); break
      case 'bossPhase': addTrauma(0.4, 0.7); break
      case 'bossBoom': burst('puff', e.x, e.y, 6, 300, { life: 30, sz: 1.2 }); burst('star', e.x, e.y, 5, 520, { life: 36, sz: 0.8 }); addTrauma(0.2, 0.7); break
      case 'bossDown': addTrauma(0.6, 0.75); break
      case 'stageClear': break
      default: break
    }
  }

  function update(dtTicks) {
    const d = dtTicks / 60
    trauma = Math.max(0, trauma - 1.3 * d)
    for (const p of ps) {
      if (!p.on) continue
      p.life -= dtTicks
      if (p.life <= 0) { p.on = false; continue }
      p.vy += p.g * d
      p.x += p.vx * d; p.y += p.vy * d
      p.vx *= 1 - Math.min(1, 2.2 * d)
      if (p.k !== 'shard') p.vy *= 1 - Math.min(1, 1.5 * d)
      p.rot += p.spin * d
    }
  }

  function draw(sprite, text) {
    for (const p of ps) {
      if (!p.on) continue
      const u = p.life / p.max
      const o = { a: Math.min(1, u * 2), r: p.r, g: p.gr, b: p.b, rot: p.rot }
      switch (p.k) {
        case 'puff': sprite('glow', p.x, p.y, { ...o, sx: p.sz * (1.4 - u * 0.5), sy: p.sz * (1.4 - u * 0.5), a: u * 0.55, r: 1, g: 1, b: 1 }); break
        case 'spark': sprite('spark4', p.x, p.y, { ...o, sx: p.sz * (0.6 + u), sy: p.sz * (0.6 + u) }); break
        case 'star': sprite('star', p.x, p.y, { ...o, sx: p.sz * u, sy: p.sz * u }); break
        case 'heart': sprite('heart', p.x, p.y, { ...o, sx: p.sz, sy: p.sz }); break
        case 'shard': sprite('shard', p.x, p.y, o); break
        case 'ring': sprite('ring', p.x, p.y, { ...o, sx: p.sz * (1.8 - u), sy: p.sz * (1.8 - u), a: u, rot: 0 }); break
        case 'flash': sprite('glow', p.x, p.y, { a: u, sx: p.sz * 1.4, sy: p.sz * 1.4 }); break
        case 'text': text(p.text, p.x, p.y, 54 * p.sz, { align: 'c', a: Math.min(1, u * 2.5), r: p.r, g: p.gr, b: p.b }); break
        default: break
      }
    }
  }

  /** Drops the text pop-ups: they hold words of the old language, which the new glyph page may lack. */
  function clearText() {
    for (const p of ps) if (p.k === 'text') p.on = false
  }

  function shake(nowMs) {
    const a = trauma * trauma * 22
    return { x: a * Math.sin(nowMs * 0.043), y: a * Math.sin(nowMs * 0.057 + 1.3) }
  }

  return { emit, onEvent, update, draw, shake, addTrauma, trauma: () => trauma, burst, clearText }
}
