// The handoff page. Everything that came from the server or the caller is put on the page with
// textContent, never as markup. The access code arrives in the address fragment, is removed from
// the address bar at once and lives only in this variable.
(() => {
  'use strict'

  const TOKEN_HEADER = 'X-Handoff-Token'
  const POLL_MS = 1000
  let token = null
  let lang = null
  let shown = null
  let lastJson = ''
  let timer = null
  let lost = 0

  const start = /^#t=([A-Za-z0-9_-]{16,200})$/.exec(location.hash)
  if (start) token = start[1]
  if (location.hash || location.search) history.replaceState(null, '', location.pathname)

  const t = (key, vars = {}) => String(lang.ui[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''))
  const SVG = 'http://www.w3.org/2000/svg'
  const size = (bytes) => (bytes === null ? '?' : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MiB` : `${Math.max(1, Math.round(bytes / 1024))} KiB`)

  function h(tag, props = {}, ...children) {
    const node = document.createElement(tag)
    for (const [k, v] of Object.entries(props)) {
      if (k === 'text') node.textContent = v
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn)
      else node.setAttribute(k, v)
    }
    for (const c of children) if (c) node.append(c)
    return node
  }

  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, cache: 'no-store', credentials: 'omit', headers: { [TOKEN_HEADER]: token ?? '', ...(options.headers ?? {}) } })
    let body = null
    try { body = await response.json() } catch { /* an error page without a body */ }
    return { status: response.status, body }
  }
  const post = (payload) => api('/api/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })

  const main = document.getElementById('main')
  const fresh = (...nodes) => { main.replaceChildren(...nodes.filter(Boolean)); main.dataset.key = ''; shown = null }

  function finished(state) {
    const reason = state.outcome === 'cancelled' ? (state.reason === 'too-many-attempts' ? 'too-many-attempts' : 'cancelled') : state.outcome
    const good = state.outcome === 'answered'
    fresh(h('div', { class: `card finished ${good ? 'answered' : 'bad'}`, role: 'status' },
      h('div', { class: 'mark', 'aria-hidden': 'true', text: good ? '✓' : '✕' }),
      h('h1', { text: t(`finished.${reason}`) })))
    shown = 'finished'
    clearTimeout(timer)
  }

  function drawQr(svg, qr) {
    svg.replaceChildren()
    if (!qr) return
    const pad = 4
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${qr.size + 2 * pad} ${qr.size + 2 * pad}`)
    const back = document.createElementNS(SVG, 'rect')
    for (const [k, v] of [['x', -pad], ['y', -pad], ['width', qr.size + 2 * pad], ['height', qr.size + 2 * pad], ['fill', '#fff']]) back.setAttribute(k, String(v))
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', qr.d)
    path.setAttribute('fill', '#000')
    svg.append(back, path)
  }

  function renderScan(state) {
    if (shown !== 'scan') {
      const svg = document.createElementNS(SVG, 'svg')
      svg.setAttribute('class', 'qr')
      svg.setAttribute('role', 'img')
      svg.setAttribute('aria-label', t('scan.qr.label'))
      svg.setAttribute('shape-rendering', 'crispEdges')
      fresh(
        h('h1', { text: t('scan.title') }),
        h('p', { class: 'muted', text: t('scan.lead') }),
        h('div', { class: 'card center', id: 'qr-card' }, svg),
        h('div', { class: 'status', id: 'status', role: 'status' }),
        h('div', { class: 'card', id: 'facts' }),
        h('div', { id: 'choose' }),
        h('div', { class: 'actions' }, h('button', { type: 'button', text: t('scan.cancel'), on: { click: () => post({ cancel: true }) } })))
      shown = 'scan'
      main.dataset.qr = ''
    }
    const parts = JSON.stringify([state.qr, state.status])
    if (parts !== main.dataset.qr) {
      main.dataset.qr = parts
      drawQr(main.querySelector('svg.qr'), state.qr)
      main.querySelector('#qr-card').hidden = !state.qr
    }
    const status = main.querySelector('#status')
    status.className = `status ${state.status}`
    status.textContent = t(`scan.status.${state.status}`)
    const facts = main.querySelector('#facts')
    const key = JSON.stringify([state.code, state.url])
    if (facts.dataset.key !== key) {
      facts.dataset.key = key
      const list = h('dl', { class: 'facts' })
      if (state.code) list.append(h('dt', { text: t('scan.code') }), h('dd', {}, h('code', { class: 'big', text: state.code })))
      if (state.url) list.append(h('dt', { text: t('scan.address') }), h('dd', {}, h('code', { text: state.url })))
      facts.replaceChildren(list)
      facts.hidden = !state.code && !state.url
    }
    const choose = main.querySelector('#choose')
    const addresses = JSON.stringify(state.addresses)
    if (choose.dataset.key !== addresses) {
      choose.dataset.key = addresses
      choose.replaceChildren()
      if (state.addresses.length > 1) {
        const box = h('div', { class: 'card' }, h('p', { text: t('scan.choose') }))
        const list = h('div', { class: 'choices' })
        state.addresses.forEach((address, index) => list.append(h('button', { type: 'button', text: address, on: { click: () => post({ choice: index }) } })))
        box.append(list)
        choose.append(box)
      }
    }
  }

  function renderPassphrase(state) {
    const many = Array.isArray(state.items) ? state.items.length : 0
    if (shown !== 'passphrase') {
      const field = h('input', { class: 'field', id: 'pass', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': 'err' })
      const err = h('div', { class: 'error', id: 'err', role: 'alert' })
      const sign = h('button', { type: 'submit', class: 'primary', id: 'sign', text: many ? t('pass.many.sign', { n: many }) : t('pass.sign') })
      const cancel = h('button', { type: 'button', id: 'cancel', text: t('pass.cancel'), on: { click: () => post({ cancel: true }) } })
      const form = h('form', { class: 'card', autocomplete: 'off', on: { submit: (e) => { e.preventDefault(); submit(field, err, sign, cancel) } } },
        h('label', { for: 'pass', text: t('pass.label') }), field, err, h('div', { class: 'actions' }, sign, cancel))
      fresh(
        h('h1', { text: many ? t('pass.many.title', { n: many }) : t('pass.title') }),
        h('p', { text: many ? t('pass.many.what') : t('pass.what') }),
        h('p', { class: 'muted', text: t('pass.lead') }),
        form,
        h('details', { class: 'card' }, h('summary', { text: t('pass.forgot.title') }), h('p', { text: t('pass.forgot.body') })),
        h('div', { id: 'summary' }))
      shown = 'passphrase'
      field.focus()
    }
    if (many) itemCards(main.querySelector('#summary'), state.items)
    else summaryCard(main.querySelector('#summary'), state.summary)
  }

  /** One summary card per game, numbered; the note about the right to share is said once, at the end. */
  function itemCards(box, items) {
    const key = JSON.stringify(items)
    if (box.dataset.key === key) return
    box.dataset.key = key
    box.replaceChildren(h('h2', { text: t('pass.summary') }))
    items.forEach((item, i) => {
      const one = h('div')
      summaryCard(one, item, { heading: t('pass.many.item', { i: i + 1, n: items.length }), rights: false })
      box.append(one)
    })
    box.append(h('p', { class: 'muted', text: t('pass.rights') }))
  }

  function summaryCard(box, s, { heading = t('pass.summary'), rights = true } = {}) {
    const key = JSON.stringify(s)
    if (box.dataset.key !== key) {
      box.dataset.key = key
      box.replaceChildren()
      const rows = []
      const row = (label, value) => { if (value) rows.push(h('dt', { text: label }), h('dd', {}, h('code', { text: value }))) }
      row(t('pass.sum.game'), s.title ? `${s.title}${s.id ? ` (${s.id})` : ''}${s.version ? ` ${s.version}` : ''}` : '')
      if (s.files !== null) row(t('pass.sum.contents'), t('pass.sum.contents.value', { n: s.files, size: size(s.sizeBytes) }))
      row(t('pass.sum.output'), s.replacing ? t('replace.sum.output', { file: s.output ?? '' }) : s.output)
      row(t('pass.sum.key'), s.keyFingerprint || t('pass.sum.key.unknown'))
      row(t('pass.sum.cover'), s.cover || t('pass.sum.none'))
      row(t('pass.sum.tags'), s.tags.length ? s.tags.join(', ') : t('pass.sum.none'))
      const card = h('div', { class: 'card' }, h('h2', { class: 'first', text: heading }), h('dl', { class: 'facts' }, ...rows))
      const notes = h('ul', { class: 'summary' })
      for (const note of [...s.notes, ...(rights ? [t('pass.rights')] : [])]) notes.append(h('li', { text: note }))
      if (notes.childNodes.length) card.append(notes)
      box.append(card)
    }
  }

  let submitting = false
  async function submit(field, err, sign, cancel) {
    if (submitting) return
    if (!field.value) { err.textContent = t('pass.err.empty'); return }
    submitting = true
    sign.disabled = cancel.disabled = true
    sign.textContent = t('pass.checking')
    err.textContent = ''
    let r
    try { r = await post({ passphrase: field.value }) } catch { r = { status: 0, body: null } }
    field.value = ''
    submitting = false
    sign.textContent = t('pass.sign')
    sign.disabled = cancel.disabled = false
    const body = r.body ?? {}
    if (body.ok === true) return poll()
    if (body.error === 'too-many-attempts') return finished({ outcome: 'cancelled', reason: 'too-many-attempts' })
    if (r.status === 409 && body.error === 'already finished') return poll()
    if (body.error === 'wrong') err.textContent = t('pass.err.wrong', { n: body.attemptsLeft })
    else if (body.error === 'too-long') err.textContent = t('pass.err.toolong')
    else err.textContent = t('pass.err.failed')
    field.focus()
  }

  // Key pages. A button that can lose the author identity (remove the passphrase, restore over
  // another key, replace the key) is never focused first and is never pressed by Enter: the form's
  // submit is ignored there, and only a click or a keyboard press on the button itself sends.
  const DANGER = { unprotect: true, replace: true }
  const secret = (id, label, hint) => [h('label', { for: id, text: label }), h('input', { class: 'field', id, type: 'password', autocomplete: 'new-password', autocapitalize: 'off', spellcheck: 'false' }), hint ? h('p', { class: 'muted hint', text: hint }) : null]
  const value = (id) => main.querySelector(`#${id}`)?.value ?? ''
  const clearSecrets = () => { for (const f of main.querySelectorAll('input[type=password], input[type=file], #confirm')) f.value = '' }

  function keyFacts(state) {
    const list = h('dl', { class: 'facts' })
    const row = (label, text) => { if (text) list.append(h('dt', { text: label }), h('dd', {}, h('code', { text }))) }
    if (state.task === 'restore' && state.step !== 'form' && state.step !== 'done') {
      row(t('key.fact.incoming'), state.incoming ?? state.fingerprint)
      row(t('key.fact.current'), state.fingerprint || (state.confirmWith === 'incoming' ? t('key.fact.damaged') : t('key.fact.none')))
    } else {
      row(t(state.task === 'replace' && state.step === 'done' ? 'key.fact.new' : 'key.fact.key'), state.fingerprint)
    }
    if (state.backupAt) row(t('key.fact.backup'), state.backupAt)
    return list.childNodes.length ? h('div', { class: 'card' }, list) : null
  }

  function keyFields(state) {
    const k = `${state.task}/${state.step}`
    if (k === 'protect/form') return [...(state.protected ? secret('current', t('key.field.current')) : []), ...secret('next', t('key.field.new'), t('key.hint.new')), ...secret('again', t('key.field.again'))]
    if (k === 'unprotect/form') return [...secret('current', t('key.field.current')), h('label', { class: 'tick' }, h('input', { type: 'checkbox', id: 'acknowledge' }), h('span', { text: t('key.field.acknowledge') }))]
    if (k === 'backup/form') return [...(state.protected ? secret('current', t('key.field.current')) : []), ...secret('backup', t('key.field.backup'), t('key.hint.backup')), ...secret('again', t('key.field.again'))]
    if (k === 'restore/form') return [h('label', { for: 'file', text: t('key.field.file') }), h('input', { class: 'field', id: 'file', type: 'file', accept: '.mpkey,.json,.pem,application/json' }), ...secret('backup', t('key.field.backup.old'), t('key.hint.backup.old'))]
    const typed = (print) => [h('label', { for: 'confirm', text: t('key.field.confirm', { what: print }) }), h('input', { class: 'field', id: 'confirm', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: '8' })]
    const optional = () => [h('p', { class: 'muted', text: t('key.hint.optional') }), ...secret('next', t('key.field.new.optional')), ...secret('again', t('key.field.again'))]
    if (k === 'restore/confirm') return [...(state.confirmWith ? typed(t(state.confirmWith === 'current' ? 'key.confirm.current' : 'key.confirm.incoming')) : []), ...optional()]
    if (k === 'replace/form') return [...typed(t('key.confirm.current')), ...optional()]
    return []
  }

  function renderKey(state) {
    const parts = JSON.stringify([state.task, state.step, state.fingerprint, state.incoming, state.confirmWith, state.plaintext, state.recordFailed, state.same, state.error === 'download-failed'])
    if (shown === 'key' && main.dataset.key === parts) return
    const step = state.step
    const head = [h('h1', { text: t(`key.${state.task}.${step === 'form' ? 'title' : step}`) })]
    if (step === 'done') {
      const lines = [t(state.same ? 'key.restore.same' : `key.${state.task}.done.lead`)]
      if (state.task === 'backup') lines.push(t('key.backup.saved', { file: state.fileName ?? '' }), t('key.backup.where'))
      if (state.plaintext) lines.push(t('key.restore.plaintext'))
      if (state.recordFailed) lines.push(t('key.recordFailed'))
      fresh(...head, keyFacts(state), h('div', { class: 'card', role: 'status' }, ...lines.map((text) => h('p', { text }))))
      shown = 'key'
      main.dataset.key = parts
      return
    }
    if (step === 'blocked') {
      fresh(...head, keyFacts(state), h('div', { class: 'card error', role: 'alert' }, h('p', { text: t('key.blocked.lead') }), h('p', { text: t('key.blocked.next') })))
      shown = 'key'
      main.dataset.key = parts
      return
    }
    const danger = DANGER[state.task] === true || (state.task === 'restore' && step === 'confirm' && state.confirmWith !== null)
    // "I saved the file" lets a later replace go ahead, so it is said on purpose: a click, never Enter.
    const deliberate = danger || (state.task === 'backup' && step === 'confirm')
    const err = h('div', { class: 'error', id: 'err', role: 'alert' })
    const go = h('button', { type: deliberate ? 'button' : 'submit', class: danger ? 'danger' : 'primary', id: 'go', text: t(`key.${state.task}.${step === 'confirm' ? 'confirm.go' : 'go'}`) })
    const cancel = h('button', { type: 'button', id: 'cancel', text: t('pass.cancel'), on: { click: () => post({ cancel: true }) } })
    if (deliberate) go.addEventListener('click', () => sendKey(state, err, go, cancel))
    const form = h('form', { class: 'card', autocomplete: 'off', on: { submit: (e) => { e.preventDefault(); if (!deliberate) sendKey(state, err, go, cancel) } } }, ...keyFields(state).filter(Boolean), err, h('div', { class: 'actions' }, go, cancel))
    const notes = []
    notes.push(h('p', { class: 'muted', text: t('key.lead') }))
    const warn = { unprotect: 'key.unprotect.warn', backup: 'key.backup.warn', replace: 'key.replace.warn' }[state.task] ?? (state.task === 'restore' && step === 'confirm' ? (state.plaintext ? 'key.restore.plaintext' : state.confirmWith ? 'key.restore.warn' : null) : null)
    if (warn) notes.push(h('div', { class: 'card warnbox', text: t(warn) }))
    if (state.task === 'restore' && step === 'confirm' && state.plaintext && state.confirmWith) notes.push(h('div', { class: 'card warnbox', text: t('key.restore.warn') }))
    fresh(...head, h('p', { text: t(`key.${state.task}.${step === 'confirm' ? 'confirm.what' : 'what'}`, { file: state.fileName ?? '' }) }), ...notes, keyFacts(state), form)
    shown = 'key'
    main.dataset.key = parts
    if (state.error === 'download-failed') err.textContent = t('key.err.download-failed')
    const first = form.querySelector('input')
    if (first) first.focus()
    else main.focus()
  }

  let sending = false
  async function sendKey(state, err, go, cancel) {
    if (sending) return
    const k = `${state.task}/${state.step}`
    const payload = {}
    const want = { 'protect/form': ['current', 'next', 'again'], 'unprotect/form': ['current'], 'backup/form': ['current', 'backup', 'again'], 'restore/form': ['backup'], 'restore/confirm': ['confirm', 'next', 'again'], 'replace/form': ['confirm', 'next', 'again'] }[k] ?? []
    for (const id of want) if (main.querySelector(`#${id}`)) payload[id] = value(id)
    if (k === 'unprotect/form') payload.acknowledge = main.querySelector('#acknowledge').checked === true
    if (k === 'backup/confirm') payload.saved = true
    if (k === 'restore/form') {
      const file = main.querySelector('#file').files?.[0]
      if (!file) { err.textContent = t('key.err.nofile'); return }
      if (file.size > 8192) { err.textContent = t('key.err.too-large'); return }
      try { payload.file = await file.text() } catch { err.textContent = t('key.err.unreadable'); return }
    }
    sending = true
    go.disabled = cancel.disabled = true
    const label = go.textContent
    go.textContent = t('pass.checking')
    err.textContent = ''
    let r
    try { r = await post(payload) } catch { r = { status: 0, body: null } }
    for (const id of Object.keys(payload)) delete payload[id]
    sending = false
    go.textContent = label
    go.disabled = cancel.disabled = false
    const body = r.body ?? {}
    if (body.ok === true && typeof body.download === 'string' && body.download.startsWith('/download/')) {
      clearSecrets()
      // Cancel stays: until the download starts the person can still leave. The link stays visible
      // in case the browser did not start the download by itself.
      go.disabled = true
      err.className = 'status'
      const link = h('a', { href: body.download, download: typeof body.name === 'string' ? body.name : 'motionpad-key.mpkey', id: 'download', text: t('key.backup.link') })
      err.replaceChildren(h('span', { text: `${t('key.backup.downloading')} ` }), link)
      link.click()
      return poll()
    }
    if (body.ok === true) { clearSecrets(); return poll() }
    if (body.error === 'too-many-attempts') { clearSecrets(); return finished({ outcome: 'cancelled', reason: 'too-many-attempts' }) }
    if (r.status === 409 && body.error === 'already finished') return poll()
    for (const f of main.querySelectorAll('input[type=password]')) f.value = ''
    err.textContent = t(`key.err.${['wrong', 'mismatch', 'short', 'too-long', 'too-large', 'confirm', 'acknowledge', 'unreadable', 'changed', 'empty', 'download-failed'].includes(body.error) ? body.error : 'failed'}`, { n: body.attemptsLeft ?? '' })
    main.querySelector('input')?.focus()
  }

  function renderConfirm(state) {
    if (shown === 'confirm') return
    const err = h('div', { class: 'error', id: 'err', role: 'alert' })
    const cancel = h('button', { type: 'button', id: 'cancel', text: t('pass.cancel'), on: { click: () => post({ cancel: true }) } })
    const go = h('button', { type: 'button', class: 'danger', id: 'go', text: t('replace.go') })
    go.addEventListener('click', async () => {
      go.disabled = cancel.disabled = true
      let r
      try { r = await post({ replace: true }) } catch { r = { status: 0, body: null } }
      if (r.body?.ok === true || r.status === 409) return poll()
      go.disabled = cancel.disabled = false
      err.textContent = t('pass.err.failed')
    })
    fresh(
      h('h1', { text: t('replace.title') }),
      h('p', { text: t('replace.what', { file: state.summary.output ?? '' }) }),
      h('p', { class: 'muted', text: t('replace.lead') }),
      h('div', { id: 'summary' }),
      h('div', { class: 'card' }, err, h('div', { class: 'actions' }, go, cancel)))
    shown = 'confirm'
    summaryCard(main.querySelector('#summary'), state.summary)
    main.focus()
  }

  function renderWorking() {
    if (shown === 'working') return
    fresh(h('div', { class: 'card', role: 'status' }, h('h1', { text: t('working.title') }), h('p', { class: 'muted', text: t('working.lead') })))
    shown = 'working'
  }

  function renderDone(state) {
    const parts = JSON.stringify(state)
    if (shown === 'done' && main.dataset.key === parts) return
    const many = Array.isArray(state.files)
    const steps = h('ol', { class: 'steps' })
    // With the key buttons on the page, their card says it.
    if (state.backupCommand && !state.keyActions) steps.append(h('li', {}, t(many ? 'done.step.backup.many' : 'done.step.backup'), h('code', { text: state.backupCommand })))
    steps.append(h('li', {}, t(many ? 'done.step.pair.many' : state.canPair ? 'done.step.pair.button' : 'done.step.pair'), ...(state.pairCommand && !state.canPair ? [h('code', { text: state.pairCommand })] : [])))
    steps.append(h('li', {}, many ? t('done.step.upload.many') : t('done.step.upload', { file: state.file }), h('a', { href: state.service.url, target: '_blank', rel: 'noopener noreferrer', text: state.service.name })))
    const named = (f) => h('code', { text: f.sizeBytes === null ? f.file : `${f.file} (${size(f.sizeBytes)})` })
    const videos = (many ? state.files : [state]).flatMap((f) => (f.video?.state === 'copied' ? [f.video] : []))
    if (videos.length) steps.append(h('li', {}, t(videos.length > 1 ? 'done.step.video.many' : 'done.step.video'), ...videos.flatMap((v, i) => [i ? ' ' : '', h('code', { text: v.file })])))
    const saved = many
      ? h('dl', { class: 'facts' }, h('dt', { text: t('done.many.files') }), h('dd', {}, h('ul', { class: 'summary' }, ...[...state.files, ...videos].map((f) => h('li', {}, named(f))))))
      : h('dl', { class: 'facts' }, h('dt', { text: t('done.file') }), h('dd', {}, named(state)), ...videos.flatMap((v) => [h('dt', { text: t('done.video') }), h('dd', {}, named(v))]))
    fresh(
      h('h1', { text: t(many ? 'done.many.title' : 'done.title') }),
      h('div', { class: 'card' }, saved, ...(many ? state.files : [state]).map((f) => videoTrouble(f, many))),
      h('div', { class: 'card' }, h('h2', { class: 'first', text: t('done.next') }), steps, (many ? state.files : [state]).every((f) => f.video?.state === 'none') ? h('p', { class: 'muted', text: t('done.video.none') }) : null),
      state.canPair ? h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', text: t('done.pair'), on: { click: () => post({ action: 'pair' }) } })) : null,
      keyOffer(state.keyActions, state.backupCommand === null))
    main.dataset.key = parts
    shown = 'done'
  }

  /** Why the preview video of a game is not beside its package, or null when there is nothing to say. */
  function videoTrouble({ file, video }, many) {
    if (video?.state !== 'refused' && video?.state !== 'failed') return null
    const why = (video.codes ?? []).map((code) => t(lang.ui[`done.video.why.${code}`] ? `done.video.why.${code}` : 'done.video.why.other'))
    return h('div', {}, h('p', { text: `${many ? `${file}: ` : ''}${t(`done.video.${video.state}`)}` }), why.length ? h('ul', { class: 'summary' }, ...why.map((text) => h('li', { text }))) : null)
  }

  // The key pages the person may go on to from a finished export; a choice continues on this page.
  function keyOffer(actions, backedUp) {
    if (!Array.isArray(actions) || !actions.length) return null
    const buttons = []
    const send = (action) => async () => {
      for (const b of buttons) b.disabled = true
      let r
      try { r = await post({ action }) } catch { r = null }
      if (r?.body?.ok !== true) for (const b of buttons) b.disabled = false
      poll()
    }
    for (const action of actions) buttons.push(h('button', { type: 'button', class: buttons.length || (backedUp && action === 'backup') ? '' : 'primary', id: `do-${action}`, text: t(`done.${action}`), on: { click: send(action) } }))
    buttons.push(h('button', { type: 'button', id: 'do-close', text: t('done.close'), on: { click: send('close') } }))
    return h('div', { class: 'card' },
      h('h2', { class: 'first', text: t('done.key.title') }),
      actions.includes('protect') ? h('p', { text: t('done.key.lead.protect') }) : null,
      h('p', { text: t(backedUp ? 'done.key.backed' : 'done.key.lead') }),
      h('div', { class: 'actions' }, ...buttons))
  }

  async function poll() {
    clearTimeout(timer)
    let r
    try { r = await api('/api/state') } catch { r = null }
    if (shown === 'finished') return
    if (!r) {
      if (++lost === 3 && shown !== 'done') fresh(h('div', { class: 'card error', role: 'alert', text: t('error.lost') }))
      timer = setTimeout(poll, POLL_MS)
      return
    }
    lost = 0
    if (r.status === 401 || !r.body) {
      fresh(h('div', { class: 'card error', role: 'alert', text: t('error.token') }))
      return
    }
    const state = r.body
    if (state.outcome) {
      if (state.final) {
        if (state.kind === 'scan') renderScan(state)
        else if (state.kind === 'done') renderDone(state)
        else if (state.kind === 'key') renderKey(state)
        else return finished(state)
        return
      }
      return finished(state)
    }
    const json = JSON.stringify(state)
    if (json !== lastJson || shown === null) {
      lastJson = json
      if (state.kind === 'scan') renderScan(state)
      else if (state.kind === 'passphrase') renderPassphrase(state)
      else if (state.kind === 'working') renderWorking()
      else if (state.kind === 'key') renderKey(state)
      else if (state.kind === 'confirm') renderConfirm(state)
      else renderDone(state)
    }
    timer = setTimeout(poll, POLL_MS)
  }

  async function init() {
    const wanted = /^zh(-(tw|hk|mo|hant)\b.*)?$/i.test(navigator.language || '') ? 'zh-TW' : 'en'
    try {
      lang = await (await fetch(`/assets/lang/${wanted}.json`, { cache: 'no-store', credentials: 'omit' })).json()
    } catch {
      // Without its text the page cannot say more than the words it came with, so they stay.
      return
    }
    document.documentElement.lang = lang.lang
    document.title = t('title.page')
    document.getElementById('footer').textContent = t('footer')
    await poll()
  }
  init()
})()
