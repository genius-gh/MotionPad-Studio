// The preview's page around a game: the game plays in a frame, and a bar above it, which is not in the
// picture, has the button that keeps the last seconds as the game's preview video. Until the person gets
// ready to record there is nothing here but the bar. Then the browser hands over this tab's own picture
// and sound, and record-worker.js cuts out the game's frame and remembers the last seconds. Neither the
// microphone nor the camera is ever asked for, and the page's own headers forbid both (server.js).
import { preferredLanguage } from './setup-frames.js'
import { WORDS } from './record-words.js'

const SAVE_ROUTE = '/__motionpad/video'
const WORKER = '/__motionpad/web/record-worker.js'
const SECONDS = { usual: 10, min: 5 }
const PICTURE = { width: 1280, height: 720 }
// No tile has this key, and it lies far from those that have one.
const KEEP_KEY = 'KeyK'
const LOOK_MS = 250
const CLEAR_MS = 300

const language = preferredLanguage(navigator.languages ?? [navigator.language])
const words = WORDS[language]
const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''))
const t = (name, vars) => fill(words[name], vars)

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (name === 'text') node.textContent = value
    else if (name === 'click') node.addEventListener('click', value)
    else if (value === true || value === false) node.toggleAttribute(name, value)
    else node.setAttribute(name, value)
  }
  node.append(...children.filter(Boolean))
  return node
}

const frame = document.getElementById('game')
const bar = document.getElementById('bar')
const canRecord = Boolean(navigator.mediaDevices?.getDisplayMedia && navigator.mediaDevices.setCaptureHandleConfig && window.MediaStreamTrackProcessor && window.VideoEncoder)

// --- the game ---------------------------------------------------------------------------------------

// The steps and the values of the last seconds, for the judge of the video: was this play?
let looks = []
let steps = []
const deliver = (type) => { try { frame.contentWindow.__mpDeliver(JSON.stringify({ t: type })) } catch { /* the game's page is not there */ } }
const onStep = () => { if (recording) steps.push(Date.now()) }

/** What a game's page needs of this one, whenever the frame has a new one. */
function meetGame() {
  const game = frame.contentWindow
  try {
    game.addEventListener('keydown', onKey)
    game.MotionPad?.on('down', onStep)
  } catch { return }
  giveKeys()
}

function look() {
  let value
  try { value = typeof frame.contentWindow.__probe === 'function' ? JSON.stringify(frame.contentWindow.__probe()) : undefined } catch { value = undefined }
  const now = Date.now()
  looks.push({ at: now, value })
  const old = now - (SECONDS.usual + 1) * 1000
  looks = looks.filter(l => l.at > old)
  steps = steps.filter(at => at > old)
}

/** { steps, changed } of the last `seconds`; a game that reports nothing is not said to stand still. */
function playedIn(seconds) {
  const from = Date.now() - seconds * 1000
  const seen = looks.filter(l => l.at >= from)
  return { steps: steps.filter(at => at >= from).length, changed: seen.every(l => l.value === undefined) || seen.some(l => l.value !== seen[0].value) }
}

/** The keys stand in for the mat, so they belong to the game whenever no dialog is open. */
const giveKeys = () => { if (!dialog) frame.contentWindow?.focus() }

function onKey(e) {
  if (e.code !== KEEP_KEY || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  e.preventDefault()
  press()
}

// --- the bar ----------------------------------------------------------------------------------------

const main = h('button', { type: 'button', id: 'main' })
const stop = h('button', { type: 'button', id: 'stop', text: t('off'), click: () => { turnOff(); giveKeys() } })
const hint = h('p', { class: 'hint', id: 'hint' })
const count = h('p', { class: 'hint count', id: 'count', role: 'status' })

let recording = null
let covered = 0

function draw(message) {
  main.hidden = !canRecord
  stop.hidden = !recording
  main.className = 'primary'
  main.textContent = recording ? t('keep', { n: SECONDS.usual }) : t('on')
  main.disabled = Boolean(recording) && covered < SECONDS.min
  hint.textContent = message ?? (!canRecord ? t('unsupported') : recording ? [t('keepHint'), recording.sound ? '' : t('noSound')].join(' ').trim() : t('onHint'))
  count.hidden = !recording
  const whole = Math.min(SECONDS.usual, Math.floor(covered))
  const said = whole < SECONDS.min ? t('soon', { n: whole, min: SECONDS.min }) : t('ready', { n: whole })
  if (count.textContent !== said) count.textContent = said
}

const press = () => { if (recording) keep(); else if (canRecord && !main.disabled) turnOn() }
main.addEventListener('click', press)

// --- recording --------------------------------------------------------------------------------------

/** Where the game stands in this tab, in parts of its width and height. */
function place() {
  const { x, y, width, height } = frame.getBoundingClientRect()
  return { x: x / innerWidth, y: y / innerHeight, width: width / innerWidth, height: height / innerHeight }
}

async function turnOn() {
  main.disabled = true
  hint.textContent = t('asking')
  // By its handle the tab that was chosen is known to be this one.
  const handle = crypto.randomUUID()
  navigator.mediaDevices.setCaptureHandleConfig({ handle, permittedOrigins: [location.origin] })
  const { width, height } = place()
  let stream
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      surfaceSwitching: 'exclude',
      // So large that the game in it has the size of the video.
      video: { width: { max: Math.ceil(PICTURE.width / width) }, height: { max: Math.ceil(PICTURE.height / height) }, frameRate: { max: 30 }, cursor: 'never' },
      // As the game makes it: what cleans up a voice would change the music.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
  } catch (error) {
    return off(error.name === 'NotAllowedError' ? t('denied') : t('failed', { why: error.message }))
  }
  const [picture] = stream.getVideoTracks()
  const [sound] = stream.getAudioTracks()
  const end = () => stream.getTracks().forEach(track => track.stop())
  if (picture.getCaptureHandle()?.handle !== handle) { end(); return off(t('otherTab')) }
  const worker = new Worker(WORKER, { type: 'module' })
  const streams = [picture, sound].map(track => (track ? new window.MediaStreamTrackProcessor({ track }).readable : null))
  recording = { worker, end, sound: Boolean(sound), looking: setInterval(look, LOOK_MS), took: null }
  worker.onmessage = ({ data }) => {
    if (data.covered !== undefined) { covered = data.covered; draw() }
    if (data.failed !== undefined) turnOff(t('failed', { why: data.failed }))
    if (data.taken && recording) { const { took } = recording; recording.took = null; took(data.taken) }
  }
  worker.onerror = (e) => turnOff(t('failed', { why: e.message }))
  picture.addEventListener('ended', () => turnOff())
  worker.postMessage({ ask: 'begin', picture: streams[0], sound: streams[1], place: place() }, streams.filter(Boolean))
  startSoon()
  draw()
  giveKeys()
}

/** What stood over the game has left the picture by then, and Chrome's own bar about the sharing has come. */
const startSoon = () => setTimeout(() => { if (!dialog) recording?.worker.postMessage({ ask: 'start' }) }, CLEAR_MS)

function off(message) {
  covered = 0
  draw(message)
  giveKeys()
}

function turnOff(message) {
  if (!recording) return
  const { worker, end, looking } = recording
  recording = null
  clearInterval(looking)
  worker.terminate()
  end()
  looks = []
  steps = []
  off(message)
}

const take = () => new Promise((ok) => { recording.took = ok; recording.worker.postMessage({ ask: 'take', seconds: SECONDS.usual }) })

// --- the video --------------------------------------------------------------------------------------

let dialog = null

/** Puts `children` in the dialog over the page, and opens it when it is not open. */
function show(...children) {
  if (!dialog) {
    dialog = h('dialog', { id: 'dialog' })
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); if (dialog.dataset.busy === undefined) close() })
    document.body.append(dialog)
    dialog.showModal()
  }
  delete dialog.dataset.busy
  dialog.replaceChildren(...children.filter(Boolean))
  dialog.setAttribute('aria-labelledby', 'heading')
}
const busy = (text, more) => {
  show(h('h1', { id: 'heading', role: 'status', text }), more && h('p', { class: 'soft', text: more }))
  dialog.dataset.busy = ''
}
const heading = (text, className = '') => h('h1', { id: 'heading', class: className, text })
const actions = (...buttons) => h('div', { class: 'actions' }, ...buttons)
const button = (id, text, click, className = '') => h('button', { type: 'button', id, text, click, class: className })
const list = (items) => h('ul', {}, ...items.map(text => h('li', { text })))

function close() {
  if (dialog.dataset.video) URL.revokeObjectURL(dialog.dataset.video)
  dialog.close()
  dialog.remove()
  dialog = null
  covered = 0
  draw()
  deliver('resume')
  giveKeys()
  startSoon()
}

/** The game waits while the person looks at its last seconds, as it does when an app is left. */
async function keep() {
  if (!recording || recording.took || dialog || covered < SECONDS.min) return
  const taking = take()
  const played = playedIn(SECONDS.usual)
  const taken = await taking
  deliver('pause')
  busy(t('making'), t('makingHint'))
  try {
    const { encodeVideo } = await import('./video-encode.js')
    const made = await encodeVideo(taken)
    if (made.noEncoder) return refuse([words.why.E_VIDEO_BROWSER])
    if (made.tooBig) return refuse([words.why.E_VIDEO_TOO_BIG])
    review(made, played)
  } catch (error) {
    refuse([error.message])
  }
}

function review(made, played) {
  const address = URL.createObjectURL(new Blob([made.mp4], { type: 'video/mp4' }))
  const video = h('video', { id: 'video', src: address, controls: true, loop: true, autoplay: true, playsinline: true })
  const sound = h('input', { type: 'checkbox', id: 'sound', checked: true })
  sound.addEventListener('change', () => { video.muted = !sound.checked })
  show(
    heading(t('look', { n: made.seconds })),
    video,
    made.sound ? h('label', { class: 'tick' }, sound, h('span', { text: t('sound') })) : h('p', { class: 'soft', text: t('silent') }),
    h('p', { class: 'soft', text: t('middle') }),
    actions(
      button('use', t('use'), () => save(made.sound && !sound.checked ? withoutSound(made) : made.mp4, played), 'primary'),
      button('again', t('again'), close)))
  dialog.dataset.video = address
  document.getElementById('use').focus()
}

/** The same pictures in a file that has no sound. */
async function withoutSound({ mp4, seconds }) {
  const { readMp4, writeMp4, VIDEO_RULES } = await import('./video-mp4.js')
  const { width, height, config, samples } = readMp4(mp4).tracks.find(track => track.kind === 'vide')
  return writeMp4({ picture: { width, height, framesPerSecond: VIDEO_RULES.framesPerSecond, config, samples: samples.map(({ at, size, key }) => ({ data: mp4.subarray(at, at + size), key })) }, seconds })
}

async function save(video, played) {
  document.getElementById('video')?.pause()
  busy(t('checking'))
  let answer
  try {
    const response = await fetch(`${SAVE_ROUTE}?steps=${played.steps}&changed=${Number(played.changed)}`, { method: 'POST', headers: { 'Content-Type': 'video/mp4' }, body: await video, cache: 'no-store' })
    if (!response.ok) {
      const { why, code = response.status, name } = await response.json().catch(() => ({}))
      return unsaved(fill(words.trouble[why] ?? words.trouble.other, { code, name }), () => save(video, played))
    }
    answer = await response.json()
  } catch {
    return unsaved(t('lost'), () => save(video, played))
  }
  // A finding this page has no words for is said as Studio says it to an agent.
  const say = ({ code, message }) => words.why[code] ?? message
  if (!answer.kept) return refuse(answer.findings.filter(f => f.severity === 'error').map(say))
  const { seconds, width, height, bytes, sound } = answer.facts
  const notes = answer.findings.map(say)
  show(
    heading(t('saved'), 'good'),
    h('p', {}, `${t('savedFile')} `, h('code', { text: answer.file })),
    h('p', { class: 'soft', text: t('facts', { s: seconds, w: width, h: height, mb: (bytes / 1024 / 1024).toFixed(2), sound: t(sound ? 'withSound' : 'withoutSound') }) }),
    notes.length ? h('p', { text: t('notice') }) : null,
    notes.length ? list(notes) : null,
    answer.before ? h('p', { class: 'soft', text: t('before', { file: answer.before }) }) : null,
    h('p', { text: t('next') }),
    actions(button('done', t('done'), close, 'primary')))
  document.getElementById('done').focus()
}

/** Nothing is wrong with the video, so the person can save it once more as soon as the trouble is over. */
function unsaved(why, retry) {
  show(heading(t('unsaved'), 'bad'), h('p', { role: 'alert', text: why }), h('p', { class: 'soft', text: t('waits') }), actions(button('retry', t('retry'), retry, 'primary'), button('again', t('again'), close)))
  document.getElementById('retry').focus()
}

function refuse(reasons) {
  show(heading(t('refused'), 'bad'), list(reasons), h('p', { class: 'soft', text: t('kept') }), actions(button('again', t('again'), close, 'primary')))
  document.getElementById('again').focus()
}

// --- the start --------------------------------------------------------------------------------------

document.documentElement.lang = { 'zh-Hant': 'zh-TW', 'zh-Hans': 'zh-CN' }[language] ?? language
document.title = t('title')
frame.title = t('game')
bar.setAttribute('aria-label', t('bar'))
bar.replaceChildren(main, stop, count, hint)
draw()
window.addEventListener('keydown', onKey)
// Not while somebody goes through the bar with the Tab key.
window.addEventListener('focus', () => { if (document.activeElement === document.body) giveKeys() })
document.addEventListener('pointerup', () => setTimeout(giveKeys))
frame.addEventListener('load', meetGame)
// The game can move without another size, when the bar above it takes one more line.
const moved = new ResizeObserver(() => recording?.worker.postMessage({ ask: 'place', place: place() }))
for (const node of [frame, bar, document.documentElement]) moved.observe(node)
frame.src = frame.dataset.entry + location.search
