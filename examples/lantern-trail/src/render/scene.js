// Draws the world, the characters, the HUD and the overlays from the rules' state.
import { GROUND_Y, H, PLAYER, STAGE, W } from '../core/params.js'
import { stageDef } from '../core/levels.js'
import { mulberry32 } from '../core/rng.js'
import { KEY_ACTIONS, SEAT_KEYS } from '../core/game.js'

const THEME = ['wood', 'cave', 'ridge']
const DECO = {
  wood: ['deco_wood_tree_a', 'deco_wood_tree_b', 'deco_wood_bush', 'deco_wood_mush', 'deco_wood_bush'],
  cave: ['deco_cave_crystal_a', 'deco_cave_crystal_b', 'deco_cave_stalag', 'deco_cave_lamp', 'deco_cave_crystal_b'],
  ridge: ['deco_ridge_pine', 'deco_ridge_rock', 'deco_ridge_banner', 'deco_ridge_post', 'deco_ridge_pine'],
}
const SEAT_RGB = [[1, 0.42, 0.38], [1, 0.84, 0.3]]
const markOf = (look) => (look === 0 ? 'ui_circle' : 'ui_square')
const CELL_ICON = { left: 'ui_left', right: 'ui_right', jump: 'ui_jump', attack: 'ui_attack' }

// The group as the player lays it out: a plus with the front tile on top, the back tile below,
// left and right beside; the middle is where the feet rest and has no sensor.
const PLUS_SPOT = { front: [0, -1], left: [-1, 0], right: [1, 0], back: [0, 1] }
const plusBox = (tile) => 3 * tile + 12

/** The tiles of a plus picture whose box starts at (x, y), as [key, left, top], each `tile` wide. */
export function plusTiles(x, y, tile) {
  const c = plusBox(tile) / 2
  return SEAT_KEYS.map((key) => [key, x + c + PLUS_SPOT[key][0] * (tile + 6) - tile / 2, y + c + PLUS_SPOT[key][1] * (tile + 6) - tile / 2])
}

/** The results screen: a column per stage of the run, its name above its stars and time, and each
 * player's plus picture on the side of their hero (pad.x by look). */
export const RESULTS = { x: [W / 2 - 560, W / 2, W / 2 + 560], nameY: 640, lineY: 690, size: 36, pad: { x: [30, W - 30 - plusBox(44)], y: 560, tile: 44 } }

export function createScene({ gl, vis, fx, S: strings, game }) {
  const { sprite, text, measure } = vis
  let S = strings
  let decoFor = -1
  let deco = []

  function buildDeco(index) {
    const def = stageDef(index)
    const r = mulberry32(900 + index)
    const kinds = DECO[THEME[index]]
    deco = []
    for (let x = 160; x < def.length + 600; x += 240 + r() * 360) {
      deco.push({ x, name: kinds[Math.floor(r() * kinds.length)], s: 0.9 + r() * 0.35, back: r() < 0.4 })
    }
    decoFor = index
  }

  // ------------------------------------------------------------ world

  function parallax(layer, id, cam, factor, y, h) {
    const tex = vis.bg(id, layer)
    const off = -((cam * factor) % W + W) % W
    for (const x of [off - 1, off + W - 1]) gl.draw(tex, 0, 0, W, h, x, y, W + 2, h)
  }

  function ground(s, cam) {
    const def = s.def
    const theme = THEME[s.stageIndex]
    const f = vis.atlas.frames[`ground_${theme}`]
    const page = vis.tex['assets/atlas' + f[0] + '.png']
    const segs = []
    let a = -400
    for (const g of def.gaps) { segs.push([a, g.x0]); a = g.x1 }
    segs.push([a, def.length + 800])
    for (const [x0, x1] of segs) {
      if (x1 < cam - 40 || x0 > cam + W + 40) continue
      const from = Math.max(x0, cam - 300)
      for (let x = x0 + Math.floor((from - x0) / 256) * 256; x < Math.min(x1, cam + W + 256); x += 256) {
        const w = Math.min(256, x1 - x)
        if (w <= 0) continue
        gl.draw(page, f[1], f[2], w, 260, x - cam, GROUND_Y - 6, w, 260)
      }
      gl.rect(x1 - cam - 3, GROUND_Y - 6, 3, 260, 0.16, 0.1, 0.19)
      gl.rect(x0 - cam, GROUND_Y - 6, 3, 260, 0.16, 0.1, 0.19)
    }
    for (const g of def.gaps) {
      const x = g.x0 - cam
      if (x > W || g.x1 - cam < 0) continue
      const wob = Math.sin(s.tick * 0.08 + g.x0) * 6
      gl.rect(x, GROUND_Y + 40, g.x1 - g.x0, 300, 0.1, 0.14, 0.3)
      gl.rect(x, GROUND_Y + 40 + wob, g.x1 - g.x0, 8, 0.45, 0.7, 0.95, 0.8)
    }
    for (const pl of def.platforms) {
      const pf = vis.atlas.frames[`plat_${theme}`]
      if (pl.x1 - cam < -50 || pl.x0 - cam > W + 50) continue
      gl.draw(page, pf[1], pf[2], pf[3], pf[4], pl.x0 - cam, pl.y - 6, pl.x1 - pl.x0, 70)
    }
  }

  function shadow(x, y, w) { sprite('glow', x, y - 2, { sx: w / 200, sy: 0.12, r: 0, g: 0, b: 0, a: 0.4 }) }

  function drawPlayer(s, p, alpha, cam) {
    const x = p.px + (p.x - p.px) * alpha - cam
    const y = p.py + (p.y - p.py) * alpha
    const id = game.look(p.id)
    if (p.hp <= 0 && !p.down && p.id >= (game.nPlayers) && !p.helper) return
    const rgb = SEAT_RGB[id]
    if (p.down) {
      const bob = Math.sin(s.tick * 0.07 + id) * 8
      sprite(`p${id}_hurt`, x, y - 70 + bob, { sx: 0.5, sy: 0.5 })
      sprite('bubble', x, y - 90 + bob, { a: 0.9 })
      const lit = Math.round((p.revive / 75) * 16)
      for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283 - 1.57; sprite('dot', x + Math.cos(a) * 118, y - 90 + bob + Math.sin(a) * 118, { sx: i < lit ? 1.6 : 0.8, sy: i < lit ? 1.6 : 0.8, a: i < lit ? 1 : 0.5, r: rgb[0], g: rgb[1], b: rgb[2] }) }
      sprite(markOf(id), x, y - 230 + bob, { sx: 0.8, sy: 0.8 })
      return
    }
    shadow(x, GROUND_Y + 2, 110)
    let frame
    if (p.cheer && p.anim === 'jump') frame = 'cheer'
    else if (p.cheer) frame = 'idle_' + (Math.floor(p.animT / 20) % 2)
    else if (p.anim === 'walk') frame = 'walk_' + (Math.floor(p.animT / 6) % 4)
    else if (p.anim === 'idle') frame = 'idle_' + (Math.floor(p.animT / 30) % 2)
    else if (p.anim === 'attack') frame = 'attack_' + (p.atk ? (p.atk.t < 5 ? 0 : p.atk.t < 14 ? 1 : 2) : 2)
    else frame = p.anim
    const stretch = p.landed > 0 ? p.landed / 8 : 0
    const blink = p.inv > 0 && Math.floor(p.inv / 4) % 2 === 0 && !p.cheer
    const face = p.atk ? p.atk.face : p.face
    sprite(`p${id}_${frame}`, x, y, { flip: face < 0, sx: 1 + 0.16 * stretch, sy: 1 - 0.12 * stretch, a: blink ? 0.45 : 1 })
    if (p.anim === 'attack' && p.atk && p.atk.t >= 4 && p.atk.t <= 16) {
      const u = (p.atk.t - 4) / 12
      const big = p.power > 0 ? 1.55 : 1
      sprite('slash', x + p.atk.face * 14, y - 118, { flip: p.atk.face < 0, sx: 0.8 * big, sy: 0.7 * big, a: 1 - u, r: p.power > 0 ? 1 : 1, g: p.power > 0 ? 0.7 : 1, b: p.power > 0 ? 0.3 : 1, rot: p.atk.face * (-0.5 + u * 1.2) })
    }
    if (p.power > 0) sprite('glow', x, y - 80, { sx: 1.2 + Math.sin(s.tick * 0.2) * 0.1, sy: 1.2, r: 1, g: 0.6, b: 0.2, a: 0.35 })
    // the circle / square mark above the head keeps the players apart without colour
    sprite(markOf(id), x, y - 232, { sx: 0.75, sy: 0.75 })
    if (game.nPlayers === 1 && p.helper) text(S.helper, x, y - 270, 30, { align: 'c', a: 0.9 })
  }

  function warnMark(x, y, s, big = 1) {
    sprite('warn', x, y, { sx: big * (1 + Math.sin(s.tick * 0.5) * 0.08), sy: big * (1 + Math.sin(s.tick * 0.5) * 0.08) })
  }

  function drawEnemy(s, e, alpha, cam) {
    const x = e.px + (e.x - e.px) * alpha - cam
    const y = e.py + (e.y - e.py) * alpha
    if (x < -400 || x > W + 400) return
    const flip = e.face < 0
    const fade = e.dead ? Math.max(0, 1 - e.deadT / 40) : 1
    const o = { flip: e.type === 'mossling' ? false : flip, a: fade }
    switch (e.type) {
      case 'mossling': {
        shadow(x, GROUND_Y + 2, 100)
        let n = 'mossling_walk_' + (Math.floor(e.age / 14) % 2)
        if (e.state === 'crouch') { n = 'mossling_crouch'; warnMark(x, y - 100, s) }
        else if (e.state === 'hop') n = 'mossling_hop'
        else if (e.state === 'stun' || e.dead) n = 'mossling_dead'
        if (e.state === 'spawn') { o.sy = 1 - e.st / 60; o.sx = 1 }
        sprite(n, x + (e.state === 'crouch' ? Math.sin(s.tick * 1.2) * 2 : 0), y, o)
        break
      }
      case 'bat': {
        let n = 'bat_fly_' + (Math.floor(e.age / 6) % 2)
        let rot = 0
        if (e.state === 'warn') { n = 'bat_warn'; warnMark(x, y - 100, s) }
        else if (e.state === 'dive') { n = 'bat_dive'; rot = Math.atan2(e.vy, e.vx) - Math.PI / 2 }
        if (e.state === 'stun' || e.dead) rot = e.deadT * 0.3 + e.age * 0.2
        sprite(n, x, y, { ...o, rot })
        if (!e.dead) shadow(x, GROUND_Y + 2, 70 - Math.max(0, (GROUND_Y - y) * 0.05))
        break
      }
      case 'roller': {
        shadow(x, GROUND_Y + 2, 150)
        if (e.state === 'roll') sprite('roller_ball', x, y - 56, { ...o, rot: e.travel / 60 * (e.face) })
        else if (e.state === 'warn') { warnMark(x, y - 140, s, 1.2); sprite('roller_warn', x + Math.sin(s.tick * 1.4) * 4, y, o) }
        else if (e.state === 'dizzy') sprite('roller_dizzy', x, y, o)
        else sprite('roller_walk_' + (Math.floor(e.age / 16) % 2), x, y, o)
        break
      }
      case 'spitter': {
        shadow(x, GROUND_Y + 2, 110)
        if (e.state === 'charge') { warnMark(x, y - 290, s, 1.2); sprite('spitter_charge', x, y, o) }
        else sprite('spitter_idle_' + (Math.floor(e.age / 24) % 2), x, y, o)
        break
      }
      case 'boss': drawBoss(s, e, x, y); break
    }
    if (e.flash > 0 && e.type !== 'boss') sprite('glow', x, y - e.h / 2, { sx: 1, sy: 1, a: e.flash / 10 })
  }

  function drawBoss(s, e, x, y) {
    // A defeated boss stays in the list, faded out, until the stage ends: no bar for it.
    if (s.mode === 'results' || e.dead) return
    let n = 'boss_hover_' + (Math.floor(e.age / 9) % 2)
    const st = e.state
    if (st === 'swoop') n = 'boss_swoop'
    else if (st === 'dizzy' || st === 'stagger') n = 'boss_dizzy'
    else if (st === 'slam' || st === 'slamWarn') n = 'boss_slam'
    else if (st === 'roar' || st === 'summon') n = 'boss_roar'
    if (st === 'slamWarn' || st === 'slam') {
      const sx = e.slamX - s.cam.x
      sprite('ring', sx, GROUND_Y - 6, { sx: 1.7, sy: 0.28, a: st === 'slamWarn' ? 0.5 + Math.sin(s.tick * 0.5) * 0.3 : 0.2, r: 1, g: 0.3, b: 0.3 })
    }
    const flipFace = (st === 'swoop' || st === 'swoopWarn') ? e.side < 0 : false
    const blink = st === 'dying' && Math.floor(s.tick / 3) % 2 === 0
    sprite(n, x, y, { flip: flipFace, a: blink ? 0.5 : 1, sx: 1, sy: 1 })
    if (st === 'swoopWarn' || st === 'slamWarn') warnMark(x, y - 330, s, 1.6)
    if (e.shield > 0) {
      sprite('glow', x, y - 120, { sx: 2.4, sy: 1.9, r: 0.5, g: 0.85, b: 1, a: 0.35 })
      sprite('ring', x, y - 120, { sx: 1.55, sy: 1.25, r: 0.6, g: 0.9, b: 1, a: 0.9 })
      for (let i = 0; i < e.shield; i++) sprite('ui_square', x - 30 + i * 60, y - 360, { sx: 0.6, sy: 0.6 })
    }
    if (e.flash > 0) sprite('glow', x, y - 120, { sx: 2, sy: 1.6, a: e.flash / 10 })
    // health bar
    const bw = 520
    const bx = (W - bw) / 2
    gl.rect(bx - 6, 224, bw + 12, 34, 0.16, 0.1, 0.19, 0.9)
    gl.rect(bx, 230, bw * Math.max(0, e.hp) / e.maxHp, 22, 0.95, 0.35, 0.4)
    text(S.boss, bx + bw + 24, 242, 34, { align: 'l' })
  }

  function drawItems(s, cam, alpha) {
    for (const it of s.items) {
      const x = it.x - cam
      if (x < -80 || x > W + 80) continue
      const bob = it.still || !it.falls ? Math.sin(s.tick * 0.07 + it.id) * 6 : 0
      const y = it.y + bob
      if (it.k === 'star' || it.k === 'bigstar') {
        const k = 0.35 + Math.abs(Math.cos(s.tick * 0.06 + it.id * 0.7)) * 0.65
        sprite(it.k, x, y, { sx: k, sy: 1 })
      } else if (it.k === 'heart') sprite('heart', x, y, { sx: 1.1 + Math.sin(s.tick * 0.14) * 0.1, sy: 1.1 + Math.sin(s.tick * 0.14) * 0.1 })
      else if (it.k === 'flame') { sprite('glow', x, y, { sx: 0.8, sy: 0.8, r: 1, g: 0.6, b: 0.2, a: 0.5 }); sprite('flame', x, y + Math.sin(s.tick * 0.3) * 3) }
      if (it.life < 150 && it.life !== Infinity && Math.floor(it.life / 6) % 2) continue
    }
  }

  function world(s, alpha, now) {
    const idx = s.stageIndex
    if (decoFor !== idx) buildDeco(idx)
    const cam = s.cam.px + (s.cam.x - s.cam.px) * alpha
    const sh = fx.shake(now)
    const camS = cam
    gl.setOffset(sh.x, sh.y)
    const theme = THEME[idx]
    parallax('far', theme, camS, 0.06, 0, H)
    parallax('mid', theme, camS, 0.3, H - 640 - 60, 640)
    // behind-layer decorations drift slower
    for (const d of deco) {
      const f = d.back ? 0.6 : 1
      const x = d.x - camS * f
      if (x < -300 || x > W + 300) continue
      sprite(d.name, x, GROUND_Y + 8 - (d.back ? 30 : 0), { sx: d.s * (d.back ? 0.78 : 1), sy: d.s * (d.back ? 0.78 : 1), a: d.back ? 0.7 : 1, r: d.back ? 0.75 : 1, g: d.back ? 0.78 : 1, b: d.back ? 0.9 : 1 })
    }
    ground(s, camS)
    // plate, gate, shrine
    if (s.plate) {
      sprite(s.plate.pressed ? 'plate_down' : 'plate_up', s.plate.x - camS, GROUND_Y + 8)
      if (s.plate.open) sprite('gate_open', s.plate.gateX - camS, GROUND_Y + 6, { a: 1 })
      else sprite('gate', s.plate.gateX - camS, GROUND_Y + 6)
    }
    if (s.def.goalX && idx < 2) sprite(s.phase === 'clear' ? 'shrine_on' : 'shrine_off', s.def.goalX - camS, GROUND_Y + 8)
    for (const b of s.pots) if (b.hp > 0) { shadow(b.x - camS, GROUND_Y + 2, 80); sprite('pot_0', b.x - camS, GROUND_Y + 2) }
    drawItems(s, camS, alpha)
    for (const e of s.enemies) drawEnemy(s, e, alpha, camS)
    for (const o of s.orbs) sprite('orb', o.x - camS, o.y, { sx: 1 + Math.sin(s.tick * 0.3) * 0.1, sy: 1 + Math.sin(s.tick * 0.3) * 0.1 })
    for (const k of s.shocks) { sprite('glow', k.x - camS, GROUND_Y - 36, { sx: 0.7, sy: 0.9, r: 0.9, g: 0.4, b: 1, a: 0.8 }); sprite('spark4', k.x - camS, GROUND_Y - 40, { sx: 1.1, sy: 1.5, r: 1, g: 0.8, b: 1 }) }
    const order = [...s.players].filter((p) => p.id < game.nPlayers || p.helper).sort((a, b) => a.y - b.y)
    for (const p of order) drawPlayer(s, p, alpha, camS)
    fx.draw((n, x, y, o) => sprite(n, x - camS, y, o), (t, x, y, sz, o) => text(t, x - camS, y, sz, o))
    gl.setOffset(0, 0)
    return camS
  }

  // ------------------------------------------------------------ HUD

  function plusPad(x, y, tile, seat, held, alpha = 1) {
    const rgb = SEAT_RGB[game.look(seat)]
    const c = plusBox(tile) / 2
    gl.rect(x + c - tile * 0.2, y + c - tile * 0.2, tile * 0.4, tile * 0.4, 0.12, 0.1, 0.2, 0.55 * alpha)
    for (const [key, tx, ty] of plusTiles(x, y, tile)) {
      const on = !!held[seat]?.[key]
      gl.rect(tx, ty, tile, tile, on ? 1 : rgb[0] * 0.55, on ? 1 : rgb[1] * 0.55, on ? 1 : rgb[2] * 0.55, 0.95 * alpha)
      sprite(CELL_ICON[KEY_ACTIONS[key]], tx + tile / 2, ty + tile / 2, { sx: tile / 120, sy: tile / 120, a: alpha, r: on ? 0.2 : 1, g: on ? 0.1 : 1, b: on ? 0.3 : 1 })
    }
  }

  function hud(s, held) {
    const names = [S.p0, S.p1]
    for (let i = 0; i < 2; i++) {
      const p = s.players[i]
      const solo = game.nPlayers === 1 && i === 1
      const look = game.look(i)
      const left = look === 0
      const px = left ? 24 : W - 24 - 610
      gl.rect(px, 18, 610, 176, 0.12, 0.08, 0.2, 0.72)
      const rgb = SEAT_RGB[look]
      gl.rect(px, 18, 8, 176, rgb[0], rgb[1], rgb[2], 1)
      sprite(markOf(look), px + 50, 62, { sx: 0.9, sy: 0.9 })
      text(solo ? S.helper : names[look], px + 88, 62, 42, { r: rgb[0], g: rgb[1], b: rgb[2] })
      for (let h = 0; h < PLAYER.maxHp; h++) sprite(h < p.hp ? 'ui_heart' : 'ui_heart_empty', px + 50 + h * 56, 132, { sx: 0.85, sy: 0.85 })
      if (!solo) plusPad(px + 610 - 176, 30, 50, i, held)
      
      if (p.power > 0) sprite('flame', px + 400, 62, { sx: 0.55, sy: 0.55 })
    }
    text(`${S.score} ${Math.round(s.score)}`, W / 2, 62, 58, { align: 'c' })
    text(S.stages[s.stageIndex], W / 2, 112, 30, { align: 'c', a: 0.9 })
    if (s.combo.n > 0) text(`${S.combo} x${s.combo.n}`, W / 2, 160, 38, { align: 'c', r: 1, g: 0.85, b: 0.3 })
  }

  // A prompt box at least `w` wide, wider when the text needs it, kept clear of the screen's outer band.
  function bubble(cx, y, minW, lines, icons, rgb) {
    const w = Math.max(minW, 40 + icons.length * 62 + measure(lines, 34) + 40)
    const x = Math.max(70 + w / 2, Math.min(W - 70 - w / 2, cx))
    gl.rect(x - w / 2, y - 48, w, 96, 0.12, 0.08, 0.2, 0.85)
    gl.rect(x - w / 2, y - 48, w, 6, rgb[0], rgb[1], rgb[2], 1)
    let ix = x - w / 2 + 40
    for (const ic of icons) { sprite(ic, ix, y + 4, { sx: 0.7, sy: 0.7 }); ix += 62 }
    text(lines, x - w / 2 + 40 + icons.length * 62, y + 2, 34, {})
  }

  function prompts(s, cam) {
    // The boxes for the team strike, a fallen partner, the plate and the shield share one place in
    // the middle: lifting a fallen partner comes first, and the others wait while it shows.
    const down = s.players.some((p, i) => p.down && (i < game.nPlayers || p.helper) && p.downT < 420)
    if (s.stageIndex === 0 && s.phase !== 'clear') {
      for (let i = 0; i < game.nPlayers; i++) {
        const p = s.players[i]
        if (p.down) continue
        const x = Math.max(300, Math.min(W - 300, p.x - cam))
        const y = 330 + i * 110
        if (!s.tut.walk[i]) bubble(x, y, 560, S.walk, ['ui_left', 'ui_right'], SEAT_RGB[game.look(i)])
        else if (!s.tut.jump[i] && s.def.gaps.some((g) => g.x0 - p.x < 900 && g.x0 - p.x > -100)) bubble(x, y, 520, S.jump, ['ui_jump'], SEAT_RGB[game.look(i)])
        else if (!s.tut.attack[i] && s.enemies.some((e) => !e.dead && Math.abs(e.x - p.x) < 1000)) bubble(x, y, 520, S.attack, ['ui_attack'], SEAT_RGB[game.look(i)])
      }
      if (!down && game.nPlayers === 2 && !s.tut.team && s.tut.attack[0] && s.tut.attack[1] && s.enemies.filter((e) => !e.dead).length >= 2) bubble(W / 2, 400, 860, S.team, ['ui_attack'], [1, 0.9, 0.5])
    }
    if (down) bubble(W / 2, 400, 760, S.revive, ['ui_heart'], [1, 0.5, 0.6])
    else if (s.plate && !s.plate.latched && !s.plate.pressed && Math.abs(s.players[0].x - s.plate.x) < 900 && s.players[0].x < s.plate.gateX) bubble(Math.max(400, Math.min(W - 400, s.plate.x - cam)), 400, 760, S.plate, [], [0.6, 0.9, 1])
    else if (s.boss && s.boss.shield > 0) bubble(W / 2, 400, 800, S.shield, ['ui_attack'], [0.6, 0.9, 1])
    if (s.guided && s.phase === 'clear') text(S.guided, W / 2, 330, 48, { align: 'c' })
  }

  // ------------------------------------------------------------ overlays

  function banner(s) {
    if (s.phase !== 'intro') return
    const u = s.phaseT / STAGE.introTicks
    const a = Math.min(1, u * 6, (1 - u) * 5)
    const slide = (1 - Math.min(1, u * 5)) * 200
    gl.rect(0, 420, W, 150, 0.1, 0.06, 0.18, 0.7 * a)
    text(S.stages[s.stageIndex], W / 2 + slide, 495, 84, { align: 'c', a })
  }

  function clearScreen(s) {
    if (s.phase !== 'clear' || !s.clearLines) return
    const u = Math.min(1, s.phaseT / 20)
    gl.rect(W / 2 - 520, 250, 1040, 560, 0.1, 0.06, 0.18, 0.86 * u)
    text(S.clear, W / 2, 330, 96, { align: 'c', a: u })
    s.clearLines.forEach((l, i) => {
      if (s.phaseT < 40 + i * 28) return
      const y = 450 + i * 70
      text(S.lines[l.k], W / 2 - 400, y, 46, { a: l.v ? 1 : 0.4 })
      text(`+${l.v}`, W / 2 + 400, y, 46, { align: 'r', r: 1, g: 0.85, b: 0.3, a: l.v ? 1 : 0.4 })
    })
    const r = s.stageResults[s.stageResults.length - 1]
    text(`${S.stars} ${r.stars}    ${r.seconds}${S.seconds}`, W / 2, 750, 40, { align: 'c', a: 0.9 })
  }

  function matDiagram(cx, cy, cell, seat, held, label) {
    const w = 3 * cell + 12
    const rgb = SEAT_RGB[game.look(seat)]
    plusPad(cx - w / 2, cy, cell, seat, held)
    sprite(markOf(game.look(seat)), cx - w / 2 + 16, cy - 40, { sx: 0.8, sy: 0.8 })
    text(label, cx - w / 2 + 50, cy - 40, 40, { r: rgb[0], g: rgb[1], b: rgb[2] })
  }

  // The menu's button and hint bar cover the bottom of the title picture, a quarter of it on a
  // phone held sideways, so the heroes stand this much higher than the ground of play and the
  // deep soil colour fills in below the ground strip.
  const TITLE_LIFT = 64
  function title(s, now, held) {
    const t = now / 1000
    const cam = t * 120
    parallax('far', 'wood', cam, 0.06, 0, H)
    gl.rect(0, GROUND_Y + 254 - TITLE_LIFT, W, H, 0.247, 0.165, 0.133)
    gl.setOffset(0, -TITLE_LIFT)
    parallax('mid', 'wood', cam, 0.3, H - 700, 640)
    const fake = { def: stageDef(0), tick: s.tick, stageIndex: 0 }
    ground(fake, cam)
    for (let i = 0; i < 2; i++) {
      const frame = `p${i}_idle_${Math.floor(t * 2 + i) % 2}`
      const hop = s.wave[i] > 0 ? Math.abs(Math.sin((1 - s.wave[i] / 24) * Math.PI)) * 90 : 0
      shadow(i ? 1200 : 720, GROUND_Y + 2, 120 - hop * 0.4)
      sprite(frame, i ? 1200 : 720, GROUND_Y - hop, { flip: i === 1, sx: 1.4, sy: 1.4 })
    }
    sprite('shrine_on', W / 2, GROUND_Y + 8, { sx: 0.9, sy: 0.9 })
    gl.setOffset(0, 0)
    text(S.title, W / 2, 200, 190, { align: 'c' })
    text(S.subtitle, W / 2, 330, 52, { align: 'c', a: 0.95 })
    // High enough that the seat badges at the left edge of a small phone leave the bottom tile alone.
    for (let i = 0; i < game.nPlayers; i++) {
      const look = game.look(i)
      matDiagram(look === 0 ? 300 : W - 300, 470, 76, i, held, look === 0 ? S.p0 : S.p1)
    }
  }

  function results(s, held) {
    const u = Math.min(1, s.phaseT / 30)
    gl.rect(0, 0, W, H, 0.06, 0.04, 0.14, 0.82 * u)
    text(S.resultsTitle, W / 2, 130, 110, { align: 'c', a: u })
    const lit = s.rank
    for (let i = 0; i < 4; i++) sprite(i < lit && s.phaseT > 40 + i * 18 ? 'ui_lantern_on' : 'ui_lantern_off', W / 2 - 270 + i * 180, 300, { sx: 1.9, sy: 1.9 })
    if (s.phaseT > 40 + lit * 18) text(S.ranks[Math.max(0, lit - 1)], W / 2, 430, 84, { align: 'c', r: 1, g: 0.86, b: 0.4 })
    text(`${S.total} ${Math.round(s.score)}`, W / 2, 530, 84, { align: 'c' })
    s.stageResults.forEach((r, i) => {
      text(S.stageNames[r.stage], RESULTS.x[i], RESULTS.nameY, RESULTS.size, { align: 'l', a: 0.9 })
      text(`${S.stars} ${r.stars}   ${r.seconds}${S.seconds}`, RESULTS.x[i], RESULTS.lineY, RESULTS.size, { align: 'l', a: 0.8 })
    })
    for (let i = 0; i < game.nPlayers; i++) plusPad(RESULTS.pad.x[game.look(i)], RESULTS.pad.y, RESULTS.pad.tile, i, held)
  }

  function draw(s, alpha, now, held) {
    gl.clear(0.05, 0.04, 0.1)
    if (s.mode === 'title') { title(s, now, held); gl.flush(); return }
    const cam = world(s, alpha, now)
    hud(s, held)
    prompts(s, cam)
    banner(s)
    if (s.mode !== 'results') clearScreen(s)
    if (s.mode === 'results') results(s, held)
    gl.flush()
  }

  return { draw, setStrings(next) { S = next } }
}
