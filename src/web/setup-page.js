// The preview's set-up page: plays one layout's steps from the project's pad-setup.json the way a
// compatible app's lobby plays them before the game starts, then leads to the game in that layout.
// The address carries ?layout=<id>&players=<n>, as the game's own preview address does.
import { createSetupPlayer } from './setup-player.js'

const DATA_ROUTE = '/__motionpad/setup.json'
const params = new URLSearchParams(location.search)
const main = document.getElementById('main')

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function gameLink(entry, layout, players) {
  const url = new URL(entry, `${location.origin}/`)
  if (layout) url.searchParams.set('layout', layout)
  if (players) url.searchParams.set('players', players)
  const a = el('a', 'mp-start', 'Start the game')
  a.href = url.pathname + url.search
  return a
}

// The address the preview prints has the game's most players for the layout, which is what the
// app's lobby outlines; another count in the address is taken when it fits the layout.
function seatCount(players, groups) {
  const n = Number(players)
  return Number.isInteger(n) && n >= 1 && n <= groups ? n : groups
}

async function start() {
  let data
  try {
    const res = await fetch(DATA_ROUTE, { cache: 'no-store' })
    if (!res.ok) throw new Error(`status ${res.status}`)
    data = await res.json()
  } catch {
    main.replaceChildren(el('p', 'mp-note', 'The preview could not give the set-up. Run mpstudio preview again.'))
    return
  }
  const id = params.get('layout') ?? ''
  const players = params.get('players') ?? ''
  const out = [el('h1', null, `Mat set-up: ${id}`)]
  const link = gameLink(data.entry, id, players)
  const layout = data.ok ? data.layouts[id] : undefined
  if (!data.ok) out.push(el('p', 'mp-note', `pad-setup.json is not played: ${data.reason}. mpstudio check names the step and the piece.`))
  else if (!layout) out.push(el('p', 'mp-note', `pad-setup.json has no steps for ${id}: a compatible app lays the mats out for it on its own.`))
  else {
    out.push(el('p', 'mp-lead', 'What players see in a compatible app before this game starts in this layout, from the pad-setup.json next to game.json.'))
    const player = createSetupPlayer(document, {
      steps: layout.steps,
      groups: layout.groups,
      seats: seatCount(players, layout.groups.length),
      preferred: navigator.languages ?? [navigator.language],
      reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    out.push(player.node)
  }
  out.push(el('p', 'mp-actions'))
  out.at(-1).append(link)
  main.replaceChildren(...out)
}

start()
