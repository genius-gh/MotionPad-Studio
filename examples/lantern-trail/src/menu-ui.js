// The picture of a menu: option buttons, the captain's crown tag on the focused option, the seat
// badges, and a fixed hint bar at the bottom. It reads a menu from menu.js and writes nothing back
// except through the callbacks. Styles live in public/index.html (no inline styles at run time).
// The hint bar is the kit's (webgl-2d, Studio 0.2.0).

// Seat colours match the two heroes in the game and follow the mat group, never the arrival order;
// the number and shape are printed too, so colour alone never carries who is who.
const SEAT_COLOURS = ['#ff6b61', '#ffd64d']
const SHAPES = {
  circle: '<circle cx="12" cy="12" r="9"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
}
const shapeSvg = (shape) => `<svg class="shape" viewBox="0 0 24 24" aria-hidden="true">${SHAPES[shape]}</svg>`
const look = (menu, p) => {
  const { number, shape } = menu.marker(p)
  return { number, shape, colour: SEAT_COLOURS[number - 1] }
}
const CROWN = '<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L1 3 L7 8 L12 1 L17 8 L23 3 L22 14 Z"/></svg>'

const el = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

// One hint entry: the seat's own tiles with the one to step lit, then the action word. An entry
// with no tile, or a tile the glyph cannot place, is words only. A glyph from a pad-setup.json
// carries `turn`, the angle every tile of the seat is turned by.
function hintEntry({ key, glyph, word, text }) {
  if (key === null || !glyph) return `<span class="step">${escape(text)}</span>`
  const turned = (x, y) => (glyph.turn ? ` transform="rotate(${glyph.turn} ${x * 10 + 5} ${y * 10 + 5})"` : '')
  const tile = (x, y, cls) => `<rect class="${cls}" x="${x * 10 + 1}" y="${y * 10 + 1}" width="8" height="8" rx="1.6"${turned(x, y)}/>`
  const home = glyph.home ? tile(glyph.home[0], glyph.home[1], 'home') : ''
  const tiles = glyph.tiles.map((t) => tile(t.x, t.y, t.lit ? 'lit' : 'tile')).join('')
  return `<span class="step"><svg class="pad${glyph.rows === 1 ? ' row' : ''}" viewBox="0 0 ${glyph.cols * 10} ${glyph.rows * 10}" aria-hidden="true">${home}${tiles}</svg>${escape(word)}</span>`
}

// Rewriting identical markup every frame would restart the browser's work for nothing.
const setHtml = (node, html) => { if (node.dataset.html !== html) { node.dataset.html = html; node.innerHTML = html } }

/**
 * host: the #menu element. Callbacks: onPick(id) for a touch on an option, onCaptain(player) for
 * a touch on a seat badge (a hand may change the captain).
 */
export function createMenuView(host, { onPick = () => {}, onCaptain = () => {} } = {}) {
  const heading = el('h1')
  const sub = el('p', 'sub')
  const list = el('ul', 'options')
  const badges = el('div', 'seats')
  const banner = el('div', 'banner')
  const hint = el('div', 'hint')
  const holdBar = el('i')
  hint.append(el('span'), holdBar)
  // The options, the badges and the banner stand on the hint bar, however tall it is.
  const above = el('div', 'above')
  above.append(banner, badges, list)
  const dock = el('div', 'dock')
  dock.append(above, hint)
  host.append(heading, sub, dock)
  const buttons = new Map()
  let shownOptions = ''
  const waveUntil = new Map()

  function build(ids, labels) {
    list.replaceChildren()
    buttons.clear()
    for (const id of ids) {
      const button = el('li', 'option')
      button.append(el('b', 'tag'), el('span', 'label', labels[id] ?? id))
      button.addEventListener('pointerdown', (event) => { event.preventDefault(); onPick(id) })
      list.append(button)
      buttons.set(id, button)
    }
  }

  return {
    wave(player) { waveUntil.set(player, performance.now() + 600) },
    /**
     * page: { title, subtitle, labels, captainNow, show }; call it every frame, it only touches
     * what changed. Heading and subtitle may be empty when the canvas draws them; labels (option
     * id -> text) and captainNow(number) follow the language shown.
     */
    update(menu, page) {
      host.hidden = !page.show
      if (!page.show) return
      const key = menu.options.map((id) => `${id}=${page.labels[id] ?? id}`).join('|')
      if (key !== shownOptions) { shownOptions = key; build(menu.options, page.labels) }
      if (heading.textContent !== page.title) heading.textContent = page.title
      if (sub.textContent !== page.subtitle) sub.textContent = page.subtitle ?? ''
      const marker = menu.showMarker
      const captainLook = menu.captain === null ? null : look(menu, menu.captain)
      const colour = captainLook ? captainLook.colour : '#fff'
      for (const [id, button] of buttons) {
        const focused = id === menu.focus && menu.mode === 'choose'
        button.classList.toggle('focus', focused)
        button.style.setProperty('--seat', colour)
        // Every option keeps the tag's room, so the tag never covers a label and the options keep
        // their width as the focus moves.
        const tag = button.querySelector('.tag')
        tag.hidden = !(marker && captainLook)
        tag.classList.toggle('away', !focused)
        if (!tag.hidden) setHtml(tag, `${CROWN}${shapeSvg(captainLook.shape)}<span>${captainLook.number}</span>`)
      }
      const now = performance.now()
      const seats = menu.seated
      if (badges.childElementCount !== (marker || menu.mode === 'ready' ? seats.length : 0)) {
        badges.replaceChildren()
        if (marker || menu.mode === 'ready') {
          for (const p of seats) {
            const badge = el('button', 'badge')
            badge.dataset.player = String(p)
            badge.addEventListener('pointerdown', (event) => { event.preventDefault(); onCaptain(p) })
            badges.append(badge)
          }
        }
      }
      for (const badge of badges.children) {
        const p = Number(badge.dataset.player)
        const crowned = marker && p === menu.captain
        const ticked = menu.mode === 'ready' && menu.ticks.includes(p)
        const seat = look(menu, p)
        badge.style.setProperty('--seat', seat.colour)
        badge.classList.toggle('wave', (waveUntil.get(p) ?? 0) > now)
        badge.classList.toggle('on', ticked)
        const text = `${seat.number}${ticked ? ' ✓' : ''}`
        setHtml(badge, `${crowned ? CROWN : ''}${shapeSvg(seat.shape)}<span>${text}</span>`)
      }
      banner.textContent = menu.changed && captainLook && page.captainNow ? page.captainNow(captainLook.number) : ''
      hint.style.setProperty('--seat', colour)
      const line = hint.firstChild
      if (menu.idleHint) {
        setHtml(line, `<span class="step">${escape(menu.idleText)}</span>`)
        line.setAttribute('aria-label', menu.idleText)
      } else {
        setHtml(line, menu.hintItems.map(hintEntry).join(''))
        line.setAttribute('aria-label', menu.hint)
      }
      holdBar.style.width = `${Math.round(menu.holdProgress * 100)}%`
    },
  }
}
