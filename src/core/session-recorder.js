// The whole-session sound check: a page script that keeps a copy of everything a page sends to a
// speaker, and judges it. Two methods stand side by side, and a context's sampleRate says which hears it.
//
// A context at 48000 gets the recorder. What the game connects to a sink (the context's destination, or
// a MediaStream destination) goes through one node that mixes it as the sink does, and beside that hangs
// a line of analysers, each a little further back in time. An analyser holds the last samples it was
// given, unchanged; together they hold the last seconds of the sink. The page only has to come by and
// read before those seconds are over, so a page that stalls loses nothing, and a sound is held from its
// first sample: there is nothing to load or to wait for. What an analyser holds stays readable after its
// context is suspended or closed, so close, suspend and resume stay the browser's own and end the sound
// when a phone would.
//
// Every read begins inside what is already kept, and the two must be equal sample for sample. A read
// that does not fit makes the recording an error, never a pass. So does one that comes too late, unless
// the sink got nothing but zeros in the meantime: the audio thread also counts the samples that are
// not 0, and that number is held as far back as the sound is. At the end the recording must hold as many
// of them as were counted: whatever else goes wrong with it, sound that is missing is an error.
//
// A context at any other rate gets the tap: a script node in the path of the sound. It runs on the page's
// own thread, so a busy computer makes it lose blocks, and it changes the rate itself, which adds
// high-frequency sound: it refuses clean games. It stays, and stays as it is, because a browser changes
// the rate on the way to the speaker too, and what that does to a sound the recorder does not hear.
import { AUDIO_PARAMS, measureAudio } from './audio-measure.js'

export const RECORDER = Object.freeze({
  // The most samples an analyser gives back at once.
  window: 32768,
  // Samples a read shares with what is kept, at least.
  overlap: 2048,
  // Analysers in the line, and samples between two of them: the last 8 s.
  taps: 16,
  step: 24000,
  pollMs: 200,
  // Blocks a read may end after the clock, and before it.
  ahead: 4,
  behind: 64,
  // Reads that do not fit, one after the other, before it is an error.
  tries: 8,
  // The recording is judged at its end and at the last whole number of these before it.
  endFrames: 4096,
})

/**
 * A sound whose loudest sample is no further from 0 than this (54 dB under full scale) counts as not
 * heard. Not 0: an exponential ramp cannot start or end there, so games keep notes that wait or are over
 * running at a gain of 0.001 or less. It says only whether there was a sound, never whether one passes.
 */
export const HEARD_ABOVE = 0.002

/**
 * What both methods use of the browser, taken before the page runs: a game may have a function called
 * scheduler or a class called DelayNode, and inside a page script the game's own would be meant.
 */
export const TAKEN = Object.freeze(['AnalyserNode', 'AudioDestinationNode', 'AudioNode', 'BaseAudioContext', 'ChannelSplitterNode', 'DelayNode', 'Float32Array', 'Float64Array', 'GainNode', 'HTMLMediaElement', 'IIRFilterNode', 'Map', 'Math', 'MediaStream', 'MediaStreamAudioDestinationNode', 'Number', 'Object', 'OfflineAudioContext', 'String', 'Uint32Array', 'WaveShaperNode', 'scheduler'])

/**
 * The frame `read`, the newest samples of a sink, ends at: the one that makes it go on from `kept`,
 * as many samples ending at frame `at`, or -1 when none does. The context's clock says about where:
 * `end`. In whole blocks it can be later, up to `ahead` of them, when the audio thread went on during
 * the read; or earlier, up to `behind`, because the clock also counts a block the browser did not
 * run, in which no source went on either.
 */
export function endOf(read, kept, at, end, { block, ahead, behind }) {
  const n = read.length
  const fits = (last) => {
    const next = at - (last - n)
    if (next <= 0 || next > n) return false
    for (let k = 1; k <= next; k++) {
      const a = kept[n - k]
      const b = read[next - k]
      // NaN equals itself here.
      if (a !== b && (a === a || b === b)) return false
    }
    return true
  }
  for (let i = 0; i <= ahead; i++) if (fits(end + i * block)) return end + i * block
  for (let i = 1; i <= behind; i++) if (fits(end - i * block)) return end - i * block
  return -1
}

/** Of several answers about one sound the one that counts: the first over the limit, or else the loudest. */
export function worstOf(answers) {
  const level = (r) => r.ratioDb ?? -Infinity
  return answers.find(r => !r.ok) ?? answers.reduce((a, b) => level(b) > level(a) ? b : a)
}

// The tap, and the measure of what it kept. This is how sound at another rate has always been heard and
// judged, side effects included; whoever changes it has to show that nothing it refused passes now.
const tapScript = (maxSeconds) => `(() => {
  const send = window.__mpsgSound
  const tell = (what) => { try { send(what) } catch {} }
  const top = window === window.top
  if (top) tell('page')
  const taps = []
  const connect = AudioNode.prototype.connect
  const disconnect = AudioNode.prototype.disconnect
  const isDestination = (node) => isSpeaker(node) && isTapped(node.context)
  const tapFor = (ctx, destination) => {
    let tap = taps.find(t => t.ctx === ctx)
    if (tap) return tap
    tell(top ? 'sound' : 'frame')
    const node = ctx.createScriptProcessor(4096, 2, 2)
    const maxFrames = ctx.sampleRate * ${Number(maxSeconds)}
    tap = { ctx, node, left: [], right: [], frames: 0, cut: false }
    node.onaudioprocess = (e) => {
      const l = e.inputBuffer.getChannelData(0)
      const r = e.inputBuffer.getChannelData(1)
      if (tap.frames < maxFrames) { tap.left.push(l.slice()); tap.right.push(r.slice()); tap.frames += l.length }
      else if (!tap.cut) { tap.cut = true; tell('cut') }
      e.outputBuffer.getChannelData(0).set(l)
      e.outputBuffer.getChannelData(1).set(r)
    }
    connect.call(node, destination)
    taps.push(tap)
    return tap
  }
  // A MediaStream leads to a speaker as well, through an element or another context. The tap hears one
  // beside its path: it takes this for a context, whose sound goes nowhere.
  const isTappedStream = (node) => isStream(node) && isTapped(node.context)
  const besides = new Map()
  const tapBeside = (sink) => {
    const ctx = sink.context
    if (!besides.has(sink)) {
      const nowhere = new GainNode(ctx, { gain: 0 })
      connect.call(nowhere, speakerOf.call(ctx))
      besides.set(sink, { sampleRate: ctx.sampleRate, nowhere, createScriptProcessor: (...args) => ctx.createScriptProcessor(...args) })
    }
    const beside = besides.get(sink)
    return tapFor(beside, beside.nowhere)
  }
  AudioNode.prototype.connect = function (destination, ...rest) {
    if (isDestination(destination) && !taps.some(t => t.node === this)) {
      connect.call(this, tapFor(destination.context, destination).node, ...rest)
      return destination
    }
    if (isTappedStream(destination)) connect.call(this, tapBeside(destination).node, ...rest)
    return connect.call(this, destination, ...rest)
  }
  AudioNode.prototype.disconnect = function (destination, ...rest) {
    if (isDestination(destination)) return disconnect.call(this, tapFor(destination.context, destination).node, ...rest)
    if (isTappedStream(destination)) disconnect.call(this, tapBeside(destination).node, ...rest)
    return disconnect.call(this, destination, ...rest)
  }
  // The context made here to change a rate is tapped as well: that delays the sound that is judged and
  // cuts its end, and the loop comes to that tap too and judges the sound once more as it heard it.
  return async () => {
    const out = [];
    for (const tap of taps) {
      const n = tap.frames;
      if (!n) continue;
      const flat = (chunks) => { const a = new Float32Array(n); let at = 0; for (const c of chunks) { a.set(c, at); at += c.length } return a };
      let channels = [flat(tap.left), flat(tap.right)];
      const silent = isSilent(channels);
      const rate = tap.ctx.sampleRate;
      const sound = converting.get(tap.ctx) ?? tap;
      try {
        if (rate !== params.sampleRate) {
          const off = new OfflineAudioContext(2, Math.ceil(n * params.sampleRate / rate), params.sampleRate);
          converting.set(off, tap);
          const buffer = off.createBuffer(2, n, rate);
          buffer.copyToChannel(channels[0], 0);
          buffer.copyToChannel(channels[1], 1);
          const source = off.createBufferSource();
          source.buffer = buffer;
          source.connect(speakerOf.call(off));
          source.start();
          const done = await off.startRendering();
          channels = [done.getChannelData(0), done.getChannelData(1)];
        }
        const r = measureAudio(channels, params);
        out.push({ sound, ok: r.ok, ratioDb: r.ratioDb, worstHz: r.worstHz, seconds: n / rate, silent });
      } catch (e) {
        out.push({ sound, ok: false, error: String(e && e.message || e) });
      }
    }
    return taps.flatMap((tap) => {
      const answers = out.filter(r => r.sound === tap);
      if (!answers.length) return [];
      const { sound, ...answer } = worstOf(answers);
      return [{ ...answer, rate: tap.ctx.sampleRate }];
    });
  }
})()`

// The recorder. stop(): every recording ends now; judge(): one entry per sink that ran, in the order the
// game first used them; renders(): whether the game rendered offline here.
const recorderScript = (maxSeconds) => `(() => {
  const SETTINGS = ${JSON.stringify(RECORDER)}
  const RATE = params.sampleRate
  const MAX_FRAMES = RATE * ${Number(maxSeconds)}
  const STEP_SECONDS = SETTINGS.step / RATE
  const REACH = (SETTINGS.taps - 1) * SETTINGS.step + SETTINGS.window - SETTINGS.overlap
  ${endOf.toString()}
  const send = window.__mpsgSound
  const tell = (what) => { try { send(what) } catch {} }
  const { connect, disconnect } = AudioNode.prototype
  const isSink = (node) => (isSpeaker(node) || isStream(node)) && !isTapped(node.context)
  const rows = []
  const frameOf = (row) => Math.round(row.ctx.currentTime * RATE)
  const keep = (strand, part) => { strand.parts.push(part); strand.frames += part.length }
  const tenths = (x) => Math.round(x * 10) / 10

  // Reads one channel of a sink up to now, the oldest missing samples first. Frames are counted as
  // the samples are, so by the clock less the blocks it counted and the browser did not run.
  const follow = (row, strand) => {
    const { window: size, step, overlap, tries } = SETTINGS
    const last = SETTINGS.taps - 1
    for (let failed = 0; failed < tries;) {
      const missing = frameOf(row) - strand.unrun - strand.at
      if (missing <= 0) return
      let tap = 0
      while (tap < last && tap * step + size - overlap < missing) tap++
      const late = tap * step + size - overlap < missing
      const read = strand.spare
      const clock = frameOf(row) - strand.unrun - tap * step
      // Asked for here: an analyser this wide from the start takes twice the memory.
      strand.taps[tap].fftSize = size
      strand.taps[tap].getFloatTimeDomainData(read)
      if (late && !silentUpTo(row)) {
        row.error = 'the page did not answer for ' + tenths(missing / RATE) + ' s while its sound went on, and at most ' + tenths(REACH / RATE) + ' s can be made up for'
        return
      }
      const end = late ? clock : endOf(read, strand.kept, strand.at, clock, row)
      if (end < 0) { failed++; continue }
      failed = 0
      if (end < clock) strand.unrun += clock - end
      if (late) {
        keep(strand, new Float32Array(Math.max(0, end - size - strand.at)))
        keep(strand, read.slice())
      } else if (end > strand.at) keep(strand, read.slice(size - (end - strand.at)))
      strand.at = end
      strand.spare = strand.kept
      strand.kept = read
      if (tap === 0) return
    }
    row.error = 'the recording has a gap'
  }

  // The number of samples that were not 0, halves for one of two channels, at the frame an analyser
  // of it begins or ends with.
  const countAt = (analyser, size, index) => {
    const read = new Float32Array(size)
    analyser.fftSize = size
    analyser.getFloatTimeDomainData(read)
    return read[index]
  }
  // Whether every sample was 0 from the last read on up to the oldest one still held. Asked after that
  // one is read, so the count is of a frame inside that read or later. Above 2 ** 23 a half is lost.
  const silentUpTo = (row) => row.counted < 2 ** 23 && countAt(row.countLate, SETTINGS.window, 0) - row.counted < 0.25

  const poll = (row) => {
    if (row.offline || row.error || row.done) return
    try {
      const closed = row.ctx.state === 'closed'
      // Before the samples are read, so that no sample is counted here that is not kept.
      const counted = countAt(row.count, 32, 31)
      const from = row.strands.map(strand => strand.at)
      for (const strand of row.strands) follow(row, strand)
      row.played = counted
      if (row.strands.every((strand, c) => strand.at > from[c])) row.counted = counted
      if (row.strands[0].frames > MAX_FRAMES) { row.done = true; tell('cut') }
      if (closed) row.done = true
    } catch (e) { row.error = 'the recorder failed: ' + (e && e.message || e) }
    if (row.done || row.error) for (const strand of row.strands) strand.taps = null
  }
  // Not setInterval: a game that starts over by clearing every timer there is would clear this one too.
  const watch = (row) => {
    poll(row)
    // Refused when the page goes away.
    if (!row.error && !row.done) scheduler.postTask(() => watch(row), { delay: SETTINGS.pollMs, priority: 'user-blocking' }).catch(() => {})
  }
  const listen = (row, bus) => {
    const { ctx } = row
    row.block = ctx.renderQuantumSize ?? 128
    row.ahead = SETTINGS.ahead
    row.behind = SETTINGS.behind
    // Nodes that lead nowhere are not always run; behind a gain of 0 they are, and add nothing.
    const hold = new GainNode(ctx, { gain: 0 })
    connect.call(hold, speakerOf.call(ctx))
    // Left is what 'discrete' takes of a stereo sound. The splitter is for right alone: with both
    // its outputs in use, Chrome leaves the first block out of one of them.
    const right = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
    connect.call(bus, right)
    const mono = { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'discrete' }
    const at = frameOf(row)
    row.strands.forEach((strand, c) => {
      Object.assign(strand, { taps: [], at, unrun: 0, kept: new Float32Array(SETTINGS.window), spare: new Float32Array(SETTINGS.window) })
      let from = c ? right : bus
      for (let k = 0; k < SETTINGS.taps; k++) {
        if (k > 0) {
          const delay = new DelayNode(ctx, { ...mono, maxDelayTime: STEP_SECONDS, delayTime: STEP_SECONDS })
          connect.call(from, delay, from === right ? 1 : 0)
          from = delay
        }
        const tap = new AnalyserNode(ctx, mono)
        connect.call(from, tap, from === right ? 1 : 0)
        connect.call(tap, hold)
        strand.taps.push(tap)
      }
    })
    // Counts the samples that are not 0: a gain takes the faintest of them past 1, where the curve ends,
    // and the filter adds up. The curve is not 0 in the middle, or the browser would stop the sum while
    // the sound is silent; what that adds stays far under a half.
    const loud = new GainNode(ctx, { gain: 1e38 })
    const one = new WaveShaperNode(ctx, { curve: [1, 1e-30, 1] })
    const sum = new IIRFilterNode(ctx, { channelCount: 1, channelCountMode: 'explicit', feedforward: [1], feedback: [1, -1] })
    const back = (SETTINGS.taps - 1) * STEP_SECONDS
    const late = new DelayNode(ctx, { ...mono, maxDelayTime: back, delayTime: back })
    row.count = new AnalyserNode(ctx, mono)
    row.countLate = new AnalyserNode(ctx, mono)
    // The count at the last read of both channels, and at the last try.
    row.counted = row.played = 0
    for (const [a, b] of [[bus, loud], [loud, one], [one, sum], [sum, row.count], [row.count, hold], [sum, late], [late, row.countLate], [row.countLate, hold]]) connect.call(a, b)
    watch(row)
  }
  // An offline render waits until each block is taken, so a script node loses nothing there.
  const listenOffline = (row, bus) => {
    row.offline = true
    row.node = row.ctx.createScriptProcessor(SETTINGS.endFrames, 2, 2)
    row.node.onaudioprocess = ({ inputBuffer }) => {
      if (row.done) return
      if (row.strands[0].frames >= MAX_FRAMES) { row.done = true; tell('cut'); return }
      row.strands.forEach((strand, c) => keep(strand, inputBuffer.getChannelData(c).slice()))
    }
    connect.call(bus, row.node)
    connect.call(row.node, row.sink)
  }
  // A sink mixes what reaches it by three settings of its own, a speaker then mixes that to the channels
  // it has, and only what comes out is cut at 1. So the sound of a game goes to its sink through a node
  // with the settings of the sink, and on to the bus through the second mix; the bus itself stays
  // stereo, where a phone plays one channel on both sides.
  const mixing = ['channelCount', 'channelCountMode', 'channelInterpretation'].map(name => [name, Object.getOwnPropertyDescriptor(AudioNode.prototype, name)])
  const mixAsSink = ({ sink, mix, out }) => {
    for (const [, { get, set }] of mixing) set.call(mix, get.call(sink))
    const channelCount = mixing[0][1]
    channelCount.set.call(out, channelCount.get.call(sink))
  }
  for (const [name, own] of mixing) {
    Object.defineProperty(AudioNode.prototype, name, { ...own, set(value) {
      own.set.call(this, value)
      const row = rows.find(row => row.sink === this)
      if (row?.mix) mixAsSink(row)
    } })
  }
  // The audio tracks that an audio or video element of the game was given. By track, since a game may put
  // the track of a MediaStream destination into a stream of its own, and by a stream's tracks at the end
  // too, since one can be added later.
  const { getAudioTracks } = MediaStream.prototype
  const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject')
  const given = [], played = []
  const lookAtGiven = () => { for (const stream of given) played.push(...getAudioTracks.call(stream).filter(track => !played.includes(track))) }
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { ...source, set(value) {
    source.set.call(this, value)
    if (!has(getAudioTracks)(value)) return
    given.push(value)
    lookAtGiven()
    if (window !== window.top && getAudioTracks.call(value).length) tell('frame')
  } })
  // A track that is no sink's own may be a clone of any.
  const isPlayedByElement = (row) => isStream(row.sink) && played.some(track => row.tracks.includes(track) || !rows.some(other => other.tracks.includes(track)))
  const rowFor = (sink) => {
    const known = rows.find(row => row.sink === sink)
    if (known) return known
    const ctx = sink.context
    const row = { sink, ctx, strands: [{ parts: [], frames: 0 }, { parts: [], frames: 0 }], tracks: isStream(sink) ? getAudioTracks.call(streamOf.call(sink)) : [], offline: false, done: false, error: null, mix: null }
    rows.push(row)
    tell(window === window.top ? 'sound' : 'frame')
    try {
      const mix = new GainNode(ctx)
      const [out, bus] = [0, 1].map(() => new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' }))
      mixAsSink({ sink, mix, out })
      connect.call(mix, out)
      connect.call(out, bus)
      if ('startRendering' in ctx) listenOffline(row, bus)
      else listen(row, bus)
      connect.call(mix, sink)
      Object.assign(row, { mix, out })
    } catch (e) { row.error = 'the recorder could not be set up: ' + (e && e.message || e) }
    return row
  }
  // After a connection the game has the sink back, as it would without the recorder.
  AudioNode.prototype.connect = function (...args) {
    const [sink] = args
    if (!isSink(sink)) return connect.apply(this, args)
    args[0] = rowFor(sink).mix ?? sink
    connect.apply(this, args)
    return sink
  }
  AudioNode.prototype.disconnect = function (...args) {
    if (args.length && isSink(args[0])) args[0] = rowFor(args[0]).mix ?? args[0]
    return disconnect.apply(this, args)
  }
  // Why the recording of a sink cannot be judged, if so. The measure would call a sound with NaN in it
  // under the limit: every comparison with NaN is false.
  const problemOf = (row) => {
    if (row.error) return row.error
    if (isPlayedByElement(row) && row.sink.channelCount > 2) return 'an audio or video element plays a MediaStream of more than two channels, and the browser cuts each of them by itself: give the MediaStream destination two channels'
    let held = 0
    for (const strand of row.strands) for (const part of strand.parts) for (let i = 0; i < part.length; i++) {
      if (!Number.isFinite(part[i])) return 'the game played samples that are not finite numbers (NaN or Infinity)'
      if (part[i] !== 0) held += 0.5
    }
    // The audio thread may be a few blocks ahead of the last read.
    if (!row.offline && !(row.played - held <= (row.ahead + 1) * row.block)) return 'the recorder does not hold all the sound that was played'
  }
  // The browser cuts what is over 1 on the way to a speaker, and the cut makes new sound. It does so to a
  // MediaStream that an element plays, before the element's own volume. Another context gets the stream
  // whole, as the game gets a render offline, and may still turn it down.
  const cut = (channels) => channels.map(all => all.map(x => x > 1 ? 1 : x < -1 ? -1 : x))
  const asHeard = (row, channels) => isSpeaker(row.sink) && !row.offline ? [cut(channels)] : isPlayedByElement(row) ? [channels, cut(channels)] : [channels]
  const joined = (strand, frames) => {
    const all = new Float32Array(frames)
    let at = 0
    for (const part of strand.parts) {
      if (at >= frames) break
      all.set(part.subarray(0, frames - at), at)
      at += part.length
    }
    return all
  }
  // Both channels of each end where both go, since they are read one after the other and a channel
  // filled up with 0 would end in a step.
  const stop = () => { lookAtGiven(); for (const row of rows) { poll(row); row.done = true; row.frames = Math.min(row.strands[0].frames, row.strands[1].frames) } }
  const judge = () => rows.flatMap((row) => {
    const error = problemOf(row)
    if (error) return [{ ok: false, error, rate: RATE }]
    const { frames } = row
    if (!frames) return []
    try {
      const channels = row.strands.map(strand => joined(strand, frames))
      // Once more without the last part of a block: where the session happens to end, or a game
      // closes its context, loud music in the last moment does not excuse what came before it.
      const blocks = frames - frames % SETTINGS.endFrames
      const ends = blocks > 0 && blocks < frames ? [frames, blocks] : [frames]
      const r = worstOf(asHeard(row, channels).flatMap(heard => ends.map(end => measureAudio(heard.map(c => c.subarray(0, end)), params))))
      return [{ ok: r.ok, ratioDb: r.ratioDb, worstHz: r.worstHz, seconds: frames / RATE, silent: isSilent(channels), rate: RATE }]
    } catch (e) { return [{ ok: false, error: String(e && e.message || e), rate: RATE }] }
  })
  return { stop, judge, renders: () => rows.some(row => row.offline) }
})()`

/**
 * The init script of the session run, for the page and every frame of it. What check.js has to know
 * at once goes to __mpsgSound ('page', 'sound', 'frame', 'cut'): the page may be gone by the end.
 * window.__mpSession.measure() ends the recordings and answers for every sound:
 * { ok, ratioDb, worstHz, seconds, silent, rate } or { ok: false, error, rate }.
 */
export const soundScript = (maxSeconds, measure = measureAudio) => `(() => {
  const { ${TAKEN.join(', ')} } = window
  if (!AudioNode || !AudioDestinationNode) return
  const params = ${JSON.stringify(AUDIO_PARAMS)}
  const measureAudio = ${measure.toString()}
  const worstOf = ${worstOf.toString()}
  const isSilent = (channels) => channels.every(c => c.every(x => Math.abs(x) <= ${HEARD_ABOVE}))
  // The contexts the tap's measure makes to change a rate, and the tap each is for.
  const converting = new Map()
  const isTapped = (ctx) => ctx.sampleRate !== params.sampleRate || converting.has(ctx)
  // What a node is, and which one is a context's speaker, by the browser's own getters: a page can put a node
  // of its own in the place of ctx.destination, and instanceof says no to a node that was made in another frame.
  const getter = (proto, name) => Object.getOwnPropertyDescriptor(proto, name).get
  const has = (get) => (node) => { try { get.call(node); return true } catch { return false } }
  const isSpeaker = has(getter(AudioDestinationNode.prototype, 'maxChannelCount'))
  const streamOf = getter(MediaStreamAudioDestinationNode.prototype, 'stream')
  const isStream = has(streamOf)
  const speakerOf = getter(BaseAudioContext.prototype, 'destination')
  const measureTaps = ${tapScript(maxSeconds)}
  const recorder = ${recorderScript(maxSeconds)}
  // A sound rendered at 48000 comes back to the game whole. A tap would have cut it, so a context at
  // another rate that plays it is one the tap has never judged, and what it lets pass there is not known.
  const unknown = 'the game also renders sound offline at 48000, and how that sounds in a context at another rate is not measured'
  window.__mpSession = { measure: async () => {
    recorder.stop()
    const tapped = (await measureTaps()).map(r => r.ok && recorder.renders() ? { ok: false, error: unknown, rate: r.rate } : r)
    return [...tapped, ...recorder.judge()]
  } }
})()`
