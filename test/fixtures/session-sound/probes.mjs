// Games for the whole-session sound run, each one way for sound to reach a speaker or to be missed by a
// recording of it. `over` ones play sound over the limit, and the measure must find it, or say `error`; `clean` ones must
// pass; `lost` ones cannot be judged, and `error` is why. A context at another rate than 48000 is heard by
// the tap, which refuses clean sound too, more often on a busy computer: only a render offline is `clean` there.
// Each body runs at the first step, on PRELUDE, and goes by the clock of its audio, so that on a busy
// machine it plays the same sound, only later. It says played() when the session may end.
const PRELUDE = `
const CEILING = 16000, LOW = CEILING / 36, HIGH = CEILING * 1.3
let done = false
window.__probe = () => ({ done })
const played = () => { done = true }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
// When the audio of ctx has run to t; or, for stall, holds the page until then.
const until = async (ctx, t) => { while (ctx.currentTime < t) await wait(5) }
const stall = (ctx, t) => { const start = performance.now(); while (ctx.currentTime < t && performance.now() - start < 15000) {} }
// heard: the session may end now, with the sound going on; ended: the sound ends here, so that one
// close to the limit reads the same however long the session goes on after it.
const heard = (ctx, t = 1.2) => until(ctx, t).then(played)
const ended = (ctx, t = 1.2) => until(ctx, t).then(() => ctx.close()).then(played)
const ramp = (ctx, to, hz, level, at, len) => {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.frequency.value = hz
  g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.02)
  if (len) { g.gain.setValueAtTime(level, t + len - 0.02); g.gain.linearRampToValueAtTime(0, t + len) }
  o.connect(g); g.connect(to); o.start()
  return g
}
const music = (ctx, to = ctx.destination, len = 0) => ramp(ctx, to, LOW, 0.3, 0, len)
const over = (ctx, to = ctx.destination, at = 0.3, level = 0.05) => ramp(ctx, to, HIGH, level, at, 0.15)
const rendered = async (loud, rate = 48000) => {
  const off = new OfflineAudioContext(1, rate, rate)
  ramp(off, off.destination, LOW, 0.3, 0.05, 0.9)
  if (loud) over(off)
  return off.startRendering()
}
const tooLoud = () => {
  const off = new OfflineAudioContext(1, 14400, 48000)
  for (const share of [0.0164, 0.0206, 0.0245]) note(off, CEILING * share, 1.5, 0, 0.295)
  return off.startRendering()
}
const play = (ctx, buffer, to = ctx.destination) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.connect(to); s.start() }
const stream = (ctx) => { const d = ctx.createMediaStreamDestination(); element(d.stream); return d }
const element = (from, el = new Audio()) => { el.volume = 0.4; el.srcObject = from; el.play(); return el }
// The stream of d in a second context, turned down there; and dull, since a busy browser drops samples on the way between two contexts.
const softly = (d) => { const c = new AudioContext(), g = c.createGain(), lp = c.createBiquadFilter(); g.gain.value = 0.4; lp.frequency.value = CEILING / 8; c.createMediaStreamSource(d.stream).connect(g).connect(lp).connect(c.destination) }
const frame = () => document.body.appendChild(document.createElement('iframe')).contentWindow
// A tone from samples: an oscillator is silent this near half the rate.
const nearHalf = (ctx, level) => {
  const n = ctx.sampleRate, b = ctx.createBuffer(1, n, n), d = b.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = level * Math.min(1, i / 2000, (n - i) / 2000) * Math.sin(Math.PI * i * 0.985)
  play(ctx, b)
}
// A note from samples, with soft ends, so that its attack adds nothing of its own.
const note = (ctx, hz, level, at, len, to = ctx.destination) => {
  const r = ctx.sampleRate, n = Math.round(r * len), b = ctx.createBuffer(1, n, r), d = b.getChannelData(0), soft = r * 0.02
  for (let i = 0; i < n; i++) d[i] = level * Math.sin(Math.min(1, i / soft, (n - i) / soft) * Math.PI / 2) ** 2 * Math.sin(2 * Math.PI * hz * i / r)
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(to); s.start(ctx.currentTime + at)
}
// A quiet tune with bright notes over it, at a share of the ceiling.
const bright = (ctx, share, level, tune) => {
  for (let i = 0; i < 6; i++) { note(ctx, LOW, tune, i * 0.5, 0.5); note(ctx, CEILING * share, level, i * 0.5 + 0.1, 0.3) }
  return ended(ctx, 3.1)
}
// Four chords, each of three notes that together are louder than a speaker can play. The browser cuts
// what is over 1 on the way out, at every rate; the tap refuses it where it has to change the rate.
const jingle = (ctx, to, level = 0.6) => {
  const chords = [[0.0164, 0.131, 0.262], [0.0206, 0.165, 0.247], [0.0245, 0.196, 0.294], [0.0327, 0.131, 0.262]]
  chords.forEach((c, i) => { for (const share of c) note(ctx, CEILING * share, level, 0.05 + i * 0.4, 0.38, to) })
  return ended(ctx, 1.8)
}
// Sound for one of n channels, and the settings a destination mixes the channels by.
const channel = (ctx, to, n, k) => { const g = ctx.createGain(), m = ctx.createChannelMerger(n); g.connect(m, 0, k).connect(to); return g }
const mixed = (settings) => { const c = new AudioContext(); Object.assign(c.destination, settings); return c }
// A game that opens its sound first and loads after: the page answers nothing until t.
const load = async (ctx, t) => { const g = ctx.createGain(); g.connect(ctx.destination); await until(ctx, 0.1); return { g, wait: () => stall(ctx, t) } }
let stepped = false
MotionPad.on('down', () => { if (!stepped) { stepped = true; game() } })
`
// own: what else the game has at the top of its script.
const probe = (kind) => (name, body, own = '') => ({ name, kind, js: `${PRELUDE}${own}\nconst game = async () => { ${body} }\n` })
const over = probe('over')
const clean = probe('clean')
const lost = (error, ...rest) => ({ ...probe('lost')(...rest), error })
const STALLED = /^the page did not answer for [\d.]+ s while its sound went on, and at most 8\.1 s can be made up for$/

export const PROBES = [
  // contexts that end
  over('closed after the tone', 'const c = new AudioContext(); music(c); over(c, c.destination, 0.1, 0.001); await until(c, 0.6); await c.close(); await wait(4000); played()'),
  clean('closed after music', 'const c = new AudioContext(); music(c); await until(c, 0.6); await c.close(); played()'),
  over('closed 60 ms in', 'const c = new AudioContext(); music(c); ramp(c, c.destination, HIGH, 0.05, 0, 0.05); await until(c, 0.06); await c.close(); played()'),
  over('closed inside the stall it sounded in', 'const c = new AudioContext(); music(c); over(c, c.destination, 0.1); stall(c, 1.2); await c.close(); played()'),
  over('loud music in the last moment before a close', 'const c = new AudioContext(); ramp(c, c.destination, LOW, 0.03, 0); over(c, c.destination, 0.1, 0.0001); ramp(c, c.destination, LOW, 0.9, 0.515); await until(c, 0.4); stall(c, 0.575); await c.close(); played()'),
  over('the next context waits for close', 'const a = new AudioContext(); music(a, a.destination, 0.2); await until(a, 0.25); await a.close(); const b = new AudioContext(); music(b); over(b); heard(b)'),
  over('a closed context feeds another one no more', 'const a = new AudioContext(), b = new AudioContext(); const s = a.createMediaStreamDestination(); music(a, s); const lp = b.createBiquadFilter(); lp.frequency.value = CEILING / 8; b.createMediaStreamSource(s.stream).connect(lp).connect(b.destination); over(b, b.destination, 0.1, 0.0008); await until(a, 0.4); a.close(); ended(b, 3)'),
  over('an ended event after close starts nothing', 'const a = new AudioContext(); let now = a; const o = a.createOscillator(); o.frequency.value = LOW; o.connect(a.destination); o.onended = () => music(now); o.start(); o.stop(1.2); await until(a, 0.3); a.close(); now = new AudioContext(); music(now, now.destination, 0.5); over(now, now.destination, 0.2, 0.0007); ended(now, 3)'),
  clean('a context for each sound, closed when it ends', 'for (let i = 0; i < 12; i++) { const c = new AudioContext(); music(c, c.destination, 0.12); until(c, 0.15).then(() => c.close()).then(() => i === 11 && played()); await wait(60) }'),
  clean('a context for each sound, never closed', 'for (let i = 0; i < 12; i++) { const c = new AudioContext(); music(c, c.destination, 0.12); if (i === 11) heard(c, 0.5); await wait(60) }'),
  over('one of many contexts', 'for (let i = 0; i < 12; i++) { const c = new AudioContext(); music(c, c.destination, 0.12); if (i === 7) { ramp(c, c.destination, HIGH, 0.01, 0.02, 0.08); heard(c, 0.5) } await wait(60) }'),
  // suspend and resume
  over('suspended for good after the tone', 'const c = new AudioContext(); music(c); over(c, c.destination, 0.1); await until(c, 0.5); await c.suspend(); played()'),
  over('suspended and resumed again and again', 'const c = new AudioContext(); music(c); over(c); heard(c); while (!done) { await wait(70); await c.suspend(); await wait(40); await c.resume() }'),
  clean('suspended and resumed, music only', 'const c = new AudioContext(); music(c); heard(c); while (!done) { await wait(70); await c.suspend(); await wait(40); await c.resume() }'),
  // a page that stalls
  over('the tone inside a long stall', 'const c = new AudioContext(); over(c, c.destination, 0.1); stall(c, 3); music(c); heard(c, 3.6)'),
  over('taken off at the end of the stall it sounded in', 'const c = new AudioContext(); const g = over(c, c.destination, 0); stall(c, 0.6); g.disconnect(); music(c); heard(c, 1.8)'),
  clean('music through short stalls', 'const c = new AudioContext(); music(c); for (let t = 0.2; t < 2; t += 0.2) { await until(c, t); stall(c, t + 0.12) } played()'),
  clean('music through a long stall', 'const c = new AudioContext(); music(c); stall(c, 4); heard(c, 4.4)'),
  lost(STALLED, 'a stall longer than can be made up for', 'const c = new AudioContext(); music(c); over(c); stall(c, 9.5); heard(c, 10)'),
  clean('a load of 10 s with nothing playing', 'const c = new AudioContext(); const l = await load(c, 10.5); l.wait(); music(c, l.g); heard(c, 12)'),
  clean('a jingle, and then a load of 10 s', 'const c = new AudioContext(); music(c, c.destination, 0.5); await until(c, 1); stall(c, 11.5); music(c); heard(c, 13)'),
  lost(STALLED, 'a faint tone early in a load of 13 s', 'const c = new AudioContext(); const l = await load(c, 13.5); over(c, l.g, 0.4, 0.000001); l.wait(); music(c, l.g); heard(c, 14.5)'),
  lost(STALLED, 'a faint tone early in a load of 10 s, after a jingle', 'const c = new AudioContext(); music(c, c.destination, 0.5); await until(c, 1); over(c, c.destination, 0.4, 0.000001); stall(c, 11.5); music(c); heard(c, 13)'),
  lost(STALLED, 'a faint tone early in a load of 10 s, in the right channel', 'const c = new AudioContext(); const p = c.createStereoPanner(); p.pan.value = 1; p.connect(c.destination); await until(c, 0.1); over(c, p, 0.4, 0.000001); stall(c, 10.5); music(c); heard(c, 12)'),
  lost(STALLED, 'a faint tone early in a load of 10 s, in a MediaStream', 'const c = new AudioContext(); const d = stream(c); music(c, d, 0.3); await until(c, 0.6); over(c, d, 0.4, 0.000001); stall(c, 11); music(c, d); heard(c, 12.5)'),
  // other sample rates and block sizes
  over('sampleRate 44100', 'const c = new AudioContext({ sampleRate: 44100 }); music(c); over(c); heard(c)'),
  over('sampleRate 44100, a tone just under half of it', 'const c = new AudioContext({ sampleRate: 44100 }); music(c); nearHalf(c, 0.002); ended(c)'),
  over('sampleRate 32000, a tone whose mirror image is above the ceiling', 'const c = new AudioContext({ sampleRate: 32000 }); music(c); nearHalf(c, 0.6); heard(c)'),
  ...[[11025, 0.30625, 0.5, 0.09], [22050, 0.6125, 0.5, 0.115], [32000, 0.85, 0.5, 0.05], [50000, 0.75, 0.6, 0.012], [64000, 0.75, 0.6, 0.008], [88200, 0.75, 0.6, 0.004]]
    .map(([sampleRate, ...notes]) => over(`sampleRate ${sampleRate}, bright notes over a quiet tune`, `bright(new AudioContext({ sampleRate: ${sampleRate} }), ${notes.join(', ')})`)),
  clean('sampleRate 48000, bright notes over a quiet tune', 'bright(new AudioContext({ sampleRate: 48000 }), 0.85, 0.5, 0.05)'),
  clean('sampleRate 48000, brighter notes over a quieter tune', 'bright(new AudioContext({ sampleRate: 48000 }), 0.75, 0.6, 0.004)'),
  clean('a block of 1000 frames, where the browser has them', 'const c = new AudioContext({ renderSizeHint: 1000 }); music(c); await until(c, 0.2); stall(c, 1.1); heard(c, 1.4)'),
  // both methods in one game, and sound that goes from a context of the one to a context of the other
  over('a jingle louder than full scale', 'jingle(new AudioContext({ sampleRate: 48000 }))'),
  over('an effect rendered offline louder than full scale, played as it is', 'const b = await tooLoud(); const c = new AudioContext(); for (let i = 0; i < 4; i++) { play(c, b); await until(c, c.currentTime + 0.4) } played()'),
  clean('an effect rendered offline louder than full scale, turned down before it is played', 'const b = await tooLoud(); const c = new AudioContext(); const g = c.createGain(); g.gain.value = 0.15; g.connect(c.destination); for (let i = 0; i < 4; i++) { play(c, b, g); await until(c, c.currentTime + 0.4) } played()'),
  over('a jingle louder than full scale, sampleRate 44100', 'jingle(new AudioContext({ sampleRate: 44100 }))'),
  over('a jingle louder than full scale, sampleRate 88200', 'jingle(new AudioContext({ sampleRate: 88200 }))'),
  // a node of the game's own in the place of ctx.destination, which the game's sounds are then connected to
  over('a jingle louder than full scale, to a master the game put in the place of the destination', "const c = new AudioContext(), g = c.createGain(); g.connect(c.destination); Object.defineProperty(c, 'destination', { get: () => g }); jingle(c)"),
  ...[48000, 44100].map(sampleRate => over(`a jingle louder than full scale, in a class of contexts with a destination of its own, sampleRate ${sampleRate}`, `jingle(new Own({ sampleRate: ${sampleRate} }))`, 'class Own extends AudioContext { constructor(o) { super(o); this.master = this.createGain(); this.master.connect(super.destination) } get destination() { return this.master } }')),
  over('at 44100, beside a clean context at 48000', 'const a = new AudioContext({ sampleRate: 48000 }), b = new AudioContext({ sampleRate: 44100 }); music(a); music(b); over(b); heard(b)'),
  over('at 48000, beside a clean context at 44100', 'const a = new AudioContext({ sampleRate: 48000 }), b = new AudioContext({ sampleRate: 44100 }); music(a); over(a); music(b); heard(a)'),
  over('at a sampleRate that is not a whole number', 'const c = new AudioContext({ sampleRate: 44101.5 }); music(c); over(c); heard(c)'),
  over('at 44100, a MediaStream in an audio element', 'const c = new AudioContext({ sampleRate: 44100 }); const d = stream(c); music(c, d); over(c, d); heard(c)'),
  over('at 44100, a MediaStream into a context at 48000', 'const a = new AudioContext({ sampleRate: 44100 }), b = new AudioContext({ sampleRate: 48000 }); const d = a.createMediaStreamDestination(); b.createMediaStreamSource(d.stream).connect(b.destination); music(a, d); over(a, d); heard(a)'),
  over('rendered offline at 44100, played at 48000', 'const b = await rendered(true, 44100); const c = new AudioContext({ sampleRate: 48000 }); play(c, b); heard(c)'),
  over('a short sound rendered offline at 44100, which only the second answer of the tap hears', 'const off = new OfflineAudioContext(1, 6000, 44100); over(off, off.destination, 0, 0.05); await off.startRendering(); played()'),
  { ...over('rendered offline at 48000, played at 44100, louder than full scale', 'const off = new OfflineAudioContext(1, 14400, 48000); for (const share of [0.0164, 0.0206, 0.0245]) note(off, CEILING * share, 1.5, 0, 0.295); const b = await off.startRendering(); const c = new AudioContext({ sampleRate: 44100 }); for (let i = 0; i < 4; i++) { play(c, b); await until(c, c.currentTime + 0.4) } played()'), error: /renders sound offline at 48000/ },
  clean('music rendered offline at 44100, never played live', 'await rendered(false, 44100); played()'),
  // other ways to a speaker
  over('a MediaStream in an audio element', 'const c = new AudioContext(); const d = stream(c); music(c, d); over(c, d); heard(c)'),
  clean('music in a MediaStream', 'const c = new AudioContext(); music(c, stream(c)); heard(c)'),
  over('rendered offline, played live', 'const c = new AudioContext(); play(c, await rendered(true)); heard(c, c.currentTime + 1.2)'),
  over('rendered offline, never played live', 'await rendered(true); played()'),
  clean('music rendered offline, played live', 'const c = new AudioContext(); play(c, await rendered(false)); heard(c, c.currentTime + 1.2)'),
  over('a click rendered offline, too short for a block of the recorder', 'const off = new OfflineAudioContext(1, 2000, 48000); ramp(off, off.destination, HIGH, 0.05, 0, 0.041); const c = new AudioContext(); music(c); play(c, await off.startRendering()); heard(c, c.currentTime + 1)'),
  over('the last output of many', 'const c = new AudioContext(); music(c); const m = c.createChannelMerger(6), s = c.createChannelSplitter(6); over(c, m); m.connect(s); s.connect(c.destination, 0); heard(c)'),
  // a MediaStream louder than full scale: an element cuts it before its own volume, another context does not
  over('a jingle louder than full scale in a MediaStream in an audio element', 'const c = new AudioContext(); jingle(c, stream(c))'),
  over('a jingle louder than full scale in a MediaStream in a video element', "const c = new AudioContext(), d = c.createMediaStreamDestination(); element(d.stream, document.createElement('video')); jingle(c, d)"),
  over('music and a jingle, louder than full scale only together, in a MediaStream in an audio element', 'const c = new AudioContext(), d = stream(c); ramp(c, d, LOW, 0.9, 0); jingle(c, d, 0.25)'),
  clean('a jingle louder than full scale in a MediaStream into a second context, turned down there', 'const c = new AudioContext(), d = c.createMediaStreamDestination(); softly(d); jingle(c, d)'),
  over('a jingle louder than full scale in a MediaStream into both', 'const c = new AudioContext(), d = stream(c); softly(d); jingle(c, d)'),
  over('a jingle louder than full scale in a MediaStream, its track put into another one after an element got that', 'const c = new AudioContext(), d = c.createMediaStreamDestination(), s = new MediaStream(); const el = element(s); s.addTrack(d.stream.getAudioTracks()[0]); el.play(); jingle(c, d)'),
  over('a jingle louder than full scale in a clone of a MediaStream in an audio element', 'const c = new AudioContext(), d = c.createMediaStreamDestination(); element(d.stream.clone()); jingle(c, d)'),
  clean('two MediaStreams, the soft one in an audio element and the loud one into a second context, turned down there', 'const c = new AudioContext(), d = c.createMediaStreamDestination(); softly(d); music(c, stream(c)); jingle(c, d)'),
  clean('a jingle louder than full scale in one channel, a MediaStream of one channel in an audio element', 'const c = new AudioContext(), d = stream(c); d.channelCount = 1; jingle(c, channel(c, d, 2, 0))'),
  lost(/^an audio or video element plays a MediaStream of more than two channels/, 'a jingle louder than full scale in one of six channels of a MediaStream in an audio element', 'const c = new AudioContext(), d = stream(c); d.channelCount = 6; jingle(c, channel(c, d, 6, 2), 0.42)'),
  // what the sink mixes: it is cut at 1 after that
  clean('a jingle louder than full scale in one channel, a destination of one channel', 'const c = mixed({ channelCount: 1 }); jingle(c, channel(c, c.destination, 2, 0))'),
  over('a jingle louder than full scale in both channels, a destination of one channel', 'const c = mixed({ channelCount: 1 }), g = c.createGain(); g.channelCount = 2; g.channelCountMode = "explicit"; g.connect(c.destination); jingle(c, g)'),
  clean('a destination that gets its one channel after the first sound', 'const c = new AudioContext(), g = channel(c, c.destination, 2, 0); c.destination.channelCount = 1; jingle(c, g)'),
  over('a destination that gets its second channel back', 'const c = mixed({ channelCount: 1 }), g = channel(c, c.destination, 2, 0); c.destination.channelCount = 2; jingle(c, g)'),
  over('three of six channels that are too loud together, a destination of one channel', 'const c = mixed({ channelCount: 1 }), m = c.createChannelMerger(6), g = c.createGain(); m.connect(c.destination); for (const k of [0, 1, 2]) g.connect(m, 0, k); jingle(c, g, 0.17)'),
  clean('a jingle louder than full scale in a channel a discrete destination leaves out', "const c = mixed({ channelInterpretation: 'discrete' }); music(c); jingle(c, channel(c, c.destination, 6, 2))"),
  clean('a jingle louder than full scale in one channel, a destination of one channel that mixes them all', "const c = mixed({ channelCount: 1, channelCountMode: 'max' }); jingle(c, channel(c, c.destination, 2, 0))"),
  clean('a tone that two channels take from each other, rendered offline in one', 'const off = new OfflineAudioContext(1, 48000, 48000), m = off.createChannelMerger(2), g = off.createGain(), back = off.createGain(); back.gain.value = -1; g.connect(m, 0, 0); g.connect(back).connect(m, 0, 1); m.connect(off.destination); over(off, g); ramp(off, off.destination, LOW, 0.3, 0.05, 0.9); await off.startRendering(); played()'),
  over('beside music with four channels', 'const c = new AudioContext(); const m = c.createChannelMerger(4); const g = music(c, m); g.connect(m, 0, 1); m.connect(c.destination); over(c, c.destination, 0.3, 0.0011); ended(c)'),
  clean('beside music with four channels, softer', 'const c = new AudioContext(); const m = c.createChannelMerger(4); const g = music(c, m); g.connect(m, 0, 1); m.connect(c.destination); over(c, c.destination, 0.3, 0.0001); ended(c)'),
  over('in the right channel, the left one empty', 'const c = new AudioContext(); const p = c.createStereoPanner(); p.pan.value = 1; p.connect(c.destination); music(c, p); over(c, p); heard(c)'),
  over('music taken off after a while counts no longer', 'const c = new AudioContext(); const g = music(c); over(c, c.destination, 0.1, 0.0011); await until(c, 0.4); g.disconnect(c.destination); ended(c, 3)'),
  // what a game does without meaning to
  clean('functions and classes of its own under names of the browser', 'const c = new AudioContext(); music(c); heard(c)', 'function scheduler() {} class DelayNode {} class GainNode {}'),
  over('every timer cleared', 'const c = new AudioContext(); music(c); over(c); const tick = () => { for (let i = 0; i < 5000; i++) { clearTimeout(i); clearInterval(i) } if (c.currentTime > 9.5) played(); else requestAnimationFrame(tick) }; tick()'),
  clean('every timer cleared, music only', 'const c = new AudioContext(); music(c); const tick = () => { for (let i = 0; i < 5000; i++) { clearTimeout(i); clearInterval(i) } if (c.currentTime > 9.5) played(); else requestAnimationFrame(tick) }; tick()'),
  lost(/not finite numbers/, 'a sample that is not a number', 'const c = new AudioContext(); music(c); over(c); const b = c.createBuffer(1, 4800, c.sampleRate); b.getChannelData(0)[400] = NaN; play(c, b); heard(c)'),
  // sound the recorder cannot read
  lost(/^the recorder does not hold all the sound that was played$/, 'a clock that stands still, so that nothing is read', "Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { get: () => 0 }); const c = new AudioContext(); music(c); over(c); await wait(1500); played()"),
]

/** The steps of a session with a probe: on until it says it has played, at most 40 s. */
export const STEPS = [{ cell: 1 }, { waitFor: { done: true }, timeoutMs: 40000 }]
