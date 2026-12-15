// The static scan for text and browser calls that work in the keyboard preview but not on the mat
// in a compatible app: cell numbers and keyboard keys in player-facing text, fullscreen and dialogs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { staticChecks } from '../src/core/check.js'

const scan = async (files) => (await staticChecks(new Map(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)])))).findings
const codes = (findings, code) => findings.filter(f => f.code === code)

test('a cell number in a string or in html text is a warning with file and line', async () => {
  const js = [
    'const a = 1',
    'hint.textContent = "4 + 6 同時踩"',
    "const b = '踩 3 號格開始'",
    'const c = `Step on 7 to jump`',
    "label('cell 2 = OK')",
    "const d = '第 9 格'",
  ].join('\n')
  const html = '<!doctype html>\n<p>格 4 是出口</p>\n<p>tile #8</p>\n'
  const found = await scan({ 'main.js': js, 'index.html': html })
  const cells = codes(found, 'W_TEXT_CELL_NUMBER')
  assert.deepEqual(cells.map(f => `${f.file}:${f.line}`).sort(), ['index.html:2', 'index.html:3', 'main.js:2', 'main.js:3', 'main.js:4', 'main.js:5', 'main.js:6'])
  for (const f of cells) assert.equal(f.severity, 'warning')
  assert.match(cells.find(f => f.line === 2 && f.file === 'main.js').message, /4 \+ 6 同時/)
})

test('a bundle with escaped text is read the same way', async () => {
  const found = await scan({ 'main.js': 'var a="4 + 6 \\u540C\\u6642";\nvar b="\\u65B9\\u5411\\u9375\\u79FB\\u52D5";' })
  assert.equal(codes(found, 'W_TEXT_CELL_NUMBER')[0].line, 1)
  assert.equal(codes(found, 'W_TEXT_KEYBOARD_ONLY')[0].line, 2)
})

test('numbers that are not cells are not reported', async () => {
  const js = [
    "const a = 'Step 1: stand still'",
    "const b = 'step 2 of 3'",
    "const c = 'step 3 times'",
    "const d = '價格 5 元'",
    "const e = 'Level 4'",
    "const f = 'cell 12'",
    "const g = 'tiles: 4'",
    "const h = 'player 1 and 2'",
    "console.log('cell 4 down')",
    '// cell 4 in a comment',
    'const i = cell + 4',
  ].join('\n')
  const found = await scan({ 'main.js': js, 'index.html': '<!-- 4 號格 -->\n<p>Round 2</p>\n' })
  assert.deepEqual(codes(found, 'W_TEXT_CELL_NUMBER'), [])
})

test('keyboard wording is a warning that says to show it only for the keyboard source', async () => {
  const js = ["const a = '方向鍵或 WASD 移動'", "const b = 'Use the arrow keys'", "const c = 'Press Enter to start'", "const d = '按 Enter 開始'", "const e = 'Hit the space bar'"].join('\n')
  const found = codes(await scan({ 'main.js': js }), 'W_TEXT_KEYBOARD_ONLY')
  assert.deepEqual(found.map(f => f.line), [1, 2, 3, 4, 5])
  assert.match(found[0].next, /MotionPad\.source === 'keyboard'/)
  assert.match(found[0].next, /Q W E \/ A S D \/ Z X C/)
})

test('touch wording, key names in code and comments are not keyboard warnings', async () => {
  const js = [
    "const a = 'Tap the screen to choose'",
    "const b = '點螢幕選擇'",
    "if (e.code === 'ArrowUp' || e.key === 'Enter') go()",
    '// WASD and arrow keys in a comment',
    "const c = 'wasd'",
    "const d = 'Press a tile to start'",
  ].join('\n')
  assert.deepEqual(codes(await scan({ 'main.js': js, 'index.html': '<p>Touch to start</p>' }), 'W_TEXT_KEYBOARD_ONLY'), [])
})

test('fullscreen, pointer lock, window.open and dialogs in the source are warnings', async () => {
  const js = [
    "document.addEventListener('keydown', e => { if (e.key === 'f') document.documentElement.requestFullscreen() })",
    'canvas.webkitRequestFullscreen?.()',
    'canvas.requestPointerLock()',
  ].join('\n')
  const more = ["window.open('help.html')", "if (confirm('Quit?')) quit()", "window.alert('saved')"].join('\n')
  const found = codes(await scan({ 'main.js': js, 'more.js': more }), 'W_APP_UNSUPPORTED_API')
  assert.deepEqual(found.map(f => `${f.file}:${f.line}`), ['main.js:1', 'main.js:2', 'main.js:3', 'more.js:1', 'more.js:2', 'more.js:3'])
  assert.match(found[0].message, /requestFullscreen/)
  assert.equal(found[0].category, 'browser')
})

test('methods and definitions with a dialog name, and the Godot engine runtime, are not reported', async () => {
  const js = ['ui.confirm(choice)', 'class Menu { prompt(text) { return text } }', 'function alert(x) { show(x) }', 'const isFull = !!document.fullscreenElement'].join('\n')
  assert.deepEqual(codes(await scan({ 'main.js': js }), 'W_APP_UNSUPPORTED_API'), [])
  const engine = 'const Engine = (function () { /* GODOT_CONFIG */ const c = {}; canvas.requestPointerLock(); el.requestFullscreen(); window.prompt("Input: ") })()'
  assert.deepEqual(codes(await scan({ 'index.js': engine.replace('/* GODOT_CONFIG */', 'var GODOT_CONFIG = {};') }), 'W_APP_UNSUPPORTED_API'), [])
})

test('each code is capped per file and says how many more there are', async () => {
  const js = Array.from({ length: 8 }, (_, i) => `const s${i} = 'cell ${i + 1}'`).join('\n')
  const found = codes(await scan({ 'main.js': js }), 'W_TEXT_CELL_NUMBER')
  assert.equal(found.length, 5)
  assert.match(found[4].message, /and 3 more like this in main\.js/)
})

test('a dialog word inside a string, and a game\'s own confirm(), are not browser calls', async () => {
  const js = ["const hint = 'Step front to confirm (or tap)'", 'function confirm(id) { pick(id) }', "confirm('normal')", "const prompt = (t) => show(t); prompt('Ready?')"].join('\n')
  assert.deepEqual(codes(await scan({ 'main.js': js }), 'W_APP_UNSUPPORTED_API'), [])
  assert.equal(codes(await scan({ 'main.js': "function confirm(id) { pick(id) }\nwindow.confirm('Quit?')" }), 'W_APP_UNSUPPORTED_API')[0].line, 2)
})

test('a number at the end of a sentence counts, and a comment with the same words does not take the line', async () => {
  const js = ['// cell 4', "const a = 'Go to cell 7.'", "const b = 'cell 4'", "const c = 'speed 1.5'"].join('\n')
  const found = codes(await scan({ 'main.js': js }), 'W_TEXT_CELL_NUMBER')
  assert.deepEqual(found.map(f => f.line), [2, 3])
})

test('the Godot engine runtime as exported is skipped', async () => {
  const engine = 'var Godot=(()=>{const GodotDisplayScreen={ full: function () { canvas.requestFullscreen(); canvas.requestPointerLock(); window.prompt("Input: ") } }; return GodotDisplayScreen})()'
  assert.deepEqual(codes(await scan({ 'index.js': engine }), 'W_APP_UNSUPPORTED_API'), [])
})

test('hint warnings do not use up the external URL list, and css is not read as text', async () => {
  const files = Object.fromEntries(Array.from({ length: 8 }, (_, f) => [`m${f}.js`, Array.from({ length: 5 }, (_, i) => `const s${i} = 'cell ${i + 1}'`).join('\n')]))
  files['z.js'] = Array.from({ length: 3 }, (_, i) => `const u${i} = 'https://example.com/${i}'`).join('\n')
  files['style.css'] = '.x::after { content: "cell 4 = WASD" }'
  const found = await scan(files)
  assert.equal(codes(found, 'W_TEXT_CELL_NUMBER').length, 40)
  assert.equal(codes(found, 'W_EXTERNAL_URL').length, 3)
  assert.ok(!found.some(f => f.file === 'style.css'))
})
