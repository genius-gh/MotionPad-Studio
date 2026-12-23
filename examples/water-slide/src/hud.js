// The text and badges laid over the scene (plain DOM, 1920 x 1080 logical pixels).
import { COURSES } from './courses.js'
import { PLAYER_STYLE } from './pad-map.js'
import { CROWN, pushSvg, shapeSvg, tilesSvg } from './shapes.js'

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Seconds into a run after which the "any tile = push" line leaves the middle of the view; the cards keep the mapping. */
export const CARD_HINT_S = 10
/** The line and the tips wait this long for the countdown's last word (for the line, the delay of its animation in style.css). */
export const CARD_HINT_FROM_S = 0.9

/** Whether the rows of the tips are free: before a run they hold the ready page's words or the count. */
export const tipFits = (st) => st.mode === 'play' && st.timeS >= CARD_HINT_FROM_S

/** Whether the "any tile = push" line is on the screen; tipUp: a tip uses its rows. */
export const cardHintShown = (st, tipUp) => tipFits(st) && st.timeS <= CARD_HINT_S && !tipUp

/**
 * The string keys of the intro panel's two lines, or null when the panel shows none (the
 * countdown has only its number). The first run's ready page asks everyone to step; a later
 * run's short intro starts by itself, so it states the goal instead.
 */
export function introKeys(st, ticks) {
  if (st.mode !== 'intro') return null
  if (st.introShort) return { head: 'introHelp', sub: 'goal' }
  return { head: 'introHelp', sub: st.seats.some((x) => !ticks.includes(x.player)) ? 'introWait' : 'introNext' }
}

function div(cls, text) {
  const d = document.createElement('div')
  if (cls) d.className = cls
  if (text !== undefined) d.textContent = text
  return d
}

export function createHud(root, text, { layout = 'pairs4' } = {}) {
  let t = text
  const $ = (id) => root.querySelector(`#${id}`)
  const el = {
    hud: root,
    coursename: $('coursename'), pfill: $('pfill'), pmark: $('pmark'), statstars: $('statstars'), stattime: $('stattime'),
    pop: $('pop'), tip: $('tip'), count: $('count'), cards: $('cards'),
    logo: $('logo'), sub: $('sub'), pick: $('pick'), loadbar: $('loadbar'), loadfill: $('loadfill'),
    introhead: $('introhead'), introsub: $('introsub'), legend: $('legend'), cardhint: $('cardhint'),
    pausehead: $('pausehead'), pausesub: $('pausesub'),
    reshead: $('reshead'), medals: $('medals'), rows: $('rows'), scorecap: $('scorecap'), score: $('score'), best: $('best'),
    sumhead: $('sumhead'), sumrows: $('sumrows'), total: $('total'), totalcap: $('totalcap'),
  }
  const cache = {}
  const set = (key, node, value) => {
    if (cache[key] === value) return
    cache[key] = value
    node.textContent = value
  }
  let playerNames = []
  let onCaptain = () => {}
  let tipTimer = 0
  let seatKey = ''
  let cardEls = []
  let legendEls = []

  function writeFixed() {
    playerNames = [t('playerRed'), t('playerYellow'), t('playerGreen'), t('playerPurple')]
    el.logo.textContent = t('title')
    el.sub.textContent = t('subtitle')
    el.pick.textContent = t('pickCourse')
    el.pausehead.textContent = t('paused')
    el.pausesub.textContent = t('resumeHint')
    el.totalcap.textContent = t('total')
    el.cardhint.textContent = `${t('anyTile')} · ${t('standHint')}`
    el.scorecap.textContent = t('score')
  }
  writeFixed()

  function buildSeats(seats) {
    const key = JSON.stringify(seats.map(x => [x.player, x.group, x.deg]))
    if (key === seatKey) return
    seatKey = key
    el.cards.replaceChildren()
    el.legend.replaceChildren()
    cardEls = []
    legendEls = []
    seats.forEach((seat) => {
      const style = PLAYER_STYLE[seat.group % PLAYER_STYLE.length]
      const card = div('card')
      card.style.setProperty('--c', style.color)
      card.append(shapeSvg(style.shape, style.color), tilesSvg(layout, style.color), pushSvg(seat.deg, style.color))
      el.cards.append(card)
      cardEls.push(card)

      const box = div('seat')
      box.style.setProperty('--c', style.color)
      box.dataset.player = String(seat.player)
      box.addEventListener('pointerdown', (event) => { event.preventDefault(); onCaptain(seat.player) })
      const who = div('who')
      const crown = div('crown')
      crown.innerHTML = CROWN
      who.append(shapeSvg(style.shape, style.color), div('', playerNames[seat.group % 4]), crown)
      const body = div('body')
      body.append(tilesSvg(layout, style.color), pushSvg(seat.deg, style.color))
      box.append(who, body, div('any', t('anyTile')), div('tick', '✓'))
      el.legend.append(box)
      legendEls.push(box)
    })
  }

  function showTip(text, ms = 4200) {
    el.tip.replaceChildren()
    const span = document.createElement('span')
    span.textContent = text
    el.tip.append(span)
    el.tip.classList.add('show')
    clearTimeout(tipTimer)
    tipTimer = setTimeout(() => el.tip.classList.remove('show'), ms)
  }

  function popText(text) {
    el.pop.textContent = text
    el.pop.classList.remove('show')
    void el.pop.offsetWidth
    el.pop.classList.add('show')
  }

  function countText(text) {
    el.count.textContent = text
    el.count.classList.remove('show')
    void el.count.offsetWidth
    el.count.classList.add('show')
  }

  function bumpCard(seat) {
    const c = cardEls[seat]
    if (!c) return
    c.classList.add('pop')
    setTimeout(() => c.classList.remove('pop'), 110)
  }

  function renderResults(st) {
    const r = st.result
    if (!r) return
    const key = `r${r.id}${r.score}${r.timeS}`
    if (cache.resultKey === key) return
    cache.resultKey = key
    el.reshead.textContent = t('finish')
    el.medals.replaceChildren()
    for (const [name, label] of [['time', 'medalTime'], ['stars', 'medalStars'], ['smooth', 'medalSmooth']]) {
      const m = div(`medal${r.medals[name] ? ' on' : ''}`)
      m.append(div('m', r.medals[name] ? '✓' : '·'), div('', t(label)))
      el.medals.append(m)
    }
    el.rows.replaceChildren()
    const row = (a, b) => { const d = div('row'); const x = document.createElement('span'); x.textContent = a; const y = document.createElement('b'); y.textContent = b; d.append(x, y); el.rows.append(d) }
    row(t('time'), `${fmtTime(r.timeS)}  /  ${t('par')} ${fmtTime(r.par)}`)
    row(t('stars'), `★ ${r.stars} / ${r.starsTotal}`)
    row(t('bumps'), `${r.bumps}`)
    row(t('sync'), `${r.syncs}`)
    el.score.textContent = String(r.score)
    el.best.textContent = r.isBest ? t('newBest') : ''
  }

  function renderSummary(st) {
    const key = `s${st.bests.map(b => b?.score ?? 0).join(',')}`
    if (cache.sumKey === key) return
    cache.sumKey = key
    el.sumhead.textContent = t('allDone')
    el.sumrows.replaceChildren()
    let total = 0
    COURSES.forEach((c, i) => {
      const b = st.bests[i]
      total += b?.score ?? 0
      const row = div('row')
      const medals = b ? `${b.medals.time ? '✓' : '·'} ${b.medals.stars ? '✓' : '·'} ${b.medals.smooth ? '✓' : '·'}` : ''
      const left = document.createElement('span')
      left.textContent = t(`course${i}`)
      const md = document.createElement('span')
      md.className = 'md'
      md.textContent = medals
      const sc = document.createElement('span')
      sc.textContent = b ? String(b.score) : '–'
      row.append(left, md, sc)
      el.sumrows.append(row)
    })
    el.total.textContent = String(total)
  }

  return {
    el,
    showTip,
    popText,
    countText,
    bumpCard,
    setLoad(p) { el.loadfill.style.width = `${Math.round(p * 100)}%`; if (p >= 1) el.loadbar.classList.add('done') },
    /** onCaptain(player): a touch on a seat's legend box makes that seat captain. */
    onCaptain(fn) { onCaptain = fn },
    /** Another language: every text is written again, the seat boxes and the result pages rebuilt. */
    setText(next) {
      t = next
      writeFixed()
      for (const key of Object.keys(cache)) delete cache[key]
      seatKey = ''
    },
    /** ui: { ticks, captain, marker } from the menu: who has ticked the ready page, who leads. */
    update(st, ui = { ticks: [], captain: null, marker: false }) {
      if (cache.mode !== st.mode) { cache.mode = st.mode; el.hud.dataset.mode = st.mode }
      const paused = st.paused ? '1' : '0'
      if (cache.paused !== paused) { cache.paused = paused; el.hud.dataset.paused = paused }
      buildSeats(st.seats)
      cardEls.forEach((c, i) => c.classList.toggle('idle', !!st.seats[i]?.idle))
      legendEls.forEach((c, i) => {
        const p = st.seats[i]?.player
        c.classList.toggle('ready', ui.ticks.includes(p))
        c.classList.toggle('lead', ui.marker && ui.captain === p)
      })
      if (st.mode === 'intro' || st.mode === 'countdown') {
        set('coursename', el.coursename, t(`course${st.courseIndex}`))
        const keys = introKeys(st, ui.ticks)
        if (keys) {
          set('introhead', el.introhead, t(keys.head))
          set('introsub', el.introsub, t(keys.sub))
        }
      } else if (st.mode === 'play' || st.mode === 'finish') {
        set('coursename', el.coursename, t(`course${st.courseIndex}`))
        const p = Math.min(1, st.s / st.course.length)
        el.pfill.style.width = `${(p * 100).toFixed(1)}%`
        el.pmark.style.left = `${(p * 100).toFixed(1)}%`
        set('stars', el.statstars, `★ ${st.stars}/${st.starsTotal}`)
        set('time', el.stattime, fmtTime(st.timeS))
        const hintDone = st.timeS > CARD_HINT_S
        if (cache.hintDone !== hintDone) { cache.hintDone = hintDone; el.cardhint.classList.toggle('done', hintDone) }
      } else if (st.mode === 'results') renderResults(st)
      else if (st.mode === 'summary') renderSummary(st)
    },
  }
}
