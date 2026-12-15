// Measures every WAV in project/audio with the game-sound rule of the core (audio-measure.js).
// `mpstudio check` cannot do this for a Godot game: the sounds are inside the .pck. The real test
// is `mpstudio check . --session-audio`, which measures what the running game plays; this script
// is the quick per-file test, and it also refuses two things that a per-file measurement cannot see:
//   - a sample rate other than 48 kHz (a file at another rate is resampled while it plays, and the
//     session measurement then fails; proved on lava-hop),
//   - an import that is not PCM (`compress/mode` other than 0; the lossy codec raises the content
//     above the ceiling, and a sibling game failed the session measurement with it).
// Usage: node tools/measure_audio.mjs        Exit 1 when any file fails.
// It finds the core through MPSTUDIO_HOME (the folder of the Studio install) or, failing that, the
// `mpstudio` command on the PATH.
import { existsSync, realpathSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

async function loadCore() {
  const roots = []
  if (process.env.MPSTUDIO_HOME) roots.push(process.env.MPSTUDIO_HOME)
  for (const folder of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const name of ['mpstudio', 'mpstudio.cmd']) {
      try { roots.push(join(dirname(realpathSync(join(folder, name))), '..', '..')) } catch { /* not in this folder */ }
    }
  }
  for (const root of roots) {
    const file = join(root, 'src', 'core', 'audio-measure.js')
    if (existsSync(file)) return import(pathToFileURL(file).href)
  }
  throw new Error('cannot find the Studio core: set MPSTUDIO_HOME to the folder of the motionpad-studio install, or put `mpstudio` on the PATH')
}
const { AUDIO_PARAMS, measureAudio } = await loadCore()

const project = join(dirname(fileURLToPath(import.meta.url)), '..', 'project')
const dir = join(project, 'audio')

function decodePcm16(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV')
  let off = 12
  let fmt
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4)
    const size = buf.readUInt32LE(off + 4)
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(off + 8), channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) }
    if (id === 'data') {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16) throw new Error('only 16-bit PCM')
      const frames = size / 2 / fmt.channels
      const channels = Array.from({ length: fmt.channels }, () => new Float64Array(frames))
      for (let i = 0; i < frames; i++) for (let c = 0; c < fmt.channels; c++) channels[c][i] = buf.readInt16LE(off + 8 + (i * fmt.channels + c) * 2) / 32768
      return { channels, rate: fmt.rate }
    }
    off += 8 + size + (size & 1)
  }
  throw new Error('no data chunk')
}

// Godot writes the import settings next to each file; before the first import, the project default applies.
async function importProblem(name) {
  const file = join(dir, `${name}.import`)
  if (existsSync(file)) {
    const mode = /^compress\/mode=(\d+)/m.exec(await readFile(file, 'utf8'))?.[1]
    return mode === '0' ? null : `imported with compress/mode=${mode ?? '?'}; set 0 (PCM): the lossy codec adds content above the ceiling`
  }
  const settings = existsSync(join(project, 'project.godot')) ? await readFile(join(project, 'project.godot'), 'utf8') : ''
  return /\[importer_defaults\][\s\S]*"compress\/mode":\s*0/.test(settings) ? null : 'no import file yet and no PCM default in project.godot [importer_defaults]'
}

let failed = 0
const names = existsSync(dir) ? (await readdir(dir)).filter(f => f.endsWith('.wav')).sort() : []
if (!names.length) console.log('no .wav files in project/audio')
for (const name of names) {
  const problems = []
  let r
  try {
    const { channels, rate } = decodePcm16(await readFile(join(dir, name)))
    if (rate !== AUDIO_PARAMS.sampleRate) {
      problems.push(`sample rate ${rate} Hz; it is resampled while it plays and the session measurement fails (use ${AUDIO_PARAMS.sampleRate} Hz)`)
    } else {
      r = measureAudio(channels, AUDIO_PARAMS)
      if (!r.ok) problems.push('high-frequency content over the limit')
    }
  } catch (e) {
    problems.push(e.message)
  }
  const imp = await importProblem(name)
  if (imp) problems.push(imp)
  if (problems.length) failed++
  const ratio = !r ? '' : r.ratioDb === null ? 'silent baseline' : `${r.ratioDb.toFixed(1)} dB`
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name.padEnd(12)} ${r ? `worst window above ${AUDIO_PARAMS.ceilingHz} Hz: ${ratio} (limit ${AUDIO_PARAMS.limitDb} dB)` : ''}${problems.length ? `  <- ${problems.join('; ')}` : ''}`)
}
process.exit(failed ? 1 : 0)
