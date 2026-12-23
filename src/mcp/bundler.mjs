// esbuild-wasm starts its service with the command `node`. A desktop app that brings its own Node to
// run this server has no such command to offer (and refuses its own program as one), so for the
// server the service runs in a worker thread instead, on every host alike. esbuild has no option for
// that: startBundler() starts the service while child_process.spawn answers with the worker, and
// everything else in the process keeps the real one. test/mcp-bundler.test.mjs fails when an update
// of esbuild-wasm moves what this uses.
import childProcess from 'node:child_process'
import { EventEmitter } from 'node:events'
import { basename, dirname } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { Worker } from 'node:worker_threads'
import * as esbuild from 'esbuild-wasm'

let running = null

/** The part of a child process esbuild uses, with a worker behind it. */
function workerChild(command, [script, ...args]) {
  if (command !== 'node' || basename(script) !== 'esbuild') throw new Error(`esbuild-wasm starts its service in a way this version of Studio does not know (${basename(command)})`)
  const worker = new Worker(new URL('./bundler-worker.mjs', import.meta.url), { workerData: { home: dirname(dirname(script)), args } })
  const child = new EventEmitter()
  child.stdin = new Writable({ write(chunk, _encoding, done) { worker.postMessage(new Uint8Array(chunk)); done() } })
  child.stdout = new Readable({ read() {} })
  worker.on('message', (bytes) => child.stdout.push(bytes))
  worker.on('error', (error) => child.emit('error', error))
  worker.on('exit', () => {
    if (running === worker) running = null
    if (!child.stdout.destroyed) child.stdout.push(null)
  })
  child.kill = () => { void worker.terminate() }
  child.ref = () => worker.ref()
  child.unref = () => worker.unref()
  running = worker
  return child
}

export function startBundler() {
  if (running) return
  const { spawn } = childProcess
  childProcess.spawn = workerChild
  try {
    // A service that ended by itself has to be stopped before another can be started.
    void esbuild.stop()
    void esbuild.initialize({})
  } finally {
    childProcess.spawn = spawn
  }
}

export async function stopBundler() {
  running = null
  await esbuild.stop()
}
