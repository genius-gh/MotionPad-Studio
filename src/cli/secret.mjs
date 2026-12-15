// Reads a passphrase from the terminal without echoing it. Never from an argument or the
// environment; the value is returned to the caller and written nowhere. The terminal is put back
// the way it was found on every way out: enter, Ctrl-C, end of input (including Ctrl-D, which
// cancels and never submits what was typed so far), SIGINT, SIGTERM and process exit.
const MAX_SECRET_BYTES = 1024

export function readSecret(prompt, { input = process.stdin, output = process.stdout } = {}) {
  return new Promise((resolve, reject) => {
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('a passphrase can only be typed at a terminal'))
      return
    }
    output.write(prompt)
    const wasRaw = input.isRaw === true
    // The typed text is kept in a buffer this function can wipe; the returned string cannot be.
    const held = Buffer.alloc(MAX_SECRET_BYTES)
    let used = 0
    const sizes = []
    function wipe() { held.fill(0); used = 0; sizes.length = 0 }
    const restore = () => { try { input.setRawMode(wasRaw) } catch { /* the terminal is gone */ } }
    const cancel = () => finish(() => reject(new Error('cancelled')))
    const onError = (error) => finish(() => reject(error))
    let done = false
    const finish = (settle) => {
      if (done) return
      done = true
      wipe()
      process.removeListener('exit', restore)
      for (const sig of ['SIGINT', 'SIGTERM']) process.removeListener(sig, cancel)
      input.removeListener('error', onError)
      input.removeListener('end', cancel)
      input.removeListener('close', cancel)
      input.removeListener('data', onData)
      restore()
      input.pause()
      output.write('\n')
      settle()
    }
    const onData = (chunk) => {
      if (chunk.startsWith('\u001b')) return
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          const text = held.toString('utf8', 0, used)
          wipe()
          return finish(() => resolve(text))
        }
        if (ch === '\u0003' || ch === '\u0004') { wipe(); return cancel() }
        if (ch === '\u007f' || ch === '\b') {
          const n = sizes.pop()
          if (n !== undefined) { used -= n; held.fill(0, used, used + n) }
        } else if (ch >= ' ') {
          const n = Buffer.byteLength(ch)
          if (used + n > MAX_SECRET_BYTES) return finish(() => reject(new Error(`the passphrase is too long (more than ${MAX_SECRET_BYTES} bytes); nothing was changed`)))
          held.write(ch, used)
          sizes.push(n)
          used += n
        }
      }
    }
    process.once('exit', restore)
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, cancel)
    input.once('error', onError)
    input.once('end', cancel)
    input.once('close', cancel)
    input.setEncoding('utf8')
    input.setRawMode(true)
    input.resume()
    input.on('data', onData)
  })
}

/** A new passphrase typed twice. With `optional`, an empty answer means none and returns undefined. */
export async function askNewPassphrase(label, { optional = false, read = readSecret } = {}) {
  const first = await read(`${label}${optional ? ' (empty for none)' : ''}: `)
  if (first === '' && optional) return undefined
  const again = await read('Type it again: ')
  if (first !== again) throw new Error('the two passphrases are not the same; nothing was changed')
  return first
}
