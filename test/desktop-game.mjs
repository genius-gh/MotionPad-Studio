// What both desktop apps are for, told to a server the way an app starts it: a game from nothing to
// a signed file. `client` is a connected MCP client; `games` the folder it was started for.
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { addGenreTag } from './kit-helpers.mjs'

export const words = (r) => r.content[0].text

/** The variables that keep a server away from the person's own key, history and browser window. */
export const apart = (home) => ({
  MPSTUDIO_NO_OPEN: '1',
  MPSTUDIO_KEY_DIR: join(home, 'keys'),
  MPSTUDIO_STATE_DIR: join(home, 'state'),
  ...(process.env.MPSTUDIO_BROWSER ? { MPSTUDIO_BROWSER: process.env.MPSTUDIO_BROWSER } : {}),
})

export async function fromNothingToSignedFile(client, games, { home, stderr }) {
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args })
    assert.equal(r.isError, undefined, `${name}: ${words(r)}\n${stderr()}`)
    return r
  }
  assert.match(words(await call('doctor', { projectDir: '.' })), /^\[ok\] node:.*\n\[ok\] browser:/m)
  assert.match(words(await call('skill', { name: 'motionpad-game' })), /\n\n---\nname: motionpad-game/)
  await call('create', { projectDir: 'first game', id: 'first-game' })
  const dir = join(games, 'first game')
  addGenreTag(dir)
  assert.match(words(await call('build', { projectDir: 'first game' })), /^built /)
  assert.match(words(await call('check', { projectDir: 'first game' })), /^PASS/)
  const exported = await call('export', { projectDir: 'first game' })
  assert.equal(exported.structuredContent.state, 'done')
  assert.equal(readdirSync(dir).filter(f => f.endsWith('.mpsg')).length, 1)
  assert.ok(existsSync(join(home, 'keys')) && !existsSync(join(home, '.config', 'motionpad-studio')), 'the key went to the folder of the test')
}
