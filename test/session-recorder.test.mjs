// The parts of the session's sound check that need no browser; session-sound.test.mjs has the rest.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AUDIO_PARAMS } from '../src/core/audio-measure.js'
import { RECORDER, TAKEN, endOf, soundScript, worstOf } from '../src/core/session-recorder.js'
import { rng } from './signals.mjs'

const BLOCK = { block: 4, ahead: 2, behind: 3 }
const rand = rng(5)
const sound = Float32Array.from({ length: 400 }, () => rand() - 0.5)
const upTo = (end, from = sound) => from.slice(end - 100, end)

test('a read goes on where the kept samples end, by the clock or a few blocks off it', () => {
  assert.equal(endOf(upTo(240), upTo(200), 200, 240, BLOCK), 240)
  assert.equal(endOf(upTo(248), upTo(200), 200, 240, BLOCK), 248, 'the audio thread went on during the read')
  assert.equal(endOf(upTo(228), upTo(200), 200, 240, BLOCK), 228, 'the clock counted blocks that did not run')
  assert.equal(endOf(upTo(200), upTo(200), 200, 212, BLOCK), 200, 'nothing new')
})

test('a read that shares no sample with what is kept, or a different one, does not fit', () => {
  assert.equal(endOf(upTo(300), upTo(200), 200, 300, BLOCK), -1, 'they only touch')
  assert.equal(endOf(upTo(260), upTo(200), 200, 240, BLOCK), -1, 'too many blocks ahead')
  assert.equal(endOf(upTo(200), upTo(200), 200, 216, BLOCK), -1, 'too many blocks behind')
  const other = upTo(240)
  other[50] += 0.001
  assert.equal(endOf(other, upTo(200), 200, 240, BLOCK), -1, 'one sample differs')
})

test('a sample that is not a number is equal to itself', () => {
  const broken = sound.slice()
  broken[190] = NaN
  assert.equal(endOf(upTo(240, broken), upTo(200, broken), 200, 240, BLOCK), 240)
  assert.equal(endOf(upTo(240), upTo(200, broken), 200, 240, BLOCK), -1)
})

test('the line of analysers reaches back 8 s, each read shares samples with the one before, and all are asked in time', () => {
  const { window, overlap, step, taps, pollMs } = RECORDER
  const { sampleRate } = AUDIO_PARAMS
  assert.ok(step <= window - overlap, 'no gap between two of them')
  assert.ok((taps - 1) * step + window - overlap >= 8 * sampleRate)
  assert.ok(Number.isInteger(Math.log2(step / sampleRate)), 'a delay of a power of two copies samples')
  assert.ok(pollMs / 1000 * sampleRate < (window - overlap) / 2)
})

test('the worst answer counts: one over the limit before any level, or else the loudest', () => {
  assert.equal(worstOf([{ ok: true, ratioDb: -70 }, { ok: true, ratioDb: -65 }]).ratioDb, -65)
  assert.equal(worstOf([{ ok: false, ratioDb: null }, { ok: true, ratioDb: -65 }]).ok, false)
  assert.equal(worstOf([{ ok: true, ratioDb: -65 }, { ok: false, ratioDb: -50 }]).ok, false)
  assert.equal(worstOf([{ ok: true, ratioDb: null }, { ok: false, ratioDb: null }]).ok, false)
  assert.equal(worstOf([{ ok: true, ratioDb: -65 }, { ok: true, ratioDb: null }]).ratioDb, -65)
})

// A game may give a function or a class of its own the name of anything the browser has, and a script
// that looks the name up later gets the game's. What is left over here is written after a dot, or is
// the script's own.
test('every name the page script takes from the browser is taken before the page runs', () => {
  const code = soundScript(90).replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'/g, "''")
  const own = new Set([...code.matchAll(/\b(?:const|let|function)\s+(\w+)/g)].map(m => m[1]))
  const used = new Set([...code.matchAll(/(?<![.\w])[A-Za-z_]\w*(?!\w|\s*:(?!:))/g)].map(m => m[0]))
  const browser = [...used].filter(name => !own.has(name) && (/^[A-Z]/.test(name) || name in globalThis || ['scheduler', 'window', 'document'].includes(name)))
  // Not a name a page can give away.
  assert.deepEqual(browser.filter(name => !['window', 'undefined', 'Infinity', 'NaN'].includes(name)).sort(), [...TAKEN].sort())
})
