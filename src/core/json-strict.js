// JSON for manifest.json under the contract's parsing rules: UTF-8 without BOM, no duplicate
// keys, ASCII keys, a nesting limit. JSON.parse keeps the last duplicate silently, so this is a
// parser of its own.

export class StrictJsonError extends Error {}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function parseStrictJson(bytes, maxDepth) {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) throw new StrictJsonError('BOM')
  let text
  try { text = decoder.decode(bytes) } catch { throw new StrictJsonError('not UTF-8') }
  let i = 0
  const fail = (what) => { throw new StrictJsonError(`${what} at ${i}`) }
  const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++ }

  function value(depth) {
    if (depth > maxDepth) fail('nesting too deep')
    ws()
    const c = text[i]
    if (c === '{') return object(depth)
    if (c === '[') return array(depth)
    if (c === '"') return string()
    if (c === '-' || (c >= '0' && c <= '9')) return number()
    for (const [word, v] of [['true', true], ['false', false], ['null', null]]) {
      if (text.startsWith(word, i)) { i += word.length; return v }
    }
    return fail('unexpected character')
  }

  function object(depth) {
    i++
    const out = {}
    const seen = new Set()
    ws()
    if (text[i] === '}') { i++; return out }
    for (;;) {
      ws()
      if (text[i] !== '"') fail('expected key')
      const key = string()
      if (!/^[\x20-\x7e]*$/.test(key)) fail('non-ASCII key')
      if (seen.has(key)) fail(`duplicate key ${key}`)
      seen.add(key)
      ws()
      if (text[i] !== ':') fail('expected :')
      i++
      const v = value(depth + 1)
      Object.defineProperty(out, key, { value: v, enumerable: true, writable: true, configurable: true })
      ws()
      if (text[i] === ',') { i++; continue }
      if (text[i] === '}') { i++; return out }
      fail('expected , or }')
    }
  }

  function array(depth) {
    i++
    const out = []
    ws()
    if (text[i] === ']') { i++; return out }
    for (;;) {
      out.push(value(depth + 1))
      ws()
      if (text[i] === ',') { i++; continue }
      if (text[i] === ']') { i++; return out }
      fail('expected , or ]')
    }
  }

  function string() {
    const start = i
    i++
    for (;;) {
      if (i >= text.length) fail('unterminated string')
      const c = text.charCodeAt(i)
      if (c < 0x20) fail('control character in string')
      if (c === 0x22) { i++; break }
      if (c === 0x5c) {
        const e = text[i + 1]
        if (e === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) fail('bad \\u escape')
          i += 6
        } else if ('"\\/bfnrt'.includes(e)) {
          i += 2
        } else {
          fail('bad escape')
        }
        continue
      }
      i++
    }
    return JSON.parse(text.slice(start, i))
  }

  function number() {
    const m = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(text.slice(i))
    if (!m) fail('bad number')
    i += m[0].length
    const n = Number(m[0])
    if (!Number.isFinite(n)) fail('number out of range')
    return n
  }

  const result = value(1)
  ws()
  if (i !== text.length) fail('trailing data')
  return result
}
