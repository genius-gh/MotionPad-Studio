import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { createProject, kitHash } from '../src/core/create.js'
import { initProject } from '../src/core/init.js'
import { VERSION } from '../src/core/package.js'
import { applyUpgrade, lineDiff, upgradePlan } from '../src/core/upgrade.js'
import { connectMcp, run } from './helpers.mjs'
import { STUDIO_ROOT, temp } from './kit-helpers.mjs'

const gameJson = (dir) => JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'))
const setGameJson = (dir, config) => writeFileSync(join(dir, 'game.json'), `${JSON.stringify(config, null, 2)}\n`)
const statusOf = (plan, path) => plan.files.find(f => f.path === path)?.status
const FAKE = '0'.repeat(32)

async function fresh(name, kit = 'webgl-2d') {
  const dir = join(temp(`upgrade-${name}`), 'game')
  await createProject({ dir, kit, title: 'Upgrade Test' })
  return dir
}

test('create records the version, the kit and a fingerprint pair for every kit file but game.json', async () => {
  const dir = await fresh('record')
  const { studio } = gameJson(dir)
  assert.equal(studio.version, VERSION)
  assert.equal(studio.kit, 'webgl-2d')
  assert.ok(!('game.json' in studio.files))
  assert.ok(studio.files['src/main.js'] && studio.files['.gitignore'] && studio.files['AGENTS.md'])
  // AGENTS.md gets the title filled in and, from init, the rules block; the fingerprint leaves the block out.
  assert.notEqual(studio.files['AGENTS.md'].kit, studio.files['AGENTS.md'].project)
  assert.match(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), /<!-- motionpad:begin /)
  assert.ok(!('CLAUDE.md' in studio.files), 'CLAUDE.md is init\'s, not the kit\'s')
  assert.ok(!JSON.stringify(studio).includes(STUDIO_ROOT.replace(/[\\/]+$/, '')), 'the Studio folder is not recorded')
  assert.equal(studio.files['src/main.js'].project, kitHash('main.js', readFileSync(join(dir, 'src', 'main.js'))))
})

test('a project nobody changed plans nothing, and the plan writes nothing', async () => {
  const dir = await fresh('unchanged', 'webgl-3d')
  const before = readFileSync(join(dir, 'game.json'), 'utf8')
  const plan = await upgradePlan(dir)
  assert.equal(plan.recorded, VERSION)
  assert.ok(plan.files.every(f => f.status === 'current'), JSON.stringify(plan.counts))
  assert.equal(readFileSync(join(dir, 'game.json'), 'utf8'), before)
  const r = run(['upgrade', dir])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /up to date: nothing to do/)
})

test('a file the author changed is kept when the kit did not change it, and is a conflict with a diff when it did; neither is written', async () => {
  const dir = await fresh('author')
  const main = join(dir, 'src', 'main.js')
  const menu = join(dir, 'src', 'menu.js')
  const mine = `${readFileSync(main, 'utf8')}// my change\n`
  writeFileSync(main, mine)
  writeFileSync(menu, `${readFileSync(menu, 'utf8')}// also mine\n`)
  // As if the kit's menu.js had been another file when the project was made.
  const config = gameJson(dir)
  config.studio.files['src/menu.js'].kit = FAKE
  setGameJson(dir, config)
  const plan = await upgradePlan(dir)
  assert.equal(statusOf(plan, 'src/main.js'), 'kept')
  const conflict = plan.files.find(f => f.path === 'src/menu.js')
  assert.equal(conflict.status, 'conflict')
  assert.ok(conflict.diff.includes('-// also mine'), conflict.diff.join('\n'))
  const applied = await applyUpgrade(dir)
  assert.deepEqual(applied.written, [])
  assert.equal(readFileSync(main, 'utf8'), mine)
  assert.match(readFileSync(menu, 'utf8'), /also mine/)
  // The conflict keeps its old record, so the next upgrade still treats the file as the author's.
  assert.equal(gameJson(dir).studio.files['src/menu.js'].kit, FAKE)
  assert.equal(statusOf(await upgradePlan(dir), 'src/menu.js'), 'conflict')
})

test('apply writes a file the author did not change but the kit did, adds a new kit file, and records the new version', async () => {
  const dir = await fresh('apply')
  const main = join(dir, 'src', 'main.js')
  const kitText = readFileSync(main, 'utf8')
  // As if an older kit had written this main.js and the author left it alone.
  const old = kitText.replace('MP.ready()', 'MP.ready() // older kit')
  writeFileSync(main, old)
  rmSync(join(dir, 'src', 'menu-ui.js'))
  const config = gameJson(dir)
  config.studio.version = '0.0.1'
  config.studio.files['src/main.js'] = { kit: FAKE, project: kitHash('main.js', Buffer.from(old)) }
  delete config.studio.files['src/menu-ui.js']
  setGameJson(dir, config)

  const plan = await upgradePlan(dir)
  assert.equal(plan.recorded, '0.0.1')
  assert.equal(statusOf(plan, 'src/main.js'), 'update')
  assert.equal(statusOf(plan, 'src/menu-ui.js'), 'new')
  assert.equal(readFileSync(main, 'utf8'), old, 'the plan writes nothing')
  const r = run(['upgrade', dir, '--json'])
  assert.equal(r.status, 0, r.stderr)
  const json = JSON.parse(r.stdout)
  assert.equal(json.applied, false)
  assert.equal(json.counts.update, 1)

  const a = run(['upgrade', dir, '--apply'])
  assert.equal(a.status, 0, a.stderr)
  assert.match(a.stdout, /applied: 2 file\(s\) written/)
  assert.equal(readFileSync(main, 'utf8'), kitText)
  assert.ok(existsSync(join(dir, 'src', 'menu-ui.js')))
  const { studio } = gameJson(dir)
  assert.equal(studio.version, VERSION)
  assert.notEqual(studio.files['src/main.js'].kit, FAKE)
  assert.ok(studio.files['src/menu-ui.js'])
  assert.ok((await upgradePlan(dir)).files.every(f => f.status === 'current'))
})

test('a project without a record: same files are recorded, differing ones count as the author\'s, missing ones are offered', async () => {
  const dir = await fresh('norecord')
  const config = gameJson(dir)
  delete config.studio
  setGameJson(dir, config)
  writeFileSync(join(dir, 'src', 'main.js'), '// the author wrote this\n')
  rmSync(join(dir, '.gitignore'))
  const plan = await upgradePlan(dir)
  assert.equal(plan.recorded, null)
  assert.equal(statusOf(plan, 'src/main.js'), 'conflict')
  assert.match(plan.files.find(f => f.path === 'src/main.js').note, /no record/)
  assert.equal(statusOf(plan, '.gitignore'), 'new')
  assert.equal(statusOf(plan, 'src/menu.js'), 'current')
  const applied = await applyUpgrade(dir)
  assert.deepEqual(applied.written, ['.gitignore'])
  assert.equal(readFileSync(join(dir, 'src', 'main.js'), 'utf8'), '// the author wrote this\n')
  const { studio } = gameJson(dir)
  assert.equal(studio.version, VERSION)
  assert.ok(studio.files['src/menu.js'] && studio.files['.gitignore'])
  assert.ok(!('src/main.js' in studio.files), 'no record entry for a file whose origin is unknown')
})

test('a project whose game.json names no kit is refused with what to do', async () => {
  const dir = await fresh('nokit')
  const config = gameJson(dir)
  delete config.studio
  delete config.kit
  setGameJson(dir, config)
  await assert.rejects(upgradePlan(dir), /names no kit/)
})

test('the line diff marks removed and added lines and gives up on binary data', () => {
  const d = lineDiff(Buffer.from('a\nb\nc\n'), Buffer.from('a\nB\nc\n'))
  assert.ok(d.includes('-b') && d.includes('+B') && d.includes(' a'), d.join('\n'))
  assert.equal(lineDiff(Buffer.from([0, 1, 2]), Buffer.from('x')), null)
})

test('over MCP, upgrade plans without writing and writes only with apply; doctor compares skillsVersion and the project', async () => {
  const dir = await fresh('mcp')
  rmSync(join(dir, 'src', 'menu-ui.js'))
  const config = gameJson(dir)
  delete config.studio.files['src/menu-ui.js']
  setGameJson(dir, config)
  const { client, close } = await connectMcp({ args: ['--root', join(dir, '..')], env: { MPSTUDIO_KEY_DIR: join(temp('upgrade-mcp-keys'), 'k'), MPSTUDIO_STATE_DIR: temp('upgrade-mcp-state'), MPSTUDIO_NO_OPEN: '1' } })
  try {
    const plan = await client.callTool({ name: 'upgrade', arguments: { projectDir: dir } })
    assert.ok(!plan.isError, JSON.stringify(plan.content))
    assert.equal(plan.structuredContent.applied, false)
    assert.equal(plan.structuredContent.files.find(f => f.path === 'src/menu-ui.js').status, 'new')
    assert.equal(existsSync(join(dir, 'src', 'menu-ui.js')), false)
    const applied = await client.callTool({ name: 'upgrade', arguments: { projectDir: dir, apply: true } })
    assert.ok(!applied.isError, JSON.stringify(applied.content))
    assert.deepEqual(applied.structuredContent.written, ['src/menu-ui.js'])
    assert.ok(existsSync(join(dir, 'src', 'menu-ui.js')))
    const doctor = await client.callTool({ name: 'doctor', arguments: { projectDir: dir, skillsVersion: '0.0.1' } })
    const items = doctor.structuredContent.items
    assert.equal(items.find(i => i.id === 'skills-version').status, 'warn')
    assert.equal(items.find(i => i.id === 'project-kit').status, 'ok')
  } finally { await close() }
})

test('after create (which runs init) and init again, every kit plans no change: AGENTS.md is current, not the author\'s', async () => {
  for (const kit of ['webgl-2d', 'webgl-3d', 'godot']) {
    const dir = await fresh(`init-${kit}`, kit)
    await initProject({ dir })
    const plan = await upgradePlan(dir)
    assert.equal(statusOf(plan, 'AGENTS.md'), 'current', kit)
    assert.equal(plan.rules.state, 'current', kit)
    assert.ok(plan.files.every(f => f.status === 'current'), `${kit}: ${JSON.stringify(plan.counts)}`)
    const r = run(['upgrade', dir])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /up to date: nothing to do/, kit)
  }
})

test('a kit change to AGENTS.md is an update, not a conflict, and --apply keeps one rules block of this version', async () => {
  const dir = await fresh('agents-kit')
  const mine = '\nMy own note, outside the markers.\n'
  // As if the project had been made from an older kit AGENTS.md (with a line that names a Studio folder), untouched since, and init had run.
  const path = join(dir, 'AGENTS.md')
  const oldKitText = readFileSync(path, 'utf8').replace('# Upgrade Test\n', '# Upgrade Test\n\nStart here: read /old/studio/skills/motionpad-game/SKILL.md.\n')
  writeFileSync(path, oldKitText)
  const config = gameJson(dir)
  config.studio.files['AGENTS.md'] = { kit: FAKE, project: kitHash('AGENTS.md', Buffer.from(oldKitText)) }
  setGameJson(dir, config)
  assert.equal(statusOf(await upgradePlan(dir), 'AGENTS.md'), 'update')
  const applied = await applyUpgrade(dir)
  assert.deepEqual(applied.written, ['AGENTS.md'])
  assert.equal(applied.rules.state, 'current')
  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
  assert.equal(agents.match(/<!-- motionpad:begin /g).length, 1)
  assert.match(agents, new RegExp(`<!-- motionpad:begin ${VERSION.replaceAll('.', '\\.')} `))
  assert.doesNotMatch(agents, /old\/studio/)
  assert.equal(statusOf(await upgradePlan(dir), 'AGENTS.md'), 'current')

  // Text the author adds outside the block makes the file theirs: a kit change is then a conflict whose diff leaves the block out.
  writeFileSync(join(dir, 'AGENTS.md'), agents.replace('<!-- motionpad:begin', `${mine}\n<!-- motionpad:begin`))
  const again = gameJson(dir)
  again.studio.files['AGENTS.md'].kit = FAKE
  setGameJson(dir, again)
  const conflict = (await upgradePlan(dir)).files.find(f => f.path === 'AGENTS.md')
  assert.equal(conflict.status, 'conflict')
  assert.ok(conflict.diff.some(l => l.includes('My own note')))
  assert.ok(!conflict.diff.some(l => l.includes('motionpad:')), 'the block is not part of the diff')
})

test('upgrade plans a missing or older rules block, --apply writes it, and the author\'s text around it stays', async () => {
  const dir = await fresh('rules')
  const path = join(dir, 'AGENTS.md')
  const withOld = readFileSync(path, 'utf8').replace(/<!-- motionpad:begin \S+/, '<!-- motionpad:begin 0.0.1').replace('## MotionPad floor-mat game', '## Old rules')
  writeFileSync(path, withOld)
  let plan = await upgradePlan(dir)
  assert.equal(statusOf(plan, 'AGENTS.md'), 'current', 'the block is not the author\'s')
  assert.equal(plan.rules.state, 'outdated')
  assert.equal(plan.rules.version, '0.0.1')
  let r = run(['upgrade', dir])
  assert.match(r.stdout, /rules +the rules block \(from Studio 0\.0\.1\) differs/)
  assert.match(r.stdout, /the rules block to refresh/)
  assert.equal(readFileSync(path, 'utf8'), withOld, 'the plan writes nothing')
  r = run(['upgrade', dir, '--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /rules block is now Studio/)
  assert.doesNotMatch(readFileSync(path, 'utf8'), /Old rules|0\.0\.1/)
  assert.equal((await upgradePlan(dir)).rules.state, 'current')

  // A project made before create ran init: no block, no CLAUDE.md.
  const bare = await fresh('rules-missing')
  await initProject({ dir: bare, remove: true })
  assert.equal(existsSync(join(bare, 'CLAUDE.md')), false)
  plan = await upgradePlan(bare)
  assert.equal(plan.rules.state, 'missing')
  assert.equal(statusOf(plan, 'AGENTS.md'), 'current')
  await applyUpgrade(bare)
  assert.match(readFileSync(join(bare, 'AGENTS.md'), 'utf8'), /<!-- motionpad:begin /)
  assert.match(readFileSync(join(bare, 'CLAUDE.md'), 'utf8'), /^@AGENTS\.md$/m)

  // Broken markers: the plan says so, and --apply still writes the kit files and leaves AGENTS.md alone.
  const broken = await fresh('rules-broken')
  writeFileSync(join(broken, 'AGENTS.md'), `${readFileSync(join(broken, 'AGENTS.md'), 'utf8')}<!-- motionpad:end -->\n`)
  plan = await upgradePlan(broken)
  assert.equal(plan.rules.state, 'broken')
  const before = readFileSync(join(broken, 'AGENTS.md'), 'utf8')
  const done = await applyUpgrade(broken)
  assert.equal(done.rules.state, 'broken')
  assert.equal(readFileSync(join(broken, 'AGENTS.md'), 'utf8'), before)
})
