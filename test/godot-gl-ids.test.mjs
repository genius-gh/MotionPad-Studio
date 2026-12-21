import assert from 'node:assert/strict'
import { test } from 'node:test'
import { patchRuntime, reuseGlIds } from '../src/core/build-godot.js'

// A stand-in for the parts of the Godot 4.7 web runtime that reuseGlIds changes, written in the
// same shape: the shared id counter, the object tables, and for each table the create and delete
// calls with the checks the real ones have (glDeleteVertexArrays has none).
const TABLES = ['buffers', 'framebuffers', 'programs', 'queries', 'renderbuffers', 'shaders', 'syncs', 'textures', 'vaos']
const RUNTIME = [
  'var GLctx={create:t=>({kind:t}),remove:()=>{}};',
  'var GL={counter:1,' + TABLES.map(t => `${t}:[]`).join(',') + ',contexts:[],samplers:[],lastError:0,',
  'recordError:e=>{if(!GL.lastError)GL.lastError=e},',
  'getNewId:table=>{var ret=GL.counter++;for(var i=table.length;i<ret;i++){table[i]=null}return ret},',
  'genObject:(table,kind)=>{var o=GLctx.create(kind);var id=GL.getNewId(table);o.name=id;table[id]=o;return id}};',
  ...['buffers', 'framebuffers', 'queries', 'renderbuffers', 'textures'].map(t =>
    `function del_${t}(id){var o=GL.${t}[id];if(!o)return;GLctx.remove(o);o.name=0;GL.${t}[id]=null}`),
  ...['programs', 'shaders', 'syncs'].map(t =>
    `function del_${t}(id){if(!id)return;var o=GL.${t}[id];if(!o){GL.recordError(1281);return}GLctx.remove(o);o.name=0;GL.${t}[id]=null}`),
  'function del_vaos(id){GLctx.remove(GL.vaos[id]);GL.vaos[id]=null}',
  'function getProgramiv(program){if(program>=GL.counter){GL.recordError(1281);return -1}return GL.programs[program]?1:0}',
].join('')

function load(js) {
  const api = new Function(`${js};return {GL, getProgramiv, ${TABLES.map(t => `del_${t}`).join(',')}}`)()
  return {
    GL: api.GL,
    getProgramiv: api.getProgramiv,
    make: t => api.GL.genObject(api.GL[t], t),
    del: (t, id) => api[`del_${t}`](id),
  }
}

function liveNumbersAreTheirOwn(GL, t) {
  const table = GL[t]
  for (let id = 0; id < table.length; id++) if (table[id]) assert.equal(table[id].name, id, `${t}[${id}] holds an object numbered ${table[id].name}`)
}

test('the code is found: each table numbers its own objects and takes back a deleted one\'s number', () => {
  const patched = reuseGlIds(RUNTIME)
  assert.ok(patched)
  assert.ok(!patched.includes('GL.counter'))
  const { GL, make, del } = load(patched)
  for (const t of TABLES) {
    const kept = make(t)
    for (let frame = 0; frame < 1000; frame++) del(t, make(t))
    assert.equal(GL[t].length, 3, `${t} grew to ${GL[t].length}`)
    assert.equal(kept, 1, `${t} numbering starts at 1`)
    liveNumbersAreTheirOwn(GL, t)
  }
})

test('mixed creates and deletes never give one number to two live objects', () => {
  const { GL, make, del } = load(reuseGlIds(RUNTIME))
  const live = Object.fromEntries(TABLES.map(t => [t, []]))
  const most = Object.fromEntries(TABLES.map(t => [t, 0]))
  let seed = 7
  const next = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
  for (let step = 0; step < 20000; step++) {
    const t = TABLES[next(TABLES.length)]
    if (live[t].length > 0 && next(2) === 0) del(t, live[t].splice(next(live[t].length), 1)[0])
    else live[t].push(make(t))
    most[t] = Math.max(most[t], live[t].length)
  }
  for (const t of TABLES) {
    assert.equal(new Set(live[t]).size, live[t].length, `${t} handed one number out twice`)
    assert.ok(!live[t].includes(0), `${t} handed out 0`)
    liveNumbersAreTheirOwn(GL, t)
    assert.equal(GL[t].length, most[t] + 1, `${t} is ${GL[t].length} long for at most ${most[t]} live objects`)
  }
})

test('deleting 0, a number never handed out, or an object twice gives no number out twice', () => {
  for (const t of TABLES) {
    const { make, del } = load(reuseGlIds(RUNTIME))
    const a = make(t)
    del(t, a); del(t, a); del(t, 0); del(t, 99)
    const b = make(t), c = make(t)
    assert.equal(b, a, `${t} did not reuse ${a}`)
    assert.notEqual(c, a, `${t} gave ${a} out twice`)
    assert.notEqual(c, 0, `${t} gave out 0`)
  }
})

test('glGetProgramiv still answers for a program made after many other objects, bound by its own table', () => {
  const { GL, make, del, getProgramiv } = load(reuseGlIds(RUNTIME))
  for (let i = 0; i < 50; i++) del('buffers', make('buffers'))
  // Live buffers make that table longer than the programs one, so a bound read from another table answers wrongly.
  for (let i = 0; i < 50; i++) make('buffers')
  for (let i = 0; i < 5; i++) make('textures')
  const p = make('programs')
  assert.equal(getProgramiv(p), 1)
  assert.equal(GL.lastError, 0)
  assert.equal(getProgramiv(p + 1), -1)
  assert.equal(GL.lastError, 1281)
})

test('the stand-in has the defect: without the change every table pads to the shared counter', () => {
  const { GL, make, del } = load(RUNTIME)
  for (let frame = 0; frame < 1000; frame++) {
    del('buffers', make('buffers'))
    del('syncs', make('syncs'))
  }
  assert.ok(GL.syncs.length > 1900 && GL.buffers.length > 1900)
})

test('the code is not found, or is there twice: the runtime is left alone', () => {
  assert.equal(reuseGlIds('var GL={}'), null)
  assert.equal(reuseGlIds(RUNTIME + RUNTIME), null)
  assert.equal(reuseGlIds(RUNTIME.replace('var ret=GL.counter++;', 'var ret=GL.counter++ ;')), null)
  // Numbered some other way, with glGetProgramiv still bound by the counter.
  assert.equal(reuseGlIds(RUNTIME.replace('var ret=GL.counter++;', 'var ret=table.length||1;')), null)
  assert.equal(reuseGlIds(RUNTIME.replace('if(program>=GL.counter)', 'if(!GL.programs[program])')), null)
  for (const t of TABLES) {
    assert.equal(reuseGlIds(RUNTIME.replace(`GL.${t}[id]=null`, `GL.${t}[id]=undefined`)), null, `${t} delete missing`)
    assert.equal(reuseGlIds(RUNTIME + `function again_${t}(id){GL.${t}[id]=null}`), null, `${t} delete twice`)
  }
})

test('a use of GL.counter left after the change: the runtime is left alone', () => {
  assert.ok(reuseGlIds(RUNTIME))
  assert.equal(reuseGlIds(RUNTIME + 'function lastId(){return GL.counter-1}'), null)
})

test('a runtime without the sample-copy code still gets the GL id change, and each warns on its own', () => {
  const both = patchRuntime(RUNTIME)
  assert.equal(both.warnings.length, 1)
  assert.match(both.warnings[0], /sample-copy/)
  assert.equal(both.js, reuseGlIds(RUNTIME))
  const neither = patchRuntime('var GL={}')
  assert.equal(neither.js, 'var GL={}')
  assert.equal(neither.warnings.length, 2)
  assert.match(neither.warnings[1], /GL id code/)
})
