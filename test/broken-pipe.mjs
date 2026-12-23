// Loaded into a command under test (NODE_OPTIONS --import): one of the browsers it starts delivers a
// message that is no JSON, between two whole ones. BROKEN_PIPE: { browser: which one, from 1;
// afterMs: since its start, or since it sent the text `after`; text: what arrives }, or
// { throw: true } for a fault that has nothing to do with a browser, thrown the same way. The process
// of every browser is written to the file BROKEN_PIPE_BROWSERS: once its parent is gone nothing else tells whose it was.
import childProcess from 'node:child_process'
import { appendFileSync } from 'node:fs'

const how = JSON.parse(process.env.BROKEN_PIPE)
const { spawn } = childProcess
let started = 0
childProcess.spawn = function (...args) {
  const child = spawn.apply(this, args)
  const pipe = child.stdio?.[4]
  if (!pipe) return child
  appendFileSync(process.env.BROKEN_PIPE_BROWSERS, `${child.pid}\n`)
  if (how.throw) setTimeout(() => setImmediate(() => JSON.parse('')), 3000)
  if (++started !== how.browser) return child
  let from = how.after ? Infinity : Date.now() + how.afterMs
  let tail = Buffer.alloc(0)
  const { emit } = pipe
  let sent = false
  pipe.emit = function (name, chunk, ...rest) {
    if (name === 'data' && from === Infinity) {
      if (Buffer.concat([tail, chunk]).includes(how.after)) from = Date.now() + how.afterMs
      tail = chunk.subarray(-how.after.length)
    }
    const end = name === 'data' && !sent && Date.now() >= from ? chunk.indexOf(0) : -1
    if (end === -1) return emit.call(this, name, chunk, ...rest)
    sent = true
    return emit.call(this, name, Buffer.concat([chunk.subarray(0, end + 1), Buffer.from(`${how.text}\0`), chunk.subarray(end + 1)]), ...rest)
  }
  return child
}
