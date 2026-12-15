// The picture of a menu: option buttons, the captain's crown tag on the focused option, a row of
// seat badges, and a fixed hint bar at the bottom. It reads a menu from menu.js and writes nothing
// back except through the callbacks. Styles live in public/index.html (no inline styles at run time).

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

// Rewriting identical markup every frame would restart the browser's work for nothing.
const setHtml = (node, html) => { if (node.dataset.html !== html) { node.dataset.html = html; node.innerHTML = html } }

/**
 * host: the #menu element. labels: option id -> text. Callbacks: onPick(id) for a touch on an
 * option, onCaptain(player) for a touch on a seat badge (a hand may change the captain).
 */
export function createMenuView(host, { onPick = () => {}, onCaptain = () => {}, captainNow = (n) => `Captain is now ${n}` } = {}) {
  const heading = el('h1')
  const sub = el('p', 'sub')
  const list = el('ul', 'options')
  const badges = el('div', 'seats')
  const banner = el('div', 'banner')
  const hint = el('div', 'hint')
  const holdBar = el('i')
  hint.append(el('span'), holdBar)
  host.append(heading, sub, list, badges, banner, hint)
  const buttons = new Map()
  let shownOptions = ''
  const waveUntil = new Map()

  function build(ids, labels) {
    list.replaceChildren()
    buttons.clear()
    for (const id of ids) {
      const button = el('li', 'option')
      const text = el('span', 'label', labels[id] ?? id)
      button.append(text, el('b', 'tag'))
      button.addEventListener('pointerdown', (event) => { event.preventDefault(); onPick(id) })
      list.append(button)
      buttons.set(id, button)
    }
  }

  return {
    wave(player) { waveUntil.set(player, performance.now() + 600) },
    /** page: { title, subtitle, labels, show }; call it every frame, it only touches what changed. Heading and subtitle may be empty when the canvas draws them. */
    update(menu, page) {
      host.hidden = !page.show
      if (!page.show) return
      const key = menu.options.join('|')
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
        const tag = button.querySelector('.tag')
        tag.hidden = !(focused && marker)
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
      banner.textContent = menu.changed ? captainNow(captainLook.number) : ''
      const text = menu.idleHint ? menu.idleText : menu.hint
      if (hint.firstChild.textContent !== text) hint.firstChild.textContent = text
      holdBar.style.width = `${Math.round(menu.holdProgress * 100)}%`
    },
  }
}
