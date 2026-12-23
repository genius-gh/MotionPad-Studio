// A new person's first check: each kit is made with `create` in a new folder, and then only the
// printed next steps are followed, in a shell, with `mpstudio` on the PATH.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { KITS } from '../src/core/create.js'
import { chrome, cleanEnv, CLI } from './helpers.mjs'
import { godotSkipReason, npmInstall, temp } from './kit-helpers.mjs'

const windows = process.platform === 'win32'
const noGodot = await godotSkipReason()

function installedStudio() {
  const bin = join(temp('first-bin'), 'bin')
  mkdirSync(bin)
  if (windows) writeFileSync(join(bin, 'mpstudio.cmd'), `@"${process.execPath}" "${CLI}" %*\r\n`)
  else {
    writeFileSync(join(bin, 'mpstudio'), `#!/bin/sh\nexec "${process.execPath}" "${CLI}" "$@"\n`)
    chmodSync(join(bin, 'mpstudio'), 0o755)
  }
  const env = cleanEnv()
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH')
  return { ...env, [key]: `${bin}${windows ? ';' : ':'}${env[key]}` }
}

for (const kit of Object.keys(KITS)) {
  const skip = !chrome ? 'no system Chrome' : kit === 'godot' && noGodot ? noGodot : false
  test(`${kit}: the printed next steps, followed one by one, end in a check that passes`, { skip, timeout: 900000 }, (t) => {
    const env = installedStudio()
    const parent = temp(`first-check-${kit}`)
    const shell = (command, cwd) => spawnSync(command, { cwd, env, encoding: 'utf8', shell: true, timeout: 600000 })
    const cmd = windows ? 'mpstudio.cmd' : 'mpstudio'
    const made = shell(`${cmd} create "My First Game" --kit ${kit}`, parent)
    assert.equal(made.status, 0, made.stdout + made.stderr)
    const steps = made.stdout.split(/\r?\n/).filter(l => l.startsWith('next: ')).map(l => l.slice(6))
    const cwd = join(parent, 'My First Game')
    let checked
    for (const step of steps) {
      const listing = /`([^`]*tags --group kind)`/.exec(step)
      if (step.startsWith('cd ')) assert.equal(step, 'cd "My First Game"'.replaceAll('"', windows ? '"' : "'"))
      else if (listing) {
        const r = shell(listing[1], cwd)
        assert.equal(r.status, 0, r.stderr)
        const id = /^ {2}\[ \] (\S+)/m.exec(r.stdout)[1]
        const file = join(cwd, 'game.json')
        writeFileSync(file, readFileSync(file, 'utf8').replace('"tags": []', `"tags": ["${id}"]`))
      } else if (step.startsWith('npm')) {
        if (!npmInstall(cwd)) return t.skip('npm could not install the kit\'s libraries (offline?)')
      } else if (/ check \./.test(step)) checked = shell(step.replace(/ {2,}\(.*$/, ''), cwd)
      else assert.match(step, / preview \./, `a step this test does not know: ${step}`)
    }
    assert.ok(checked, steps.join('\n'))
    assert.equal(checked.status, 0, checked.stdout + checked.stderr)
    assert.match(checked.stdout, /^PASS$/m)
  })
}
