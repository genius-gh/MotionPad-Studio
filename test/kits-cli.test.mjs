import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chrome, run } from './helpers.mjs'
import { playWithHostCaptain } from './host-captain.mjs'
import { STUDIO_ROOT, temp } from './kit-helpers.mjs'

test('create --kit webgl-3d --no-install writes the kit and does not touch npm', () => {
  const dir = join(temp('kit-cli3d'), 'my-game')
  const r = run(['create', dir, '--kit', 'webgl-3d', '--no-install'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /created my-game/)
  assert.doesNotMatch(r.stdout, /installing/)
  assert.equal(existsSync(join(dir, 'package.json')), true)
  assert.equal(existsSync(join(dir, 'node_modules')), false)
})

test('status names the kit and what builds it', () => {
  const web = join(temp('kit-status-web'), 'my-game')
  assert.equal(run(['create', web, '--kit', 'webgl-2d']).status, 0)
  const a = run(['status', web])
  assert.match(a.stdout, /kit webgl-2d/)
  assert.match(a.stdout, /not built, built by esbuild/)
  const godot = join(temp('kit-status-godot'), 'my-game')
  assert.equal(run(['create', godot, '--kit', 'godot']).status, 0)
  const b = run(['status', godot])
  assert.match(b.stdout, /kit godot/)
  assert.match(b.stdout, /not built, built by godot/)
})

test('the web kits\' menu speaks a language game.json declares, whatever the browser asks for', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const { readFileSync, writeFileSync } = await import('node:fs')
  const { chromium } = await import('playwright-core')
  const { launchBrowser } = await import('../src/core/check.js')
  const { folderSource, startGameServer } = await import('../src/core/server.js')
  const dir = join(temp('kit-language'), 'my-game')
  assert.equal(run(['create', dir, '--kit', 'webgl-2d']).status, 0)
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  const browser = await launchBrowser(chromium)
  const hint = async (languages, locale) => {
    writeFileSync(file, JSON.stringify({ ...config, languages }))
    const built = run(['build', dir])
    assert.equal(built.status, 0, built.stderr)
    const served = await startGameServer({ source: folderSource(join(dir, 'dist')), manifest: () => Buffer.from('{}') })
    const page = await (await browser.newContext({ locale })).newPage()
    await page.goto(served.url)
    // The kit writes the line at its first frame, which can come after the page has loaded.
    const text = await page.locator('#menu .hint > span[aria-label]').getAttribute('aria-label')
    await page.context().close()
    await served.close()
    return text
  }
  try {
    assert.match(await hint(['en'], 'zh-TW'), /^left = previous/, 'the kit\'s own text is English')
    assert.match(await hint(['en', 'zh-Hant'], 'zh-TW'), /^左＝上一個/)
    assert.match(await hint(['zh-Hant', 'ja'], 'en-US'), /^左＝上一個/, 'none that is asked for: the first declared')
  } finally {
    await browser.close()
  }
  const kit = (path) => readFileSync(join(STUDIO_ROOT, 'kits', path), 'utf8')
  const choice = (text) => text.slice(text.indexOf('// The hint bar speaks'), text.indexOf('const view = '))
  assert.ok(choice(kit('webgl/starter-2d/src/main.js')).length > 200)
  assert.equal(choice(kit('webgl/starter-3d/src/main.js')), choice(kit('webgl/starter-2d/src/main.js')))
  const [, tags] = /^const LANGUAGES := (\[.*\])$/m.exec(kit('godot/starter/project/scripts/board.gd'))
  assert.deepEqual(JSON.parse(tags), JSON.parse(kit('godot/starter/game.json')).languages)
})

test('webgl-2d kit: it follows the captain the host names, at once in a pause and in a round, and leads with the first to step where none is named or the runtime is older', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const dir = join(temp('kit-captain'), 'my-game')
  assert.equal(run(['create', dir, '--kit', 'webgl-2d']).status, 0)
  const built = run(['build', dir])
  assert.equal(built.status, 0, built.stderr)
  await playWithHostCaptain(dir)
})

// Windows PowerShell 5.1 refuses `&&`, and PowerShell runs the blocked .ps1 shim for a bare `mpstudio`.
const NEXT = process.platform === 'win32'
  ? /^next: cd \S+\r?\nnext: choose a Genre: `mpstudio\.cmd tags --group kind` .*\r?\nnext: mpstudio\.cmd check \. .*\r?\nnext: mpstudio\.cmd preview \. /m
  : /^next: cd \S+\nnext: choose a Genre: `mpstudio tags --group kind` .*\nnext: mpstudio check \. .*\nnext: mpstudio preview \. /m

test('create prints next steps with the command name, never a path or npm link, and leaves the rules block and the CLAUDE.md import', async () => {
  const { chmodSync, mkdirSync, readFileSync, writeFileSync } = await import('node:fs')
  const root = STUDIO_ROOT.replace(/[\\/]+$/, '')
  const empty = temp('hint-path')
  const a = run(['create', join(temp('hint-a'), 'g'), '--kit', 'webgl-2d'], { PATH: empty })
  assert.equal(a.status, 0, a.stderr)
  assert.match(a.stdout, NEXT)
  assert.match(a.stdout, /not on your PATH: install it with `npm install -g motionpad-studio` \(`npx -y -p motionpad-studio` runs a single command once\)/)
  assert.ok(!a.stdout.includes(root), 'no Studio path printed')
  assert.doesNotMatch(a.stdout, /npm link|clone/)

  const bin = temp('hint-bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'mpstudio'), '#!/bin/sh\n')
  chmodSync(join(bin, 'mpstudio'), 0o755)
  const projectDir = join(temp('hint-b'), 'g')
  const b = run(['create', projectDir, '--kit', 'webgl-2d'], { PATH: bin })
  assert.match(b.stdout, NEXT)
  assert.match(b.stdout, /mpstudio skill motionpad-game/)
  assert.doesNotMatch(b.stdout, /not on your PATH/)

  // The project's rules name skills by command, never by a path into the install.
  const agents = readFileSync(join(projectDir, 'AGENTS.md'), 'utf8')
  assert.doesNotMatch(agents, /\{\{/)
  assert.ok(!agents.includes(root), 'no Studio path in AGENTS.md')
  assert.match(agents, /<!-- motionpad:begin [^\n]*-->[\s\S]*`mpstudio skill <name>`[\s\S]*<!-- motionpad:end -->\n$/)
  assert.match(readFileSync(join(projectDir, 'CLAUDE.md'), 'utf8'), /^@AGENTS\.md$/m)
  assert.equal(existsSync(join(projectDir, '.mcp.json')), false, 'no MCP entry without --mcp')
})
