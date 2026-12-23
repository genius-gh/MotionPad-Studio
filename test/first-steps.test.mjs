// What `create` prints next leads a new person to a first check that passes: the Genre comes first,
// with the command that lists the ids. test/first-check.test.mjs runs the printed steps with Chrome.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { KITS, nextSteps } from '../src/core/create.js'
import { tagFindings } from '../src/core/tags.js'
import { cleanEnv, run } from './helpers.mjs'
import { STUDIO_ROOT, temp } from './kit-helpers.mjs'

const windows = process.platform === 'win32'
const cmd = windows ? 'mpstudio.cmd' : 'mpstudio'
const nextLines = (stdout) => stdout.split(/\r?\n/).filter(l => l.startsWith('next: ')).map(l => l.slice('next: '.length))

test('after create the Genre comes before check, with the command that lists the ids, and nothing printed before it is needed later', () => {
  for (const kit of Object.keys(KITS)) {
    const dir = join(temp(`first-${kit}`), 'my-game')
    const made = run(['create', dir, '--kit', kit, '--no-install'])
    assert.equal(made.status, 0, made.stderr)
    const steps = nextLines(made.stdout)
    const at = (part) => steps.findIndex(s => s.includes(part))
    assert.ok(steps[0].startsWith('cd '), steps[0])
    assert.ok(at(`\`${cmd} tags --group kind\``) > 0, steps.join('\n'))
    assert.ok(at(`\`${cmd} tags --group kind\``) < at(`${cmd} check .`), 'the Genre is chosen before the first check')
    assert.ok(at(`${cmd} check .`) < at(`${cmd} preview .`), 'preview keeps the terminal, so it is last')
    assert.equal(at('npm') > 0, kit === 'webgl-3d', 'the libraries are a step of their own when they were not installed')
    if (kit === 'webgl-3d') assert.ok(at('npm') < at(`${cmd} check .`))
    assert.equal(steps.join('\n').includes('mpstudio doctor') || steps.join('\n').includes('mpstudio.cmd doctor'), kit === 'godot')

    // Doing what the Genre step says, with an id the printed command lists, is enough for the tag rule.
    const listed = run(['tags', dir, '--group', 'kind'])
    const id = /^ {2}\[ \] (\S+)/m.exec(listed.stdout)[1]
    const file = join(dir, 'game.json')
    writeFileSync(file, readFileSync(file, 'utf8').replace('"tags": []', `"tags": ["${id}"]`))
    assert.deepEqual(tagFindings(JSON.parse(readFileSync(file, 'utf8')).tags), [])
  }
})

test('the example in the Genre step is a Genre tag', () => {
  const step = nextSteps({ dir: 'g', kit: 'webgl-2d' }).find(s => s.includes('tags --group kind'))
  assert.deepEqual(tagFindings(JSON.parse(/"tags": (\[.*?\])/.exec(step)[1])), [])
})

test('the cd step goes to the new folder as a shell reads it, spaces and quotes included', { skip: windows ? 'a POSIX shell' : false }, () => {
  const parent = temp('first-cd')
  for (const name of ['my-game', 'My Game', "it's $HOME", '跳格子']) {
    const dir = join(parent, name)
    const [cd] = nextSteps({ dir, kit: 'webgl-2d', platform: 'linux' })
    spawnSync('mkdir', [dir])
    const r = spawnSync('/bin/sh', ['-c', `${cd} && pwd`], { encoding: 'utf8', env: cleanEnv() })
    assert.equal(r.status, 0, `${cd}: ${r.stderr}`)
    assert.ok(r.stdout.trimEnd().endsWith(`/${name}`), r.stdout)
  }
  assert.equal(nextSteps({ dir: 'my-game', kit: 'webgl-2d', platform: 'linux' })[0], 'cd my-game')
  assert.equal(nextSteps({ dir: 'My Game', kit: 'webgl-2d', platform: 'win32' })[0], 'cd "My Game"')
})

test('on Windows every step is one command PowerShell runs: the .cmd names, no &&', () => {
  const steps = nextSteps({ dir: 'g', kit: 'webgl-3d', installed: false, platform: 'win32' })
  assert.ok(steps.some(s => s.startsWith('npm.cmd install')))
  for (const s of steps) {
    assert.doesNotMatch(s, /&&/)
    assert.doesNotMatch(s, /\b(mpstudio|npm) /, s)
  }
})

test('the README quickstart has the Genre before check too', () => {
  const text = readFileSync(join(STUDIO_ROOT, 'README.md'), 'utf8')
  const quickstart = text.slice(text.indexOf('## Quickstart'), text.indexOf('## How it works'))
  assert.ok(quickstart.indexOf('mpstudio tags --group kind') > quickstart.indexOf('mpstudio create'))
  assert.ok(quickstart.indexOf('mpstudio tags --group kind') < quickstart.indexOf('mpstudio check'))
})
