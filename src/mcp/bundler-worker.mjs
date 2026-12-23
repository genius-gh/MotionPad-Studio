// The worker behind bundler.mjs: esbuild's WebAssembly program with its standard input and output
// carried over messages. It does what esbuild-wasm's own bin/esbuild and wasm_exec_node.js do, which
// can only serve a whole process.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'

const { home, args } = workerData
const input = []
const readers = []
const feed = () => {
  while (input.length > 0 && readers.length > 0) {
    const { into, offset, length, callback } = readers.shift()
    const chunk = input.shift()
    const taken = chunk.subarray(0, length)
    into.set(taken, offset)
    if (taken.length < chunk.length) input.unshift(chunk.subarray(taken.length))
    callback(null, taken.length)
  }
}
parentPort.on('message', (chunk) => { input.push(chunk); feed() })

// Go's runtime reads file 0 and writes files 1 and 2 through globalThis.fs; those three are the
// server's own (its protocol runs over them), so they must not be reached from here.
const put = (fd, bytes) => (fd === 1 ? parentPort.postMessage(Uint8Array.from(bytes)) : process.stderr.write(Buffer.from(bytes)))
globalThis.fs = {
  ...fs,
  read(fd, into, offset, length, position, callback) {
    if (fd !== 0) return fs.read(fd, into, offset, length, position, callback)
    readers.push({ into, offset, length, callback })
    feed()
  },
  write(fd, from, offset, length, position, callback) {
    if (fd !== 1 && fd !== 2) return fs.write(fd, from, offset, length, position, callback)
    put(fd, from.subarray(offset, offset + length))
    callback(null, length, from)
  },
  writeSync(fd, from) {
    if (fd !== 1 && fd !== 2) return fs.writeSync(fd, from)
    put(fd, from)
    return from.length
  },
}
globalThis.path = path
const require = createRequire(path.join(home, 'package.json'))
globalThis.require = require
require('./wasm_exec.js')

const go = new globalThis.Go()
go.argv = ['esbuild', ...args]
go.env = { TMPDIR: tmpdir() }
go.exit = (code) => process.exit(code)
const program = new WebAssembly.Module(fs.readFileSync(path.join(home, 'esbuild.wasm')))
await go.run(new WebAssembly.Instance(program, go.importObject))
