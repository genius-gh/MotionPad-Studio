// Takes a copy of the sound a game sends to a speaker while its video is recorded. The game's own path
// is left as it is: whatever is connected to a context's destination is connected to a second node
// too, and what an audio or video element plays is taken from its stream. The copy is made on the
// audio thread, so a page that stalls loses none of it, and each piece carries the computer's time.
// This is not the sound check (session-recorder.js), which has to prove that it holds every sample.

/** Where the page fetches the worklet: the game's security policy takes no script but from its own origin. */
export const TAP_ROUTE = '__motionpad/video-tap.js'

export const TAP_WORKLET = `registerProcessor('mpstudio-video-tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.start() }
  start() { this.left = new Float32Array(1024); this.right = new Float32Array(1024); this.n = 0 }
  process([input]) {
    const size = input[0] ? input[0].length : 128
    if (this.n === 0) { this.frame = currentFrame; this.wall = Date.now() }
    if (input[0]) { this.left.set(input[0], this.n); this.right.set(input[1] || input[0], this.n) }
    this.n += size
    if (this.n + size > 1024) { this.port.postMessage({ frame: this.frame, wall: this.wall, left: this.left.subarray(0, this.n), right: this.right.subarray(0, this.n) }); this.start() }
    return true
  }
})
`

// What an element plays comes through its stream this much later than what a context plays: 23 to 47 ms
// were measured on macOS, Windows and Linux.
const STREAM_LAG_MS = 33

/** The init script. window.__mpsgTap.start() begins to keep the sound; stop() ends it and says how many texts take() has. */
export const tapScript = `(() => {
  const { AudioContext, AudioDestinationNode, AudioNode, AudioWorkletNode, GainNode, HTMLMediaElement, Map, MediaStream, MediaStreamAudioSourceNode, WeakSet } = window
  if (!AudioWorkletNode || window !== window.top) return
  const { connect, disconnect } = AudioNode.prototype
  const stereo = { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' }
  const taps = new Map()
  let on = false
  // The node that takes what a context sends to its speaker, mixed as the speaker mixes it.
  const tapOf = (ctx) => {
    let tap = taps.get(ctx)
    if (tap) return tap
    tap = { rate: ctx.sampleRate, bus: new GainNode(ctx, stereo), kept: [], late: 0 }
    taps.set(ctx, tap)
    ctx.audioWorklet.addModule('/${TAP_ROUTE}').then(() => {
      tap.node = new AudioWorkletNode(ctx, 'mpstudio-video-tap', stereo)
      tap.node.port.onmessage = ({ data }) => { if (on) tap.kept.push(data) }
      connect.call(tap.bus, tap.node)
    }).catch((error) => { tap.error = String(error && error.message || error) })
    return tap
  }
  const isSpeaker = (node) => node instanceof AudioDestinationNode && node.context instanceof AudioContext
  AudioNode.prototype.connect = function (to, ...rest) {
    const next = connect.call(this, to, ...rest)
    if (isSpeaker(to)) connect.call(this, tapOf(to.context).bus, ...rest)
    return next
  }
  AudioNode.prototype.disconnect = function (...args) {
    if (isSpeaker(args[0])) { try { disconnect.call(this, tapOf(args[0].context).bus, ...args.slice(1)) } catch {} }
    return disconnect.apply(this, args)
  }
  // An element that a context plays is heard there.
  const inContext = new WeakSet()
  const heard = new WeakSet()
  const ofElement = AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource = function (element) { const node = ofElement.call(this, element); inContext.add(element); return node }
  let own = null
  const hear = (element) => {
    if (heard.has(element) || inContext.has(element)) return
    heard.add(element)
    const stream = element.captureStream()
    // The track ends whenever the element does, and the next time it plays there is a new one.
    const take = (track) => {
      if (track.kind !== 'audio') return
      if (!own) { own = new AudioContext({ sampleRate: 48000 }); tapOf(own).late = ${STREAM_LAG_MS} }
      const gain = () => (element.muted || inContext.has(element) ? 0 : element.volume)
      const level = new GainNode(own, { gain: gain() })
      element.addEventListener('volumechange', () => { level.gain.value = gain() })
      connect.call(new MediaStreamAudioSourceNode(own, { mediaStream: new MediaStream([track]) }), level)
      connect.call(level, tapOf(own).bus)
    }
    stream.addEventListener('addtrack', (e) => take(e.track))
    stream.getTracks().forEach(take)
  }
  const { play } = HTMLMediaElement.prototype
  HTMLMediaElement.prototype.play = function () { try { hear(this) } catch {} return play.call(this) }
  document.addEventListener('play', (e) => { try { hear(e.target) } catch {} }, true)

  const texts = []
  window.__mpsgTap = {
    start() { for (const tap of taps.values()) tap.kept = []; on = true },
    stop() {
      on = false
      for (const { rate, kept, late, error } of taps.values()) {
        // In parts: the browser's own messages to Studio must not get too long.
        for (let i = 0; i < Math.max(1, kept.length); i += 256) {
          const part = kept.slice(i, i + 256)
          const frames = part.reduce((n, p) => n + p.left.length, 0)
          const pcm = new Int16Array(frames * 2)
          let at = 0
          for (const { left, right } of part) for (let k = 0; k < left.length; k++) { pcm[at++] = Math.max(-1, Math.min(1, left[k])) * 32767; pcm[at++] = Math.max(-1, Math.min(1, right[k])) * 32767 }
          const bytes = new Uint8Array(pcm.buffer)
          let text = ''
          for (let k = 0; k < bytes.length; k += 8192) text += String.fromCharCode(...bytes.subarray(k, k + 8192))
          texts.push({ context: rate + ':' + [...taps.values()].findIndex(t => t.kept === kept), rate, error, pieces: part.map(p => [p.frame, p.wall - late, p.left.length]), pcm: btoa(text) })
        }
      }
      return texts.length
    },
    take: (i) => texts[i],
  }
})()`

/** Pieces further from their place than this do not go on from the ones before: the context stood still, or the computer was too busy. */
const APART_MS = 100

/**
 * Where the pieces of one context belong. pieces: [[frame, wall, length]] in order, `wall` the
 * computer's time in ms when the first of its samples was made. Returns the stretches that go on without a
 * gap, [{ from, to (pieces), at (ms of the first sample) }]. The time of a stretch is the middle of
 * what its pieces say, since a system makes several of them at once.
 */
export function stretchesOf(pieces, rate) {
  const list = []
  let current = null
  const middle = (values) => [...values].sort((a, b) => a - b)[values.length >> 1]
  pieces.forEach(([frame, wall, length], i) => {
    const offset = wall - (frame / rate) * 1000
    if (!current || frame !== current.next || Math.abs(offset - middle(current.offsets.slice(-9))) > APART_MS) {
      current = { from: i, offsets: [], first: frame }
      list.push(current)
    }
    current.offsets.push(offset)
    current.to = i + 1
    current.next = frame + length
  })
  return list.map(({ from, to, offsets, first }) => ({ from, to, at: middle(offsets) + (first / rate) * 1000 }))
}
