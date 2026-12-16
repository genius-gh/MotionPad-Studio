import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createProject } from '../src/core/create.js'
import { initProject } from '../src/core/init.js'
import { compareVersions, runDoctor } from '../src/core/doctor.js'
import { VERSION } from '../src/core/package.js'
import { run } from './helpers.mjs'

const ROOT = new URL('../', import.meta.url)
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
const itemOf = (r, id) => r.items.find(i => i.id === id)

async function project(recorded) {
  const dir = join(temp('versions'), 'game')
  await createProject({ dir, kit: 'webgl-2d', title: 'Versions' })
  const path = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(path, 'utf8'))
  if (recorded === null) delete config.studio
  else config.studio.version = recorded
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`)
  return dir
}

const doctor = (options) => runDoctor({ keyFolder: temp('versions-key'), ...options })

test('versions order by number, and a pre-release comes before its release', () => {
  assert.ok(compareVersions('0.1.0', '0.2.0') < 0)
  assert.ok(compareVersions('0.10.0', '0.9.9') > 0)
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0)
  assert.ok(compareVersions('1.0.0-beta.1', '1.0.0') < 0)
  assert.equal(compareVersions('one', '1.0.0'), null)
})

test('doctor reports the tool version, and compares the skills only when it is given theirs', async () => {
  const plain = await doctor()
  assert.equal(itemOf(plain, 'studio-version').message, `mpstudio ${VERSION}`)
  assert.equal(itemOf(plain, 'skills-version'), undefined)
  assert.equal(itemOf(plain, 'project-kit'), undefined)
  assert.equal(itemOf(await doctor({ skillsVersion: VERSION }), 'skills-version').status, 'ok')
  const older = itemOf(await doctor({ skillsVersion: '0.0.1' }), 'skills-version')
  assert.equal(older.status, 'warn')
  assert.match(older.message, /skills .* older than the tools/)
  assert.match(older.next, /plugin update motionpad-studio@motionpad-studio/)
  const newer = itemOf(await doctor({ skillsVersion: '999.0.0' }), 'skills-version')
  assert.equal(newer.status, 'warn')
  assert.match(newer.message, /tools .* older than the skills/)
  assert.match(newer.next, /git pull/)
  assert.equal(itemOf(await doctor({ skillsVersion: 'x\u001b[2J' }), 'skills-version').message.includes('\u001b'), false)
})

test('doctor compares the project\'s kit record and points at upgrade, plan first', async () => {
  assert.equal(itemOf(await doctor({ projectDir: await project(VERSION) }), 'project-kit').status, 'ok')
  for (const recorded of ['0.0.1', null]) {
    const item = itemOf(await doctor({ projectDir: await project(recorded) }), 'project-kit')
    assert.equal(item.status, 'warn', String(recorded))
    assert.match(item.next, /mpstudio upgrade <dir>.*--apply/)
  }
  const ahead = itemOf(await doctor({ projectDir: await project('999.0.0') }), 'project-kit')
  assert.match(ahead.message, /newer than these tools/)
  assert.match(ahead.next, /Update the tools: run `npm install -g motionpad-studio@latest`/)
  assert.equal(itemOf(await doctor({ projectDir: temp('versions-empty') }), 'project-kit').status, 'warn')
})

test('mpstudio doctor <dir> --skills-version: the comparison is in the JSON, and a version warning does not fail it', async () => {
  const dir = await project('0.0.1')
  const r = run(['doctor', dir, '--skills-version', '0.0.1', '--json', '--key-dir', join(temp('versions-cli'), 'k')])
  const j = JSON.parse(r.stdout)
  assert.equal(itemOf(j, 'skills-version').status, 'warn')
  assert.equal(itemOf(j, 'project-kit').status, 'warn')
  assert.ok(!j.items.some(i => ['skills-version', 'project-kit', 'studio-version'].includes(i.id) && i.status === 'fail'))
})

test('the entry skill states the package version and runs doctor with it first', () => {
  const skill = readFileSync(new URL('skills/motionpad-game/SKILL.md', ROOT), 'utf8')
  assert.ok(skill.includes(`These skills are version ${VERSION}.`))
  assert.ok(skill.includes(`mpstudio doctor --skills-version ${VERSION}`))
  assert.ok(skill.includes(`skillsVersion: "${VERSION}"`))
  assert.ok(skill.indexOf('--skills-version') < skill.indexOf('## The flow'))
  assert.match(skill, /mpstudio upgrade <dir>.*without `--apply` first/s)
})

test('CHANGELOG.md has an entry for the package version that says what an older project should do', () => {
  const log = readFileSync(new URL('CHANGELOG.md', ROOT), 'utf8')
  const heading = log.split('\n').find(l => l.startsWith('## ['))
  assert.ok(heading?.startsWith(`## [${VERSION}]`), heading)
  const start = log.indexOf(heading)
  const next = log.indexOf('\n## [', start + 1)
  const entry = log.slice(start, next === -1 ? undefined : next)
  assert.match(entry, /### What an older project should do/)
})

test('doctor says whether the project has this version\'s rules block, and how to get it', async () => {
  const dir = await project(VERSION)
  assert.equal(itemOf(await doctor({ projectDir: dir }), 'project-rules').status, 'ok')
  const path = join(dir, 'AGENTS.md')
  const current = readFileSync(path, 'utf8')
  writeFileSync(path, current.replace(/<!-- motionpad:begin \S+/, '<!-- motionpad:begin 0.0.1').replace('## MotionPad floor-mat game', '## Old rules'))
  const old = itemOf(await doctor({ projectDir: dir }), 'project-rules')
  assert.equal(old.status, 'warn')
  assert.match(old.message, /from Studio 0\.0\.1/)
  assert.match(old.next, /mpstudio init <dir>/)
  await initProject({ dir, remove: true })
  const missing = itemOf(await doctor({ projectDir: dir }), 'project-rules')
  assert.equal(missing.status, 'warn')
  assert.match(missing.message, /no rules block/)
  writeFileSync(path, `${readFileSync(path, 'utf8')}<!-- motionpad:begin x -->\n<!-- motionpad:begin y -->\n`)
  const broken = itemOf(await doctor({ projectDir: dir }), 'project-rules')
  assert.equal(broken.status, 'warn')
  assert.match(broken.next, /--dry-run/)
  assert.equal(itemOf(await doctor({}), 'project-rules'), undefined)
})
