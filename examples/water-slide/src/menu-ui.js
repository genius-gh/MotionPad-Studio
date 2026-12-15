// The picture of a menu: option cards, the captain's crown tag on the focused option, a row of
// seat badges, a start button for the everyone-ready page and a fixed hint bar at the bottom. It
// reads a menu from menu.js and writes nothing back except through the callbacks. Styles live in
// public/style.css; the game's own title, results and legend are drawn by hud.js.
import { PLAYER_STYLE } from './pad-map.js'
import { CROWN, shapeSvg } from './shapes.js'
const styleOf = (menu, player) => PLAYER_STYLE[menu.group(player) % PLAYER_STYLE.length]

const el = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

// Rewriting identical markup every frame would restart the browser's work for nothing.
const setHtml = (node, html) => { if (node.dataset.html !== html) { node.dataset.html = html; node.innerHTML = html } }
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text }

/**
 * host: the #menu element. Callbacks: onPick(id) for a touch on an option (or 'start' on the
 * ready page), onCaptain(player) for a touch on a seat badge: a hand may change the captain.
 */
export function createMenuView(host, { onPick = () => {}, onCaptain = () => {} } = {}) {
  const list = el('ul', 'options')
  const badges = el('div', 'seats')
  const banner = el('div', 'banner')
  const start = el('button', 'start')
  const hint = el('div', 'hint')
  const holdBar = el('i')
  hint.append(el('span'), holdBar)
  host.append(list, badges, banner, start, hint)
  start.addEventListener('pointerdown', (event) => { event.preventDefault(); onPick('start') })
  const buttons = new Map()
  let shownOptions = ''
  const waveUntil = new Map()

  function build(ids) {
    list.replaceChildren()
    buttons.clear()
    for (const id of ids) {
      const button = el('li', 'option')
      button.append(el('b', 'tag'), el('span', 'label'), el('small', 'detail'), el('small', 'best'))
      button.addEventListener('pointerdown', (event) => { event.preventDefault(); onPick(id) })
      list.append(button)
      buttons.set(id, button)
    }
  }

  return {
    wave(player) { waveUntil.set(player, performance.now() + 600) },
    /**
     * page: { show, kind, labels: { id: { text, detail, best } }, startLabel, captainNow(n) }.
     * Call it every frame; it only touches what changed.
     */
    update(menu, page) {
      host.hidden = !page.show
      if (!page.show) return
      host.dataset.page = page.kind
      const key = menu.options.join('|')
      if (key !== shownOptions) { shownOptions = key; build(menu.options) }
      const marker = menu.showMarker
      const captain = menu.captain
      const colour = captain === null ? '#ffffff' : styleOf(menu, captain).color
      for (const [id, button] of buttons) {
        const label = page.labels[id] ?? { text: id }
        const focused = id === menu.focus && menu.mode === 'choose'
        button.classList.toggle('focus', focused)
        button.style.setProperty('--seat', colour)
        setText(button.querySelector('.label'), label.text)
        setText(button.querySelector('.detail'), label.detail ?? '')
        setText(button.querySelector('.best'), label.best ?? '')
        const tag = button.querySelector('.tag')
        tag.hidden = !(focused && marker)
        if (!tag.hidden) setHtml(tag, `${CROWN}<span>${menu.marker(captain).number}</span>`)
      }
      const ready = menu.mode === 'ready'
      start.hidden = !ready
      setText(start, page.startLabel ?? '')
      const now = performance.now()
      const seats = marker && !ready ? menu.seated : []
      if (badges.childElementCount !== seats.length) {
        badges.replaceChildren()
        for (const p of seats) {
          const badge = el('button', 'badge')
          badge.dataset.player = String(p)
          badge.addEventListener('pointerdown', (event) => { event.preventDefault(); onCaptain(p) })
          badges.append(badge)
        }
      }
      for (const badge of badges.children) {
        const p = Number(badge.dataset.player)
        const style = styleOf(menu, p)
        const group = String(menu.group(p))
        if (badge.dataset.group !== group) { badge.dataset.group = group; badge.replaceChildren() }
        badge.style.setProperty('--seat', style.color)
        badge.classList.toggle('wave', (waveUntil.get(p) ?? 0) > now)
        if (!badge.firstChild) {
          const crown = el('span', 'crown')
          crown.innerHTML = CROWN
          badge.append(crown, shapeSvg(style.shape, style.color), el('span'))
        }
        badge.firstChild.hidden = p !== captain
        setText(badge.lastChild, String(menu.marker(p).number))
      }
      setText(banner, menu.changed ? page.captainNow(menu.marker(captain).number) : '')
      const text = menu.idleHint ? menu.idleText : menu.hint
      setText(hint.firstChild, text)
      holdBar.style.width = `${Math.round(menu.holdProgress * 100)}%`
    },
  }
}
