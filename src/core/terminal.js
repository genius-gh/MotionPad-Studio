// The one place text that came from a project, a file or an error is made safe for a terminal.
// Everything the command line prints that such text could reach goes through plain() or wrapped().

// Control characters, line and paragraph separators, zero-width and direction-changing marks, and
// the "tag" characters that render as nothing. The joiner and non-joiner (U+200D, U+200C) are not
// here: emoji sequences and several scripts need them.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffc\u{e0000}-\u{e007f}]+/gu

/** `text` cut to at most `max` UTF-16 units without leaving half of a surrogate pair. */
function cut(text, max) {
  if (text.length <= max) return text
  const high = text.charCodeAt(max - 1)
  return text.slice(0, high >= 0xd800 && high <= 0xdbff ? max - 1 : max)
}

/** Spaces at either end of a name are shown as a visible mark, so "a" and "a " never print alike. */
const showEdges = (text) => text.replace(/^ +| +$/g, (run) => '␠'.repeat(run.length))

/** Project text for a terminal: no line breaks and no control or direction-changing characters. */
export function plain(value, max = 200, { keepEdges = false } = {}) {
  const spaced = String(value).replace(UNSAFE, ' ')
  const text = keepEdges ? showEdges(spaced) : spaced.trim()
  return text.length > max ? `${cut(text, max)}...` : text
}

/** One line for a terminal: unsafe characters (a line break included) become spaces; nothing is trimmed or cut. */
export const safeLine = (value) => String(value).replace(UNSAFE, ' ')

const FINGERPRINT = /^(?:[0-9a-f]{4} ){7}[0-9a-f]{4}$/

/** A key fingerprint as this tool writes it, or a fixed phrase when the value is anything else. */
export function fingerprintText(value) {
  return typeof value === 'string' && FINGERPRINT.test(value) ? value : '(unreadable fingerprint)'
}

/** `plain` text cut into lines of at most `width` characters, never shortened: the continuation lines are indented. */
export function wrapped(value, width = 96) {
  const text = plain(value, Infinity, { keepEdges: true })
  const lines = []
  for (let i = 0; i < text.length;) {
    let piece = cut(text.slice(i), width)
    if (piece === '') piece = String.fromCodePoint(text.codePointAt(i))
    lines.push(piece)
    i += piece.length
  }
  return lines.length ? lines.map((l, i) => (i === 0 ? l : `  ${l}`)) : ['']
}
