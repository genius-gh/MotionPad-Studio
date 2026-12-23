// The MCP server runs esbuild-wasm's service in a worker thread (src/mcp/bundler.mjs) by standing in
// for the one program that package starts. An update that starts it in another way has to fail here,
// not on the computer of someone without a `node` command.
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import { after, test } from 'node:test'
import * as esbuild from 'esbuild-wasm'
import { buildProject } from '../src/core/build.js'
import { readProjectConfig } from '../src/core/package.js'
import { startBundler, stopBundler } from '../src/mcp/bundler.mjs'
import { cleanProject } from './helpers.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

after(() => stopBundler())

test('esbuild-wasm still starts `node <package>/bin/esbuild --service=<version> --ping`, once, with its input and output piped', async () => {
  const { spawn } = childProcess
  const seen = []
  childProcess.spawn = (...args) => { seen.push(args); return spawn(...args) }
  try { await esbuild.initialize({}) } finally { childProcess.spawn = spawn }
  await esbuild.stop()
  assert.equal(seen.length, 1)
  const [command, [script, service, ...rest], options] = seen[0]
  assert.equal(command, 'node')
  assert.deepEqual([basename(script), basename(dirname(script)), basename(dirname(dirname(script)))], ['esbuild', 'bin', 'esbuild-wasm'])
  assert.match(service, /^--service=\d+\.\d+\.\d+$/)
  assert.deepEqual([rest, options.stdio], [['--ping'], ['pipe', 'pipe', 'inherit']])
})

test('through the worker no program is started, and a build, a comment-free transform and an error come out as before', async () => {
  const dir = cleanProject()
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'part.js'), 'export const big = "' + 'x'.repeat(300000) + '"\n')
  writeFileSync(join(dir, 'src', 'main.js'), 'import { big } from "./part.js"\nMotionPad.ready(big.length)\n')
  const game = join(dir, 'game.json')
  writeFileSync(game, JSON.stringify({ ...JSON.parse(readFileSync(game, 'utf8')), dist: 'out', build: { entries: ['src/main.js'] } }))
  const { spawn } = childProcess
  const started = []
  childProcess.spawn = (...args) => { started.push(args[0]); return spawn(...args) }
  try {
    startBundler()
    startBundler()
    const config = await readProjectConfig(dir)
    assert.deepEqual((await buildProject(config)).files, ['main.js'])
    assert.ok(readFileSync(join(dir, 'out', 'main.js'), 'utf8').includes('x'.repeat(300000)), 'more than one message long, and whole')
    assert.equal((await esbuild.transform('/* a */ let x = 1 // b', { minifyWhitespace: true })).code, 'let x=1;\n')
    writeFileSync(join(dir, 'src', 'main.js'), 'let x = ;\n')
    await assert.rejects(buildProject(config), /src\/main\.js:1: Unexpected ";"/)
    await stopBundler()
    startBundler()
    assert.equal((await esbuild.transform('let y = 2')).code, 'let y = 2;\n', 'it can be started again')
  } finally { childProcess.spawn = spawn }
  assert.deepEqual(started, [])
})
