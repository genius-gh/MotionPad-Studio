import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { createProject, kitFiles, KITS, kitHash } from '../src/core/create.js'
import { initProject } from '../src/core/init.js'
import { VERSION } from '../src/core/package.js'
import { applyUpgrade, KIT_GROUPS, KIT_NEEDS, lineDiff, upgradePlan } from '../src/core/upgrade.js'
import { connectMcp, run } from './helpers.mjs'
import { madeWith, madeWith012, NEW_IN_KIT, STUDIO_ROOT, temp } from './kit-helpers.mjs'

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

test('tags from tag list version 2: the plan says what is replaced and dropped, --apply rewrites them with the kit files', async () => {
  const dir = await fresh('tags')
  const config = gameJson(dir)
  config.tags = ['vehicle', 'codrive', 'race', 'stations', 'zzz', 'step', 'step']
  setGameJson(dir, config)
  const before = readFileSync(join(dir, 'game.json'), 'utf8')
  const plan = run(['upgrade', dir])
  assert.equal(plan.status, 0, plan.stderr)
  assert.match(plan.stdout, /tags {5}tag list version 2 ids to replace by the version 3 table: vehicle -> adventure; codrive -> driving \+ coop; stations \(no successor: dropped\)/)
  assert.match(plan.stdout, /tags {5}dropped, in neither list: "zzz"/)
  assert.match(plan.stdout, /tags {5}dropped, over the limit of 8 or of their group: adventure/)
  assert.match(plan.stdout, /tags {5}repeated ids: kept once/)
  assert.match(plan.stdout, /tags {5}will be in game\.json: race, driving, coop, step/)
  assert.match(plan.stdout, /the tags to rewrite\. Nothing was written/)
  assert.equal(readFileSync(join(dir, 'game.json'), 'utf8'), before, 'the plan writes nothing')
  const json = JSON.parse(run(['upgrade', dir, '--json']).stdout)
  assert.deepEqual(json.tags.replaced, [{ id: 'vehicle', to: ['adventure'] }, { id: 'codrive', to: ['driving', 'coop'] }])
  assert.deepEqual([json.tags.state, json.tags.noSuccessor, json.tags.unknown, json.tags.dropped, json.tags.noKind], ['rewrite', ['stations'], ['zzz'], ['adventure'], false])

  const a = run(['upgrade', dir, '--apply'])
  assert.equal(a.status, 0, a.stderr)
  assert.match(a.stdout, /tags {5}written to game\.json: race, driving, coop, step/)
  const after = gameJson(dir)
  assert.deepEqual(after.tags, ['race', 'driving', 'coop', 'step'])
  assert.deepEqual(Object.keys(after).indexOf('tags'), Object.keys(config).indexOf('tags'), 'the field keeps its place')
  assert.equal(after.studio.version, VERSION)
  assert.equal((await upgradePlan(dir)).tags.state, 'current')
  assert.match(run(['upgrade', dir]).stdout, /up to date: nothing to do/)
})

test('a project with no kit gets only its tags rewritten, and is told to choose a Genre tag when none is left', async () => {
  const dir = await fresh('tags-nokit')
  const config = gameJson(dir)
  delete config.studio
  delete config.kit
  config.tags = ['tethered', 'sync']
  setGameJson(dir, config)
  rmSync(join(dir, 'src', 'menu-ui.js'))
  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
  const plan = await upgradePlan(dir)
  assert.deepEqual([plan.kit, plan.files, plan.tags.state, plan.tags.tags, plan.tags.noKind], [null, [], 'rewrite', ['coop', 'sync'], true])
  const r = run(['upgrade', dir, '--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^kit: game\.json names no kit this Studio has \(null\); its files are not compared, only the tags/)
  assert.match(r.stdout, /tags {5}written to game\.json: coop, sync/)
  assert.match(r.stdout, /tags {5}no tag from "Genre" \(kind\) after the rewrite: choose the one or two .*mpstudio tags --group kind/)
  assert.match(r.stdout, /applied: the tags in game\.json rewritten; no kit files written/)
  const after = gameJson(dir)
  assert.deepEqual(after, { ...config, tags: ['coop', 'sync'] }, 'nothing but the tags changed in game.json')
  assert.equal(existsSync(join(dir, 'src', 'menu-ui.js')), false, 'no kit file is added')
  assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), agents)
  await assert.rejects(upgradePlan(dir), /names no kit/, 'with nothing left to rewrite it is refused as before')
})

const KIT_DIRS = { 'webgl-2d': 'kits/webgl/starter-2d', 'webgl-3d': 'kits/webgl/starter-3d', godot: 'kits/godot/starter' }

// Every file under dir with its bytes, to tell that a plan wrote nothing.
function tree(dir, base = dir, out = {}) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) tree(full, base, out)
    else out[relative(base, full)] = readFileSync(full).toString('base64')
  }
  return out
}

const kitText = (kit, path) => readFileSync(join(STUDIO_ROOT, KIT_DIRS[kit], ...path.split('/')), 'utf8')

test('a project made with Studio 0.1.2: upgrade lists the kit files changed since, writes nothing, and --apply puts this kit\'s in', async () => {
  const menus = {
    'webgl-2d': { 'src/menu.js': /export function setupSeats\(/, 'src/menu-ui.js': /glyph\.turn/, 'src/main.js': /game\.languages/ },
    godot: { 'project/scripts/menu.gd': /static func setup_seat\(/, 'project/scripts/board.gd': /func _glyph_tile\(/, 'project/test/menu_test.gd': /glyph_vectors\.json/, 'project/test/menu_vectors.json': /after a page change steps do nothing/, 'project/scripts/motionpad.gd': /null when a host sends none/, 'shell/boot.js': /captain: -1/ },
  }
  for (const kit of ['webgl-2d', 'godot']) {
    const dir = await madeWith012(`012-${kit}`, kit)
    const before = tree(dir)
    for (const path of Object.keys(menus[kit])) assert.doesNotMatch(readFileSync(join(dir, path), 'utf8'), menus[kit][path], `${kit} ${path} is 0.1.2's`)
    const plan = run(['upgrade', dir])
    assert.equal(plan.status, 0, plan.stderr)
    assert.match(plan.stdout, /project made or last upgraded with Studio 0\.1\.2/)
    for (const path of Object.keys(menus[kit])) assert.match(plan.stdout, new RegExp(`^update {3}${path.replaceAll('.', '\\.')}: will be updated`, 'm'), `${kit} ${path}`)
    for (const path of NEW_IN_KIT[kit]) assert.match(plan.stdout, new RegExp(`^new {6}${path.replaceAll('.', '\\.')}: new in the kit`, 'm'), `${kit} ${path}`)
    assert.match(plan.stdout, /Nothing was written; run again with --apply/)
    const json = JSON.parse(run(['upgrade', dir, '--json']).stdout)
    assert.deepEqual(json.files.filter(f => f.status !== 'current').map(f => [f.path, f.status]).sort(), [...Object.keys(menus[kit]).map(p => [p, 'update']), ...NEW_IN_KIT[kit].map(p => [p, 'new'])].sort())
    assert.deepEqual(tree(dir), before, `${kit}: neither plan wrote a file`)

    const a = run(['upgrade', dir, '--apply'])
    assert.equal(a.status, 0, a.stderr)
    for (const path of [...Object.keys(menus[kit]), ...NEW_IN_KIT[kit]]) assert.equal(readFileSync(join(dir, path), 'utf8'), kitText(kit, path), `${kit} ${path} is this kit's`)
    for (const path of Object.keys(menus[kit])) assert.match(readFileSync(join(dir, path), 'utf8'), menus[kit][path])
    assert.equal(gameJson(dir).studio.version, VERSION)
    assert.ok((await upgradePlan(dir)).files.every(f => f.status === 'current'), kit)
  }
})

// The author's line near the top, so it is in the part of the diff the plan shows.
function changeTop(dir, path, kit) {
  const full = join(dir, ...path.split('/'))
  const [first, ...rest] = readFileSync(full, 'utf8').split('\n')
  const changed = [first, `${kit === 'godot' ? '#' : '//'} my own seat table`, ...rest].join('\n')
  writeFileSync(full, changed)
  return changed
}
const shape = (plan) => plan.files.map(f => [f.path, f.status, f.heldBy ?? null, f.holds ?? null])
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The plan's steps to take a group held with one file, mine: the copy outside the project, the
// kit's file in its place, --apply, and the change made again on the kit's new file, never the old
// file copied back (the kit's tests next to it can stop the build). Over MCP a line loses its indent.
const takeLines = (mine, put, kit, { copy = `copy your ${esc(mine)} to a folder outside the project`, move = '', agent = false } = {}) => new RegExp([
  `(is|are) held with ${esc(mine)}: the kit's files of a group, a module with the tests that test it and the file that calls it, are taken together or not at all\\. To take (it|them):`,
  `${agent ? '' : ' {9}'}1\\. ${copy}`,
  `${agent ? '' : ' {9}'}2\\. ${put} \\(a new project has it: ${agent ? `the create tool with kit: "${kit}"` : `mpstudio create <another folder> --kit ${kit}`}\\)`,
  `${agent ? '' : ' {9}'}3\\. run ${agent ? 'the upgrade tool with apply: true' : 'mpstudio upgrade --apply'} again: it writes (it|them)`,
  `${agent ? '' : ' {9}'}4\\. make your changes again in the kit's new file${move}\\. Do not copy your old file back: the rest of the group is written for the kit's new one`,
  `${agent ? '' : ' {12}'}with a copy from step 1, git diff --no-index <your copy> ${esc(mine)} lists every line that differs: yours \\(-\\), the kit's \\(\\+\\)\n`,
].join('\n'))

// The author's menu module a conflict, with the kit's files that test it and the one that calls what
// it gained changed (held), and a file that only draws or feeds the menu changed (written on its own).
const MENU_CONFLICTS = [
  { version: '0.1.2', kit: 'godot', mine: 'project/scripts/menu.gd', held: ['project/scripts/board.gd', 'project/test/glyph_vectors.json', 'project/test/menu_test.gd', 'project/test/menu_vectors.json'], needs: 'project/scripts/board.gd', alone: ['project/scripts/motionpad.gd', 'shell/boot.js'], kitLine: /setup_seat/ },
  { version: '0.2.0', kit: 'webgl-3d', mine: 'src/menu.js', held: ['src/main.js', 'test/menu.test.mjs'], needs: 'src/main.js', alone: ['src/menu-ui.js'] },
]

async function menuConflict(name, { version, kit, mine }) {
  const dir = await madeWith(version, name, kit)
  return { dir, changed: changeTop(dir, mine, kit) }
}

test('the author\'s menu module a conflict: the kit\'s files that test it are held with it and none is written, the records stay and the next plan holds them again; a file that only draws the menu is written', async () => {
  for (const c of MENU_CONFLICTS) {
    const { kit, mine, held, alone } = c
    const { dir, changed } = await menuConflict(`mine-${kit}`, c)
    const plan = await upgradePlan(dir)
    const conflict = plan.files.find(f => f.path === mine)
    assert.equal(conflict.status, 'conflict', kit)
    assert.ok(conflict.diff.some(l => l.startsWith('-') && l.includes('my own seat table')), conflict.diff.join('\n'))
    if (c.kitLine) assert.ok(conflict.diff.some(l => l.startsWith('+') && c.kitLine.test(l)), conflict.diff.join('\n'))
    for (const path of held) assert.deepEqual([statusOf(plan, path), plan.files.find(f => f.path === path).heldBy], ['held', [mine]], `${kit} ${path}`)
    assert.deepEqual([...conflict.holds].sort(), held)
    assert.equal(plan.counts.held, held.length)
    for (const path of alone) assert.equal(statusOf(plan, path), 'update', `${kit} ${path}`)
    const before = tree(dir)
    const records = gameJson(dir).studio.files
    const shown = run(['upgrade', dir])
    for (const path of held) assert.match(shown.stdout, new RegExp(`^held {5}${esc(path)}: not written \\(${path === c.needs ? `needs the kit's ${esc(mine)}, which is not written` : `goes with ${esc(mine)}, a conflict`}`, 'm'), `${kit} ${path}`)
    assert.match(shown.stdout, takeLines(mine, `replace ${esc(mine)} with the kit's`, kit))
    assert.match(shown.stdout, new RegExp(`1 conflict\\(s\\) never written, ${held.length} held, `))
    const json = JSON.parse(run(['upgrade', dir, '--json']).stdout)
    const tested = held.find(p => p !== c.needs)
    assert.deepEqual(json.files.find(f => f.path === tested).heldBy, [mine])
    assert.match(json.files.find(f => f.path === tested).note, /a conflict: the kit's files of a group are written together or not at all/)
    const r = run(['upgrade', dir, '--apply'])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, new RegExp(`${alone.length} file\\(s\\) written, 1 conflict\\(s\\) left as they are, ${held.length} held;`))
    assert.equal(readFileSync(join(dir, mine), 'utf8'), changed, `${kit}: the author's ${mine} stays`)
    const after = tree(dir)
    for (const path of [mine, ...held]) assert.equal(after[path], before[path], `${kit}: ${path} is not written`)
    for (const path of alone) assert.equal(readFileSync(join(dir, path), 'utf8'), kitText(kit, path), `${kit}: ${path} is the kit's`)
    // The records stay (a new file still has none), so the next upgrade holds the same files.
    for (const path of [mine, ...held]) assert.deepEqual(gameJson(dir).studio.files[path], records[path], `${kit} ${path}`)
    const next = await upgradePlan(dir)
    const notAlone = (p) => shape(p).filter(([path]) => !alone.includes(path))
    assert.deepEqual(notAlone(next), notAlone(plan))
    for (const path of alone) assert.equal(statusOf(next, path), 'current', `${kit} ${path}`)
  }
})

test('a held group: merged by hand it stays a conflict; with its conflict the kit\'s file, --apply writes the whole group, and the author\'s change made again on the kit\'s new file is theirs', async () => {
  for (const c of MENU_CONFLICTS) {
    const { kit, mine, held } = c
    const { dir } = await menuConflict(`take-${kit}`, c)
    assert.equal(run(['upgrade', dir, '--apply']).status, 0)
    // The kit's change merged into the author's file: still the author's against the old record.
    writeFileSync(join(dir, mine), kitText(kit, mine).replace('\n', `\n${kit === 'godot' ? '#' : '//'} my own seat table\n`))
    const merged = readFileSync(join(dir, mine), 'utf8')
    const byHand = await upgradePlan(dir)
    assert.equal(statusOf(byHand, mine), 'conflict')
    for (const path of held) assert.equal(statusOf(byHand, path), 'held', `${kit} ${path}`)
    // What the plan says: the kit's file, --apply, then the change made again on the kit's new file.
    writeFileSync(join(dir, mine), kitText(kit, mine))
    const ready = await upgradePlan(dir)
    assert.equal(statusOf(ready, mine), 'current')
    for (const path of held) assert.match(statusOf(ready, path), /^(update|new)$/, `${kit} ${path}`)
    const r = run(['upgrade', dir, '--apply'])
    assert.equal(r.status, 0, r.stderr)
    for (const path of [mine, ...held]) assert.equal(readFileSync(join(dir, path), 'utf8'), kitText(kit, path), `${kit} ${path} is this kit's`)
    writeFileSync(join(dir, mine), merged)
    const done = await upgradePlan(dir)
    assert.equal(statusOf(done, mine), 'kept')
    assert.ok(done.files.every(f => f.path === mine || f.status === 'current'), JSON.stringify(done.counts))
  }
})

test('a project nobody changed since 0.1.2 has no held file: every group is offered whole', async () => {
  for (const kit of ['webgl-2d', 'godot']) {
    const plan = await upgradePlan(await madeWith012(`012-whole-${kit}`, kit))
    assert.equal(plan.counts.held, 0, kit)
    assert.equal(plan.counts.conflict, 0, kit)
  }
})

test('a kit module the author moved is removed and holds its group as a conflict does: nothing of the group is written, the records stay, the next plan says the same; the kit\'s file back at its path frees it', async () => {
  const mine = 'project/scripts/menu.gd'
  const tests = ['project/test/glyph_vectors.json', 'project/test/menu_test.gd', 'project/test/menu_vectors.json']
  const held = ['project/scripts/board.gd', ...tests]
  const alone = ['project/scripts/motionpad.gd', 'shell/boot.js']
  const dir = await madeWith012('moved-godot', 'godot')
  // MatMenu is found by its class_name in scripts/ui/ too, so the game still runs with it there.
  mkdirSync(join(dir, 'project', 'scripts', 'ui'))
  renameSync(join(dir, ...mine.split('/')), join(dir, 'project', 'scripts', 'ui', 'menu.gd'))
  const plan = await upgradePlan(dir)
  assert.equal(statusOf(plan, mine), 'removed')
  for (const path of held) assert.deepEqual([statusOf(plan, path), plan.files.find(f => f.path === path).heldBy], ['held', [mine]], path)
  assert.deepEqual([...plan.files.find(f => f.path === mine).holds].sort(), held)
  for (const path of alone) assert.equal(statusOf(plan, path), 'update', path)
  const shown = run(['upgrade', dir])
  assert.match(shown.stdout, new RegExp(`^removed {2}${esc(mine)}: you removed or moved it \\(upgrade looks only where the kit has it\\); not added back, nor the kit's files that go with it$`, 'm'))
  for (const path of tests) assert.match(shown.stdout, new RegExp(`^held {5}${esc(path)}: not written \\(goes with ${esc(mine)}, removed: the kit's files of a group are written together or not at all\\)$`, 'm'))
  assert.match(shown.stdout, new RegExp(`^held {5}project/scripts/board\\.gd: not written \\(needs the kit's ${esc(mine)}, which is not written\\)$`, 'm'))
  assert.match(shown.stdout, takeLines(mine, `put the kit's ${esc(mine)} back at that path`, 'godot', { copy: `if you moved ${esc(mine)}, move yours to a folder outside the project`, move: `, and move ${esc(mine)} again if you had moved it, or delete it again if you had deleted it` }))
  const before = tree(dir)
  const records = gameJson(dir).studio.files
  const r = run(['upgrade', dir, '--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /applied: 2 file\(s\) written, 0 conflict\(s\) left as they are, 4 held;/)
  const after = tree(dir)
  for (const path of held) assert.equal(after[path], before[path], `${path} is not written`)
  for (const path of [mine, ...held]) assert.deepEqual(gameJson(dir).studio.files[path], records[path], path)
  const next = await upgradePlan(dir)
  const notAlone = (p) => shape(p).filter(([path]) => !alone.includes(path))
  assert.deepEqual(notAlone(next), notAlone(plan))
  // Nothing to write is not up to date while a group is held.
  assert.match(run(['upgrade', dir]).stdout, /nothing to write; 0 conflict\(s\) stay yours, 4 held: the lines above say how to take a held group\n$/)
  writeFileSync(join(dir, ...mine.split('/')), kitText('godot', mine))
  const ready = await upgradePlan(dir)
  assert.equal(statusOf(ready, mine), 'current')
  for (const path of held) assert.match(statusOf(ready, path), /^(update|new)$/, path)
})

test('a kit test the author deleted holds the module it tests the same way, and the steps say the same', async () => {
  const gone = 'project/test/menu_test.gd'
  const dir = await madeWith012('no-test-godot', 'godot')
  rmSync(join(dir, ...gone.split('/')))
  const plan = await upgradePlan(dir)
  assert.equal(statusOf(plan, gone), 'removed')
  // board.gd too, one step on: it calls what the kit's menu.gd gained, and that menu.gd is held.
  for (const path of ['project/scripts/menu.gd', 'project/scripts/board.gd', 'project/test/glyph_vectors.json', 'project/test/menu_vectors.json']) assert.deepEqual([statusOf(plan, path), plan.files.find(f => f.path === path).heldBy], ['held', [gone]], path)
  assert.match(run(['upgrade', dir]).stdout, takeLines(gone, `put the kit's ${esc(gone)} back at that path`, 'godot', { copy: `if you moved ${esc(gone)}, move yours to a folder outside the project`, move: `, and move ${esc(gone)} again if you had moved it, or delete it again if you had deleted it` }))
})

test('godot: save_test.gd tests the save record, not save.gd, so the author\'s save.gd does not hold the record or its test', async () => {
  const dir = await fresh('save-godot', 'godot')
  const save = 'project/scripts/save.gd'
  changeTop(dir, save, 'godot')
  const config = gameJson(dir)
  // The kit changed all three since the project was made; the author changed only save.gd.
  config.studio.files[save].kit = FAKE
  for (const path of ['project/scripts/save_record.gd', 'project/test/save_test.gd']) {
    const full = join(dir, ...path.split('/'))
    const older = `${readFileSync(full, 'utf8')}# an older kit's line\n`
    writeFileSync(full, older)
    config.studio.files[path] = { kit: FAKE, project: kitHash(path.split('/').pop(), Buffer.from(older)) }
  }
  setGameJson(dir, config)
  const plan = await upgradePlan(dir)
  assert.deepEqual([save, 'project/scripts/save_record.gd', 'project/test/save_test.gd'].map(p => statusOf(plan, p)), ['conflict', 'update', 'update'])
  assert.equal(plan.counts.held, 0)
})

// Just enough of a DOM for menu-ui.js, which builds and updates its nodes with these alone.
function fakeDocument() {
  const createElement = (tagName) => {
    const node = {
      tagName, className: '', textContent: '', innerHTML: '', hidden: false, dataset: {}, children: [],
      style: { setProperty() {} },
      classList: { toggle() {} },
      append(...kids) { node.children.push(...kids) },
      replaceChildren(...kids) { node.children = kids },
      addEventListener() {},
      setAttribute(name, value) { node[name] = value },
      querySelector(selector) { return node.children.find(k => `.${k.className}` === selector) ?? null },
      get childElementCount() { return node.children.length },
      get firstChild() { return node.children[0] ?? null },
    }
    return node
  }
  return { createElement }
}

test('webgl-2d: with the author\'s menu.js from Studio 0.1.2 a conflict, --apply holds the kit\'s main.js, which calls what the new menu.js gained, and writes menu-ui.js, which draws what the older one gives', async () => {
  const dir = await madeWith012('012-ui-webgl-2d', 'webgl-2d')
  const changed = changeTop(dir, 'src/menu.js', 'webgl-2d')
  const plan = await upgradePlan(dir)
  assert.deepEqual([statusOf(plan, 'src/menu.js'), statusOf(plan, 'src/menu-ui.js'), statusOf(plan, 'src/main.js'), plan.counts.held], ['conflict', 'update', 'held', 1])
  const { diff } = plan.files.find(f => f.path === 'src/menu.js')
  assert.ok(diff.some(l => l.startsWith('-') && l.includes('my own seat table')) && diff.some(l => l.startsWith('+') && /setupSeat/.test(l)), diff.join('\n'))
  const applied = await applyUpgrade(dir)
  assert.deepEqual(applied.written, ['src/menu-ui.js'])
  const built = run(['build', dir])
  assert.equal(built.status, 0, built.stderr)
  assert.doesNotMatch(built.stdout + built.stderr, /warning/)
  assert.equal(readFileSync(join(dir, 'src', 'menu.js'), 'utf8'), changed)
  assert.equal(readFileSync(join(dir, 'src', 'menu-ui.js'), 'utf8'), kitText('webgl-2d', 'src/menu-ui.js'))

  const { createMenu, presetSeats } = await import(pathToFileURL(join(dir, 'src', 'menu.js')).href)
  const { createMenuView } = await import(pathToFileURL(join(dir, 'src', 'menu-ui.js')).href)
  const players = [{ player: 0 }, { player: 1 }]
  const menu = createMenu({ seats: presetSeats('cross2', players), options: ['play', 'how'], captain: 0 })
  const glyphs = menu.hintItems.filter(i => i.glyph)
  assert.ok(glyphs.length > 0 && glyphs.every(i => !('turn' in i.glyph)), 'the 0.1.2 menu gives glyphs without a turn')
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document')
  globalThis.document = fakeDocument()
  try {
    const host = document.createElement('div')
    const view = createMenuView(host)
    view.update(menu, { title: 'Upgrade Test', subtitle: '', labels: { play: 'Play', how: 'How to play' }, show: true })
    const hint = host.children.find(k => k.className === 'hint').firstChild
    assert.match(hint.innerHTML, /<svg class="pad"[^>]*>.*<rect class="lit" /)
    assert.doesNotMatch(hint.innerHTML, /transform=/)
    assert.equal(hint['aria-label'], menu.hint)
    // That module still says "changed" for a moment after its captain is cleared.
    menu.setCaptain(1)
    menu.setCaptain(null)
    assert.equal(menu.changed, true)
    view.update(menu, { title: 'Upgrade Test', subtitle: '', labels: { play: 'Play', how: 'How to play' }, show: true })
    assert.equal(host.children.find(k => k.className === 'banner').textContent, '')
  } finally {
    if (had) Object.defineProperty(globalThis, 'document', had)
    else delete globalThis.document
  }
})

// The kit files 0.3.0's host captain changed, for a project as Studio 0.2.0 made it.
const SINCE_020 = {
  'webgl-2d': ['src/main.js', 'src/menu-ui.js', 'src/menu.js'],
  'webgl-3d': ['src/main.js', 'src/menu-ui.js', 'src/menu.js', 'test/menu.test.mjs'],
  godot: ['project/scripts/board.gd', 'project/scripts/menu.gd', 'project/scripts/motionpad.gd', 'project/test/menu_test.gd', 'project/test/menu_vectors.json', 'shell/boot.js'],
}
const waiting = (plan) => plan.files.filter(f => f.status !== 'current').map(f => [f.path, f.status])

test('a project made with Studio 0.2.0: every kit file changed since is offered, none held, and --apply puts this kit\'s in', async () => {
  for (const [kit, paths] of Object.entries(SINCE_020)) {
    const dir = await madeWith('0.2.0', `020-${kit}`, kit)
    const plan = await upgradePlan(dir)
    assert.equal(plan.recorded, '0.2.0')
    assert.deepEqual(waiting(plan), paths.map(p => [p, 'update']), kit)
    assert.deepEqual((await applyUpgrade(dir)).written, paths)
    for (const path of paths) assert.equal(readFileSync(join(dir, path), 'utf8'), kitText(kit, path), `${kit} ${path}`)
  }
})

// Nearly every project: the author wrote their own main.js or board.gd. It runs with the kit's new
// menu module, so it holds nothing.
test('a project made with Studio 0.2.0 whose main.js or board.gd the author rewrote still gets the kit\'s menu module; only that file is a conflict', async () => {
  for (const [kit, mine] of [['webgl-2d', 'src/main.js'], ['webgl-3d', 'src/main.js'], ['godot', 'project/scripts/board.gd']]) {
    const dir = await madeWith('0.2.0', `020-mine-${kit}`, kit)
    const changed = changeTop(dir, mine, kit)
    const plan = await upgradePlan(dir)
    const others = SINCE_020[kit].filter(p => p !== mine)
    assert.deepEqual([statusOf(plan, mine), plan.counts.held], ['conflict', 0], kit)
    assert.deepEqual((await applyUpgrade(dir)).written, others, kit)
    assert.equal(readFileSync(join(dir, mine), 'utf8'), changed)
    if (kit !== 'webgl-2d') continue
    const built = run(['build', dir])
    assert.equal(built.status, 0, built.stderr)
    assert.doesNotMatch(built.stdout + built.stderr, /warning/)
  }
})

test('godot: board.gd calls both menu.gd and motionpad.gd, so either one the author changed holds it, and with both the steps name both', async () => {
  const board = 'project/scripts/board.gd'
  const menu = 'project/scripts/menu.gd'
  const pad = 'project/scripts/motionpad.gd'
  const one = await madeWith('0.2.0', '020-pad-godot', 'godot')
  changeTop(one, pad, 'godot')
  const first = await upgradePlan(one)
  assert.deepEqual(waiting(first), SINCE_020.godot.map(p => [p, { [board]: 'held', [pad]: 'conflict' }[p] ?? 'update']))
  assert.deepEqual(first.files.find(f => f.path === board).heldBy, [pad])
  assert.match(run(['upgrade', one]).stdout, takeLines(pad, `replace ${esc(pad)} with the kit's`, 'godot'))

  const two = await madeWith('0.2.0', '020-both-godot', 'godot')
  changeTop(two, pad, 'godot')
  changeTop(two, menu, 'godot')
  const plan = await upgradePlan(two)
  assert.deepEqual(plan.files.find(f => f.path === board).heldBy, [menu, pad])
  assert.deepEqual(plan.files.find(f => f.path === 'project/test/menu_test.gd').heldBy, [menu])
  const shown = run(['upgrade', two]).stdout
  assert.equal(shown.match(/are held with/g).length, 1, 'one set of steps for what is held together')
  assert.match(shown, new RegExp(`the kit's ${esc(board)}, project/test/menu_test\\.gd, project/test/menu_vectors\\.json are held with ${esc(menu)}, ${esc(pad)}: `))
  assert.match(shown, new RegExp(`2\\. replace ${esc(menu)}, ${esc(pad)} with the kit's \\(a new project has them: `))
  for (const path of [menu, pad]) writeFileSync(join(two, path), kitText('godot', path))
  const ready = await upgradePlan(two)
  assert.deepEqual(waiting(ready), ['project/scripts/board.gd', 'project/test/menu_test.gd', 'project/test/menu_vectors.json', 'shell/boot.js'].map(p => [p, 'update']))
})

test('every path of the kit needs is a file of its kit, and no file needs itself', async () => {
  for (const [kit, needs] of Object.entries(KIT_NEEDS)) {
    const files = new Set((await kitFiles(kit)).map(f => f.path))
    for (const [path, wanted] of Object.entries(needs)) {
      for (const p of [path, ...wanted]) assert.ok(files.has(p), `${kit}: ${p} is not in the kit`)
      assert.ok(wanted.length > 0 && !wanted.includes(path), `${kit} ${path}`)
    }
  }
})

test('every path of the kit groups is a file of its kit, in one group only, with no {{id}} or {{title}} to fill in', async () => {
  for (const [kit, groups] of Object.entries(KIT_GROUPS)) {
    assert.ok(KITS[kit], `${kit} is not a kit`)
    assert.ok(groups.length > 0 && groups.every(g => g.length >= 2), `${kit}: an empty list or a group of one file`)
    const files = new Map((await kitFiles(kit)).map(f => [f.path, f]))
    const all = groups.flat()
    assert.equal(new Set(all).size, all.length, `${kit}: a file is in two groups`)
    for (const path of all) {
      assert.ok(files.has(path), `${kit}: ${path} is not in the kit`)
      // The plan tells the author to take a group file from a new project, which has the same bytes only without them.
      assert.doesNotMatch(files.get(path).source.toString('utf8'), /\{\{(id|title)\}\}/, `${kit} ${path}`)
    }
  }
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
  config.tags = ['complement', '\u001b[31mEVIL-TAG']
  setGameJson(dir, config)
  const { client, close } = await connectMcp({ args: ['--root', join(dir, '..')], env: { MPSTUDIO_KEY_DIR: join(temp('upgrade-mcp-keys'), 'k'), MPSTUDIO_STATE_DIR: temp('upgrade-mcp-state'), MPSTUDIO_NO_OPEN: '1' } })
  try {
    const plan = await client.callTool({ name: 'upgrade', arguments: { projectDir: dir } })
    assert.ok(!plan.isError, JSON.stringify(plan.content))
    assert.equal(plan.structuredContent.applied, false)
    assert.equal(plan.structuredContent.files.find(f => f.path === 'src/menu-ui.js').status, 'new')
    assert.equal(existsSync(join(dir, 'src', 'menu-ui.js')), false)
    assert.equal(plan.structuredContent.tags.state, 'rewrite')
    assert.equal(plan.structuredContent.tags.unknownCount, 1)
    const all = JSON.stringify(plan.structuredContent) + plan.content.map(c => c.text).join('\n')
    assert.doesNotMatch(all, /EVIL-TAG|\\u001b|\u001b/, 'a tag in neither list is counted, not echoed')
    assert.match(all, /dropped, in neither list: 1 id\(s\)/)
    const applied = await client.callTool({ name: 'upgrade', arguments: { projectDir: dir, apply: true } })
    assert.ok(!applied.isError, JSON.stringify(applied.content))
    assert.deepEqual(applied.structuredContent.written, ['src/menu-ui.js'])
    assert.deepEqual([applied.structuredContent.tags.written, gameJson(dir).tags], [true, ['puzzle']])
    assert.ok(existsSync(join(dir, 'src', 'menu-ui.js')))
    const doctor = await client.callTool({ name: 'doctor', arguments: { projectDir: dir, skillsVersion: '0.0.1' } })
    const items = doctor.structuredContent.items
    assert.equal(items.find(i => i.id === 'skills-version').status, 'warn')
    assert.equal(items.find(i => i.id === 'project-kit').status, 'ok')
  } finally { await close() }
})

test('over MCP, a held group comes with heldBy, holds and counts.held, and the text has every step to take it, uncut', async () => {
  const c = MENU_CONFLICTS[0]
  const { dir } = await menuConflict('mcp-held', c)
  const { client, close } = await connectMcp({ args: ['--root', join(dir, '..')], env: { MPSTUDIO_KEY_DIR: join(temp('upgrade-mcp-held-keys'), 'k'), MPSTUDIO_STATE_DIR: temp('upgrade-mcp-held-state'), MPSTUDIO_NO_OPEN: '1' } })
  try {
    const plan = await client.callTool({ name: 'upgrade', arguments: { projectDir: dir } })
    assert.ok(!plan.isError, JSON.stringify(plan.content))
    const files = plan.structuredContent.files
    assert.equal(plan.structuredContent.counts.held, c.held.length)
    for (const path of c.held) assert.deepEqual(files.find(f => f.path === path).heldBy, [c.mine], path)
    assert.deepEqual([...files.find(f => f.path === c.mine).holds].sort(), c.held)
    assert.match(plan.content.map(x => x.text).join('\n'), takeLines(c.mine, `replace ${esc(c.mine)} with the kit's`, c.kit, { agent: true }))
  } finally { await close() }
})

test('over MCP, a project with no kit and a hostile "kit" gets its tags rewritten, and no project text comes back as it is; tags takes group', async () => {
  const dir = await fresh('mcp-nokit')
  const config = gameJson(dir)
  delete config.studio
  config.kit = `\u001b[2J${'k'.repeat(4000)}`
  config.tags = ['momentum', '\u001b[31mEVIL-TAG']
  setGameJson(dir, config)
  const { client, close } = await connectMcp({ args: ['--root', join(dir, '..')], env: { MPSTUDIO_KEY_DIR: join(temp('upgrade-mcp-keys'), 'k'), MPSTUDIO_STATE_DIR: temp('upgrade-mcp-state'), MPSTUDIO_NO_OPEN: '1' } })
  try {
    const applied = await client.callTool({ name: 'upgrade', arguments: { projectDir: dir, apply: true } })
    assert.ok(!applied.isError, JSON.stringify(applied.content))
    const all = JSON.stringify(applied.structuredContent) + applied.content.map(c => c.text).join('\n')
    assert.doesNotMatch(all, /EVIL-TAG|k{100}|\\u001b|\u001b/)
    assert.deepEqual([applied.structuredContent.kit, applied.structuredContent.tags.written, applied.structuredContent.tags.noKind], [null, true, true])
    assert.deepEqual(gameJson(dir).tags, ['physics'])
    const tags = await client.callTool({ name: 'tags', arguments: { projectDir: dir, group: 'mechanic' } })
    assert.ok(!tags.isError, JSON.stringify(tags.content))
    assert.deepEqual([tags.structuredContent.group, tags.structuredContent.groups.map(g => g.id), tags.structuredContent.project.tags], ['mechanic', ['mechanic'], ['physics']])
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
  const withOld = readFileSync(path, 'utf8').replace(/<!-- motionpad:begin \S+/, '<!-- motionpad:begin 0.0.1').replace('## MotionPad mat game', '## Old rules')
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
