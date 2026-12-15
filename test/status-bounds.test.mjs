import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { staticChecks } from '../src/core/check.js'
import { cleanProject } from './helpers.mjs'

const enc = (s) => Buffer.from(s)

test('XML namespace names are not reported as external URLs; real addresses still are', async () => {
  const files = new Map([
    ['index.html', enc('<!doctype html><title>t</title><script src="main.js"></script>')],
    ['main.js', enc('const a = "http://www.w3.org/1999/xhtml"; const b = "http://www.w3.org/2000/svg"; const c = "https://example.com/data.json"; const d = "http://www.w3.org/2000/svg/evil.js"')],
  ])
  const r = await staticChecks(files)
  const urls = r.findings.filter(f => f.code === 'W_EXTERNAL_URL').map(f => f.message)
  assert.equal(urls.some(m => m.includes('1999/xhtml')), false)
  assert.equal(urls.some(m => m.endsWith('2000/svg')), false)
  assert.equal(urls.some(m => m.includes('example.com')), true)
  assert.equal(urls.some(m => m.includes('evil.js')), true)
})

test('status returns when the last report is a pipe or far too large', { skip: process.platform === 'win32' }, () => {
  const dir = cleanProject()
  mkdirSync(join(dir, '.mpstudio', 'check'), { recursive: true })
  assert.equal(spawnSync('mkfifo', [join(dir, '.mpstudio', 'check', 'report.json')]).status, 0)
  const code = `import('${new URL('../src/core/project-check.js', import.meta.url).href}').then(async m => { const s = await m.projectStatus(process.argv[1], { keyFolder: process.argv[2] }); console.log(String(s.lastCheck)) })`
  const r = spawnSync(process.execPath, ['-e', code, dir, mkdtempSync(join(tmpdir(), 'mpstudio-key-'))], { timeout: 20000, encoding: 'utf8', env: { ...process.env, MPSTUDIO_STATE_DIR: mkdtempSync(join(tmpdir(), 'mpstudio-state-')) } })
  assert.equal(r.signal, null, 'status must not hang on a pipe')
  assert.match(r.stdout, /null/, r.stderr)
})
