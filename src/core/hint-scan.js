// Text a player reads, and browser calls, that work in the keyboard preview but not on the mat in
// a compatible app: a cell number in a hint, a keyboard instruction, a fullscreen or dialog call.
// This is a pattern scan of the built html and js, so it reads what a bundle carries (escaped
// strings included) and cannot tell a library's strings from the game's; the patterns are narrow
// for that reason. Text inside a Godot .pck is not read.

// N is 1 to 9 with no digit next to it: "4 + 6 同時", "4 號格", "cell 7", "step on 4".
const DIGIT = '(?<![\\d.])[1-9](?!\\d|\\.\\d)'
const AND = '(?:\\s*(?:[+＋&＆、,，]|和|與|与|跟)\\s*|\\s+and\\s+)'
const CELL_PATTERNS = [
  new RegExp(`${DIGIT}${AND}${DIGIT}\\s*(?:號格?|号格?)?\\s*(?:同時|同时|一起|together|at once|simultaneously)`, 'i'),
  new RegExp(`(?:同時|同时|一起)\\s*(?:踩|踏|按)?\\s*${DIGIT}${AND}${DIGIT}`),
  new RegExp(`${DIGIT}\\s*(?:號|号)\\s*(?:格|方塊|方块|踏板)`),
  new RegExp(`第\\s*${DIGIT}\\s*格`),
  // 格 on its own, not the end of a word such as 價格 (price).
  new RegExp(`(?<![\\u3400-\\u9fff])格\\s*${DIGIT}`),
  new RegExp(`\\b(?:cell|tile|square)(?:\\s+|\\s*#\\s*|\\s*no\\.\\s*)${DIGIT}`, 'i'),
  // Not "Step 1: ...", "step 2 of 3", "step 3 times".
  new RegExp(`\\bstep\\s+(?:on\\s+)?${DIGIT}(?!\\s*(?:[:/)]|of\\b|times?\\b|x\\b|steps?\\b|more\\b|seconds?\\b|s\\b))`, 'i'),
]
const KEYBOARD_PATTERNS = [
  /方向鍵|方向键|空白鍵|空白键|空格鍵|空格键|Enter\s*鍵|Enter\s*键/,
  /\bWASD\b/,
  /\barrow[ -]?keys?\b/i,
  /\bspace ?bar\b/i,
  /\bpress (?:the )?(?:enter|return|space|esc|escape|shift|tab)\b/i,
  /按\s*(?:下\s*)?(?:Enter|Return|Space|Esc|Shift|空白|空格)/i,
]
// A call or feature test of a browser feature an app does not give a game. `prompt(` and friends
// only as a bare or window. call, not as a method or a definition of the same name.
const API_PATTERNS = [
  ['fullscreen', /\b(?:webkit|moz|ms)?[rR]equestFull[sS]creen\b/g],
  ['pointer lock', /\brequestPointerLock\b/g],
  ['window.open', /\bwindow\s*\.\s*open\s*\(/g],
  ['a dialog', /(?:\bwindow\s*\.\s*|(?<![.\w$]))(?:alert|confirm|prompt)\s*\(/g],
]
// Godot's engine runtime (index.js) is not the game's code: it holds the engine's own fullscreen,
// pointer lock and stdin prompt, which a game exported with the kits never reaches.
const GODOT_ENGINE = /\bGODOT_CONFIG\b|\bGodot(?:DisplayScreen|Config|AudioWorklet)\b/
const PER_FILE = 5

const decode = (s) => s.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g, (all, a, b, c) => {
  const n = parseInt(a ?? b ?? c, 16)
  // A control character stays escaped so line numbers do not move.
  return n < 0x20 || n > 0x10ffff ? all : String.fromCodePoint(n)
})

const lineAt = (text, index) => (index < 0 ? undefined : text.slice(0, index).split('\n').length)

// Player-facing text of an html file, one entry per line: text between tags and the alt, title,
// aria-label and placeholder attributes; script, style and comments become blank lines.
function htmlTexts(text) {
  const blank = (m) => m.replace(/[^\n]/g, ' ')
  const body = text.replace(/<!--[\s\S]*?-->/g, blank).replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, blank)
  const out = []
  body.split('\n').forEach((line, i) => {
    const attrs = [...line.matchAll(/\b(?:alt|title|aria-label|placeholder)\s*=\s*(["'])(.*?)\1/gi)].map(m => m[2])
    const visible = line.replace(/<[^>]*>/g, ' ')
    for (const t of [visible, ...attrs]) if (t.trim()) out.push({ text: t, line: i + 1 })
  })
  return out
}

// String literals of comment-free js (as esbuild prints it), each with the text before it on its
// line so a console call can be skipped.
const STRING = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g

function jsStrings(code) {
  const out = []
  for (const m of code.matchAll(STRING)) {
    const before = code.slice(Math.max(0, m.index - 80), m.index)
    if (/\bconsole\s*\.\s*\w+\s*\([^;)]*$/.test(before)) continue
    out.push(decode(m[1] ?? m[2] ?? m[3]))
  }
  return out
}

function firstMatch(text, patterns) {
  for (const p of patterns) {
    const m = p.exec(text)
    if (m) return m
  }
  return null
}

/**
 * The hint and browser-feature findings for one html or js file. `code` is the js with comments
 * removed (the text itself for html). Returns [{ code, message, file, line?, key }].
 */
export function hintFindings(path, original, code = original) {
  const html = path.endsWith('.html')
  const found = []
  const decoded = decode(original)
  const cursor = new Map()
  // The line of a matched piece in the file as written, searching on from the last hit of the same piece.
  const locate = (piece) => {
    const from = cursor.get(piece) ?? 0
    const at = decoded.indexOf(piece, from)
    if (at >= 0) cursor.set(piece, at + piece.length)
    return lineAt(decoded, at)
  }
  // The whole quoted string is looked for first, so a comment holding the same words does not take the line.
  const lineOf = (text, piece) => {
    const quoted = ['"', "'", '`'].map(q => q + text + q).find(q => decoded.includes(q))
    return locate(quoted ?? piece)
  }
  const texts = html ? htmlTexts(decoded) : jsStrings(code).map(text => ({ text }))
  const counts = { W_TEXT_CELL_NUMBER: 0, W_TEXT_KEYBOARD_ONLY: 0, W_APP_UNSUPPORTED_API: 0 }
  const push = (codeName, message, line) => {
    counts[codeName]++
    if (counts[codeName] > PER_FILE) return
    found.push({ code: codeName, message, file: path, line, key: `${codeName}|${path}:${line ?? message}` })
  }
  for (const { text, line } of texts) {
    const snippet = (m) => text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).replace(/\s+/g, ' ').trim()
    const cell = firstMatch(text, CELL_PATTERNS)
    if (cell) push('W_TEXT_CELL_NUMBER', `${path}: player-facing text names a cell by number: "${snippet(cell)}"`, line ?? lineOf(text, cell[0]))
    const key = firstMatch(text, KEYBOARD_PATTERNS)
    if (key) push('W_TEXT_KEYBOARD_ONLY', `${path}: player-facing text names keyboard keys: "${snippet(key)}"; on the mat in a compatible app there is no keyboard`, line ?? lineOf(text, key[0]))
  }
  if (!html && !GODOT_ENGINE.test(code)) {
    // Words in strings ("step front to confirm") are not calls.
    const bare = code.replace(STRING, (m) => m.replace(/[^\n]/g, ' '))
    // A game that defines its own confirm() or prompt() calls that, not the browser's.
    const own = new Set([...bare.matchAll(/\b(?:function\s*\*?\s*|(?:const|let|var)\s+)(alert|confirm|prompt)\b/g)].map(m => m[1]))
    for (const [label, pattern] of API_PATTERNS) {
      for (const m of bare.matchAll(pattern)) {
        const after = bare.slice(m.index + m[0].length, m.index + m[0].length + 200)
        if (label === 'a dialog' && !/^window/.test(m[0]) && (own.has(m[0].replace(/\s*\($/, '')) || /^[^()]*\)\s*\{/.test(after))) continue
        const name = m[0].replace(/\s+/g, '').replace(/\($/, '')
        push('W_APP_UNSUPPORTED_API', `${path}: calls ${name} (${label}); a compatible app does not support it, so it does nothing there or fails`, decoded.includes(m[0]) ? locate(m[0]) : locate(name.replace(/^window\./, '')))
      }
    }
  }
  for (const [codeName, n] of Object.entries(counts)) {
    if (n > PER_FILE) {
      const last = found.filter(f => f.code === codeName).at(-1)
      last.message += ` (and ${n - PER_FILE} more like this in ${path})`
    }
  }
  return found
}
