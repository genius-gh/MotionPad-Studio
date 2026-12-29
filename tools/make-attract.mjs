// Makes contracts/motionpad-web/motionpad-attract.js, the page's own player of a demonstration, from
// src/core/attract-page.js and what it shares with `playtest --play`: `npm run make:attract`.
// test/attract.test.mjs fails while the file in git is not the one this makes.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild-wasm'
import { ATTRACT_FILE } from '../src/core/server.js'

// The semicolon: the runtime ends without one, and a host may send the two as one script.
const BANNER = `/*
 * MotionPad attract player: steps on the tiles of a game that shows itself (MotionPad.attract), with
 * nobody on the mat. One classic script with no dependencies. The host puts it after motionpad.js and
 * before the game's first script; where __mpBoot.attract is not true it does nothing.
 * Made by tools/make-attract.mjs from src/core/attract-page.js: do not edit it here.
 */
;`

/** The file's text. */
export async function makeAttract() {
  const { outputFiles: [file] } = await esbuild.build({
    absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
    entryPoints: ['src/core/attract-page.js'],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    charset: 'utf8',
    legalComments: 'none',
    banner: { js: BANNER },
    logLevel: 'silent',
  })
  return file.text
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(ATTRACT_FILE, await makeAttract())
  await esbuild.stop()
}
