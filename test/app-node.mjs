// Loaded before a server that a desktop app starts with the Node it brings (the Claude app does):
// there the running program is the app itself, and it refuses to be started again as a Node.
import childProcess from 'node:child_process'
import { basename, resolve } from 'node:path'

const { spawn } = childProcess.ChildProcess.prototype
childProcess.ChildProcess.prototype.spawn = function (options) {
  if (resolve(options.file) === resolve(process.execPath) || /^node(\.exe)?$/i.test(basename(options.file))) {
    process.stderr.write(`REFUSED: ${options.args.join(' ')}\n`)
    return spawn.call(this, { ...options, file: `${process.execPath}-is-the-app` })
  }
  return spawn.call(this, options)
}
