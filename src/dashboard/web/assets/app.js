// The dashboard page. Every piece of text that came from the project or the server is put on
// the page with textContent or a text node, never as markup. The access code arrives in the
// address fragment, is removed from the address bar at once and lives only in this variable.
(() => {
  'use strict'

  const TOKEN_HEADER = 'X-Dashboard-Token'
  const VIEWS = ['home', 'mat', 'check', 'environment', 'tutorials']
  let token = null
  let lang = null
  let bound = 0

  const start = /^#t=([A-Za-z0-9_-]{16,200})$/.exec(location.hash)
  if (start) token = start[1]
  if (location.hash || location.search) history.replaceState(null, '', location.pathname)

  const t = (key, vars = {}) => String(lang?.ui[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''))

  function h(tag, props = {}, ...children) {
    const node = document.createElement(tag)
    for (const [name, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue
      if (name === 'class') node.className = value
      else if (name === 'text') node.textContent = value
      else node.setAttribute(name, value === true ? '' : String(value))
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue
      node.append(typeof child === 'string' ? document.createTextNode(child) : child)
    }
    return node
  }

  const when = (iso) => {
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
  }

  async function api(path) {
    if (!token) throw Object.assign(new Error('no token'), { status: 0 })
    const res = await fetch(path, { headers: { [TOKEN_HEADER]: token }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!res.ok) throw Object.assign(new Error(`status ${res.status}`), { status: res.status })
    return res
  }

  const problem = (error) => h('div', { class: 'panel', role: 'alert' }, h('p', { text: t(error.status === 0 ? 'error.notoken' : error.status === 401 ? 'error.token' : 'error.generic') }))

  const panel = (title, ...body) => h('section', { class: 'panel' }, title ? h('h3', { text: title, style: undefined }) : null, ...body)
  const facts = (rows) => h('dl', { class: 'facts' }, rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', {}, v)]))
  const badge = (kind, text) => h('span', { class: `badge ${kind}`, text })

  // ---- Project

  const PERMISSIONS = { ok: 'key.perm.ok', open: 'key.perm.open', unknown: 'key.perm.unknown' }

  // The sentences for the key are made here from fixed status fields; the server sends no text.
  function keyLines(key) {
    if (!key.present) return [t('key.none')]
    if (!key.readable) return [t('key.some'), t('key.unreadable')]
    return [
      t('key.some'),
      key.protected ? t('key.protected') : t('key.unprotected'),
      key.backedUp ? (key.backedUpAt ? t('key.backed.on', { date: key.backedUpAt }) : t('key.backed')) : t('key.unbacked'),
      key.permissions ? t(PERMISSIONS[key.permissions] ?? 'key.perm.unknown') : null,
    ].filter(Boolean)
  }

  const keyText = (key) => keyLines(key).join(', ')

  async function homeView() {
    const p = await (await api('/api/project')).json()
    const out = h('div')
    out.append(h('h2', { text: p.title }))
    const checkText = p.lastCheck
      ? t(p.lastCheck.errors === 0 ? 'home.check.pass' : 'home.check.fail', { errors: p.lastCheck.errors, warnings: p.lastCheck.warnings, at: when(p.lastCheck.at) })
      : t('home.check.never')
    const tags = p.tags.length
      ? p.tags.map(tag => h('span', { class: 'pill', text: tag.name ?? `${tag.id} (${t(tag.retired ? 'home.tags.retired' : 'home.tags.unknown')})` }))
      : t('home.tags.none')
    out.append(panel(null, facts([
      [t('home.id'), h('code', { text: p.id })],
      [t('home.version'), p.version],
      [t('home.kit'), p.kit ?? t('home.nokit')],
      [t('home.output'), p.built ? t('home.output.some', { n: p.files, bytes: p.bytes }) : t('home.output.none')],
      [t('home.tags'), tags],
      [t('home.listing'), p.listing ? [t('home.listing.some', { list: p.listing.languages.join(', ') || '-' }), p.listing.errors || p.listing.warnings ? h('p', { class: 'muted', text: t('home.listing.problems', { errors: p.listing.errors, warnings: p.listing.warnings }) }) : null] : t('home.listing.none')],
      [t('home.check'), checkText],
      [t('home.export'), p.lastExport ? t('home.export.some', { version: p.lastExport.version, date: p.lastExport.date }) : t('home.export.none')],
      ...(p.lastExport ? [[t('home.changed'), t(`home.changed.${['yes', 'no'].includes(p.changedSinceExport) ? p.changedSinceExport : 'unknown'}`)]] : []),
      [t('home.key'), keyText(p.key)],
    ])))
    const list = h('ol', { class: 'steps' })
    for (const step of p.next) {
      const text = lang.steps[step.id]?.text
      if (!text) continue
      const who = step.who === 'agent' ? t('home.next.agent') : step.who === 'person' ? t('home.next.person') : t('home.next.none')
      list.append(h('li', {}, h('p', {}, badge('who', who), ' ', text), step.command ? h('pre', { text: step.command }) : null))
    }
    out.append(h('section', { class: 'panel', 'aria-labelledby': 'next-h' }, h('h3', { id: 'next-h', text: t('home.next') }), list, h('p', { class: 'muted', text: t('home.next.where') })))
    out.append(h('p', {}, h('a', { href: '#/tutorials', text: t('home.tutorials') })))
    return out
  }

  // ---- The mat

  async function matView() {
    const m = await (await api('/api/mat')).json()
    const out = h('div')
    out.append(h('h2', { text: t('mat.heading') }), h('p', { text: t('mat.intro') }), h('p', { class: 'muted', text: t('mat.centre') }))
    let layoutIndex = 0
    let selected = null
    const buttons = new Map()
    const detail = h('p', { class: 'panel', role: 'status', 'aria-live': 'polite', text: t('mat.detail.hint') })
    const seatTable = h('table')
    const pick = h('div', { class: 'layout-pick', role: 'group', 'aria-label': t('mat.pick') })
    const layoutButtons = []

    const seatOf = (layout) => {
      const map = new Map()
      for (const seat of layout.seats) for (const c of seat.cells) map.set(c.cell, { seat: seat.seat, name: c.name })
      return map
    }

    function update() {
      const layout = m.layouts[layoutIndex]
      const owners = seatOf(layout)
      layoutButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === layoutIndex)))
      for (const cell of m.cells) {
        const b = buttons.get(cell.n)
        const owner = owners.get(cell.n)
        b.className = `cell${cell.sensing ? '' : ' centre'}${owner ? ` s${(owner.seat - 1) % 8}` : cell.sensing ? ' unused' : ''}`
        b.querySelector('.who').textContent = owner ? `${t('mat.seat', { n: owner.seat })} / ${owner.name}` : cell.sensing ? t('mat.unused') : t('mat.nosensor')
        b.setAttribute('aria-pressed', String(selected === cell.n))
      }
      const body = h('tbody')
      for (const seat of layout.seats) body.append(h('tr', {}, h('th', { scope: 'row', text: t('mat.seat', { n: seat.seat }) }), h('td', { text: seat.cells.map(c => `${c.name}: ${t('mat.cell', { n: c.cell })}`).join(', ') })))
      seatTable.replaceChildren(h('caption', { class: 'muted', text: `${t('mat.table')}: ${layout.id}` }), body)
      if (selected !== null) {
        const cell = m.cells[selected - 1]
        const owner = owners.get(selected)
        detail.textContent = !cell.sensing ? t('mat.detail.centre', { key: cell.key }) : owner ? t('mat.detail.used', { n: cell.n, key: cell.key, layout: layout.id, seat: owner.seat, name: owner.name }) : t('mat.detail.unused', { n: cell.n, key: cell.key })
      }
      showSetup().catch(() => setupPanel.replaceChildren(h('h3', { text: t('mat.setup') }), h('p', { class: 'note', text: t('mat.setup.failed') })))
    }

    // The steps of pad-setup.json for the chosen layout, played as a compatible app's lobby plays them.
    const setupPanel = h('section', { class: 'panel', 'aria-labelledby': 'setup-h' })
    let player = null
    let setupFor = null
    async function showSetup() {
      const layout = m.layouts[layoutIndex]
      if (!m.setup || setupFor === layout.id) return
      setupFor = layout.id
      player?.destroy()
      player = null
      const heading = h('h3', { id: 'setup-h', text: t('mat.setup') })
      if (m.setup.state !== 'ok') {
        setupPanel.replaceChildren(heading, h('p', { class: 'note', text: t(`mat.setup.${m.setup.state}`) }), m.setup.reason ? h('p', { class: 'muted', text: m.setup.reason }) : null)
        return
      }
      const steps = m.setup.layouts[layout.id]?.steps
      if (!steps) {
        setupPanel.replaceChildren(heading, h('p', { class: 'muted', text: t(layout.custom ? 'mat.setup.none' : 'mat.setup.preset', { layout: layout.id }) }))
        return
      }
      const { createSetupPlayer } = await import('/assets/mat/setup-player.js')
      if (setupFor !== layout.id) return
      const groups = layout.seats.map(seat => ({ cells: Object.fromEntries(seat.cells.map(c => [c.name, c.cell])) }))
      player = createSetupPlayer(document, { steps, groups, seats: Math.min(m.players.max, groups.length), preferred: navigator.languages ?? [], reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches })
      setupPanel.replaceChildren(heading, h('p', { class: 'muted', text: t('mat.setup.intro', { layout: layout.id }) }), player.node)
    }

    m.layouts.forEach((layout, i) => {
      const b = h('button', { type: 'button', text: layout.id, 'aria-pressed': 'false' })
      b.addEventListener('click', () => { layoutIndex = i; update() })
      layoutButtons.push(b)
      pick.append(b)
    })
    const grid = h('div', { class: 'mat', role: 'group', 'aria-label': t('mat.heading') })
    for (const cell of m.cells) {
      const b = h('button', { type: 'button', class: 'cell', 'aria-pressed': 'false' }, h('span', { class: 'n', text: String(cell.n) }), h('span', { class: 'key', text: t('mat.key', { key: cell.key }) }), h('span', { class: 'who' }))
      b.setAttribute('aria-label', t('mat.cell', { n: cell.n }))
      b.addEventListener('click', () => { selected = cell.n; update() })
      buttons.set(cell.n, b)
      grid.append(b)
    }

    out.append(h('h3', { text: t('mat.layouts') }))
    if (m.invalid) out.append(h('p', { class: 'note', text: t('mat.layouts.invalid') }))
    else if (!m.declared) out.append(h('p', { class: 'muted', text: t('mat.layouts.default') }))
    out.append(h('p', { text: t('mat.players', { min: m.players.min, max: m.players.max, checkin: m.checkin }) }), h('p', { class: 'muted', text: t('mat.pick') }), pick, grid, detail, h('div', { class: 'panel' }, seatTable))
    if (m.setup) out.append(setupPanel)
    out.append(h('section', { class: 'panel' }, h('h3', { text: t('mat.keyboard') }), h('p', { text: t('mat.keyboard.text') }), h('pre', { text: 'Q W E\nA S D\nZ X C' })))
    update()
    return out
  }

  // ---- Check results

  // At most two screenshots are decoded at a time, each drawn as a small picture, and the
  // pictures together may stand for no more than SHOT_PIXELS of the original images.
  const SHOT_PARALLEL = 2
  const SHOT_PIXELS = 48_000_000
  const THUMB_WIDTH = 480
  const THUMB_HEIGHT = 270

  async function drawShot(canvas, id, width, height) {
    try {
      const blob = await (await api(`/img/${id}`)).blob()
      const scale = Math.min(1, THUMB_WIDTH / width, THUMB_HEIGHT / height)
      const w = Math.max(1, Math.round(width * scale))
      const hh = Math.max(1, Math.round(height * scale))
      const bitmap = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: hh, resizeQuality: 'medium' })
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      bitmap.close()
    } catch {
      canvas.replaceWith(h('p', { class: 'muted', text: t('check.shot.failed') }))
    }
  }

  async function drawAll(jobs) {
    const queue = [...jobs]
    const worker = async () => { for (let job = queue.shift(); job; job = queue.shift()) await drawShot(...job) }
    await Promise.all(Array.from({ length: Math.min(SHOT_PARALLEL, queue.length) }, worker))
  }

  async function checkView() {
    const c = await (await api('/api/check')).json()
    const out = h('div')
    out.append(h('h2', { text: t('check.heading') }))
    if (!c.present) out.append(h('div', { class: 'panel' }, h('p', { text: t(`check.report.${c.report}`) })))
    else {
      const pass = c.counts.errors === 0
      out.append(h('div', { class: 'panel' },
        h('p', {}, badge(pass ? 'pass' : 'fail', t(pass ? 'check.summary.pass' : 'check.summary.fail', c.counts))),
        h('p', { class: 'muted', text: t('check.at', { at: when(c.at), checker: c.checker ?? '' }) }),
        h('p', { class: 'muted', text: t('check.explain') }),
        c.truncated ? h('p', { text: t('check.truncated', { shown: c.shown, total: c.total }) }) : null))
      const list = h('section', { class: 'panel' })
      for (const f of c.findings) {
        list.append(h('div', { class: 'finding' },
          h('p', {}, badge(f.severity, t(`severity.${f.severity}`)), ' ', h('code', { text: f.code })),
          h('p', { class: 'msg', text: f.message }),
          f.file ? h('p', { class: 'muted', text: `${t('check.where')} ${f.file}${f.line ? `:${f.line}` : ''}` }) : null,
          f.layouts?.length ? h('p', { class: 'muted', text: `${t('check.layouts')}: ${f.layouts.join(', ')}` }) : null,
          h('p', {}, h('strong', { text: `${t('check.next')}: ` }), f.next)))
      }
      if (c.findings.length) out.append(list)
    }
    const shots = h('div', { class: 'shots' })
    const jobs = []
    let pixels = 0
    let skipped = false
    for (const s of c.shots) {
      if (pixels + s.width * s.height > SHOT_PIXELS) { skipped = true; continue }
      pixels += s.width * s.height
      const canvas = h('canvas', { role: 'img', 'aria-label': s.label, width: THUMB_WIDTH, height: THUMB_HEIGHT })
      shots.append(h('figure', {}, canvas, h('figcaption', { text: s.label })))
      jobs.push([canvas, s.id, s.width, s.height])
    }
    out.append(h('section', { class: 'panel' }, h('h3', { text: t('check.shots') }), c.shots.length ? shots : h('p', { class: 'muted', text: t('check.shots.none') }), skipped || c.shotsMore ? h('p', { class: 'muted', text: t('check.shots.more') }) : null))
    drawAll(jobs)
    return out
  }

  // ---- Environment and key

  async function environmentView() {
    const e = await (await api('/api/environment')).json()
    const out = h('div')
    out.append(h('h2', { text: t('env.heading') }))
    const list = h('ul', { class: 'steps' })
    for (const i of e.items) {
      const kind = ['ok', 'warn', 'fail'].includes(i.status) ? i.status : 'warn'
      const hint = kind === 'ok' ? null : lang.doctor[i.id]
      list.append(h('li', {}, h('p', {}, badge(kind, t(`env.status.${kind}`)), ' ', h('code', { text: i.id }), ' ', i.message), hint ? h('p', { class: 'muted', text: `${t('env.next')}: ${hint}` }) : null))
    }
    out.append(h('section', { class: 'panel' }, h('h3', { text: t('env.items') }), h('p', { class: 'muted', text: t('env.intro') }), list))
    out.append(h('section', { class: 'panel' }, h('h3', { text: t('env.key') }), h('p', { class: 'muted', text: t('env.key.text') }), h('p', { text: keyLines(e.key).join('. ') + '.' })))
    return out
  }

  // ---- Tutorials

  function block(b) {
    switch (b.type) {
      case 'h': return h('h3', { text: b.text })
      case 'ul': return h('ul', { class: 'plain' }, b.items.map(i => h('li', { text: i })))
      case 'ol': return h('ol', { class: 'plain' }, b.items.map(i => h('li', { text: i })))
      case 'code': return h('pre', { text: b.text })
      case 'note': return h('p', { class: 'note', text: b.text })
      default: return h('p', { text: b.text })
    }
  }

  async function tutorialsView(arg) {
    const topics = lang.tutorials
    const topic = topics.find(x => x.id === arg) ?? topics[0]
    const nav = h('ul', { class: 'tut-list', 'aria-label': t('tut.pick') })
    for (const x of topics) nav.append(h('li', {}, h('a', { href: `#/tutorials/${x.id}`, 'aria-current': String(x.id === topic.id) }, x.title, h('small', { text: x.summary }))))
    return h('div', {}, h('h2', { text: t('tut.heading') }), h('div', { class: 'tut' }, nav, h('article', { class: 'panel' }, h('h2', { text: topic.title }), topic.blocks.map(block))))
  }

  // ---- Page

  const RENDER = { home: homeView, mat: matView, check: checkView, environment: environmentView, tutorials: tutorialsView }

  function route() {
    const [, view, arg] = /^#\/([a-z]+)(?:\/([a-z0-9-]+))?$/.exec(location.hash) ?? []
    return { view: VIEWS.includes(view) ? view : 'home', arg }
  }

  async function show() {
    const { view, arg } = route()
    const main = document.getElementById('main')
    const mine = ++bound
    document.querySelectorAll('#nav a').forEach(a => a.setAttribute('aria-current', a.dataset.view === view ? 'page' : 'false'))
    main.replaceChildren(h('p', { class: 'muted', text: t('loading') }))
    let node
    try { node = await RENDER[view](arg) } catch (error) { node = problem(error) }
    if (mine === bound) main.replaceChildren(node)
  }

  async function reload() {
    const status = document.getElementById('status')
    const button = document.getElementById('reload')
    status.textContent = t('reload.busy')
    button.disabled = true
    try {
      const r = await (await api('/api/reload')).json()
      const key = ['updated', 'kept', 'failed'].includes(r.status) ? r.status : 'failed'
      status.textContent = t(`reload.${key}`, { at: when(r.at) })
    } catch (error) {
      status.textContent = t(error.status === 401 ? 'error.token' : 'error.generic')
    }
    button.disabled = false
    await show()
  }

  async function init() {
    try {
      lang = await (await fetch('/assets/lang/en.json', { cache: 'no-store', credentials: 'omit' })).json()
    } catch {
      document.getElementById('main').textContent = 'The dashboard text could not be loaded.'
      return
    }
    document.documentElement.lang = lang.lang
    document.getElementById('app-title').textContent = t('title')
    document.getElementById('app-subtitle').textContent = t('subtitle')
    document.getElementById('footer').textContent = t('footer')
    const reloadButton = document.getElementById('reload')
    reloadButton.textContent = t('reload')
    reloadButton.addEventListener('click', reload)
    const nav = document.getElementById('nav')
    nav.setAttribute('aria-label', t('nav.label'))
    for (const view of VIEWS) {
      const a = h('a', { href: `#/${view}`, text: t(`nav.${view}`), 'data-view': view })
      nav.append(a)
    }
    window.addEventListener('hashchange', show)
    await show()
  }

  init()
})()
