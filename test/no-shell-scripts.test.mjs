// Windows only: the three scripts of skills/motionpad-game/references/no-shell.md, taken from the page
// and started the way a double click starts them (cmd /c with the file's full path), in a game folder
// whose path has spaces and Chinese characters, with the line ends a chat gives a file.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { readPackage } from '../src/core/zip-read.js'
import { chrome, CLI, cleanEnv, cleanProject } from './helpers.mjs'

const skip = process.platform !== 'win32' ? 'Windows only' : chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-scripts-${name}-`))
const page = readFileSync(new URL('../skills/motionpad-game/references/no-shell.md', import.meta.url), 'utf8')
const script = (name) => new RegExp(`^\`\`\`bat ${name.replace('.', '\\.')}\\n([\\s\\S]*?)^\`\`\`$`, 'm').exec(page)[1]

test('the three scripts run as a person starts them, and their logs say what an AI needs', { skip, timeout: 1200000 }, async () => {
  const bin = join(temp('path'), '工具 夾')
  mkdirSync(bin)
  writeFileSync(join(bin, 'mpstudio.cmd'), `@ECHO off\r\n"${process.execPath}" "${CLI}" %*\r\n`)
  const game = join(temp('games'), '我的 遊戲')
  renameSync(cleanProject(), game)
  const env = cleanEnv({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
  const path = Object.keys(env).find((k) => k.toUpperCase() === 'PATH')
  env[path] = `${bin}${delimiter}${env[path]}`
  const start = (name, eol) => {
    writeFileSync(join(game, name), script(name).replaceAll('\n', eol))
    const r = spawnSync('cmd.exe', ['/d', '/c', `""${join(game, name)}" "`], { env, cwd: tmpdir(), encoding: 'utf8', input: '', windowsVerbatimArguments: true, timeout: 400000 })
    assert.equal(r.error, undefined)
    return { ...r, log: readFileSync(join(game, name.replace('.cmd', '.log')), 'utf8') }
  }

  const check = start('1-check.cmd', '\n')
  assert.match(check.stdout, /Done\. The result is in 1-check\.log/)
  assert.ok(check.log.includes(join(bin, 'mpstudio.cmd')), check.log)
  assert.match(check.log, /== which mpstudio runs: the first line *\r?\n.*\r?\n\d+\.\d+\.\d+/)
  assert.match(check.log, /== node *\r?\nv\d+/)
  assert.match(check.log, /\[ok\] studio-version/)
  assert.match(check.log, /^PASS\r?$/m)
  assert.match(check.log, /== exit code 0/)

  const preview = start('2-preview.cmd', '\r\n')
  assert.match(preview.log, /^open http:\/\/127\.0\.0\.1:\d+\//m)
  const open = preview.log.split(/\r?\n/).find((l) => l.startsWith('open '))
  assert.ok(preview.stdout.includes(open), 'the window shows the log')
  await assert.rejects(fetch(open.split(' ')[1]), 'the preview still runs after the person pressed a key')

  const done = start('3-export.cmd', '\n')
  assert.match(done.log, /^exported: clean\.mpsg\r?$/m, done.log)
  assert.match(done.log, /^next: Back up the author key/m)
  assert.match(done.stdout, /^next: Upload clean\.mpsg yourself/m)
  assert.ok(!done.log.includes(tmpdir()) && !done.log.includes('PRIVATE'), 'no folder and no key in the export log')
  assert.ok(existsSync(join(game, 'clean.mpsg')) && readPackage(readFileSync(join(game, 'clean.mpsg'))).ok)
})
