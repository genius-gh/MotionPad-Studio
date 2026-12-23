// Follows the steps of a shots file on the page in play.
import { cellOf, CELL_KEYS, HOLD_MS, openSettings, probeMatches } from './shots.js'

const PRESS = ['cell', 'cells', 'down', 'up']
const kindOf = (step) => (step === undefined ? undefined : 'wait' in step ? 'wait' : PRESS.some(k => k in step) ? 'press' : 'other')
const keyOf = (cell) => CELL_KEYS[cell - 1]

const tileName = (tile) => (typeof tile === 'object' && 'player' in tile ? `player ${tile.player}'s ${tile.key} (cell ${tile.cell})` : String(cellOf(tile)))
const waitText = (want) => { const text = JSON.stringify(want); return text.length > 80 ? `${text.slice(0, 77)}...` : text }

/** Presses tiles together: every foot goes down at once, each comes up after its own time. */
async function pressTogether(page, tiles, holdMs = HOLD_MS) {
  const feet = tiles.map(tile => ({ cell: cellOf(tile), ms: tile.holdMs ?? holdMs })).sort((a, b) => a.ms - b.ms)
  for (const { cell } of feet) await page.keyboard.down(keyOf(cell))
  // By the clock, not wait by wait: on a slow machine each delay would add to the next foot's time.
  const down = Date.now()
  for (const { cell, ms } of feet) {
    const left = down + ms - Date.now()
    if (left > 0) await page.waitForTimeout(left)
    await page.keyboard.up(keyOf(cell))
  }
}

const cellsText = ({ cells, holdMs = HOLD_MS }) => {
  const times = cells.map(tile => tile.holdMs ?? holdMs)
  const same = times.every(ms => ms === times[0])
  return `${cells.length > 1 ? 'tiles ' : typeof cells[0] === 'object' && 'player' in cells[0] ? '' : 'cell '}${cells.map((tile, i) => `${tileName(tile)}${same ? '' : ` for ${times[i]} ms`}`).join(' + ')}${same && times[0] !== HOLD_MS ? ` for ${times[0]} ms` : ''}`
}

/**
 * steps: from seatShots. stage: { page }. open(n, settings) and reload(n) put a fresh page there for
 * step n and wait until its game is ready. read(label): the probe value now, { value } or not. shot(name)
 * writes a screenshot. missed(step, want, last): a waitFor whose state never came; reached(label,
 * sample): the value a waitFor ended on. trail: see trail.js.
 */
export async function followShots(steps, { stage, open, reload, read, shot, missed, reached, trail }) {
  const down = new Map()
  const lift = async (cells) => { for (const cell of cells) { down.delete(cell); await stage.page.keyboard.up(keyOf(cell)) } }
  for (const [i, step] of steps.entries()) {
    const n = i + 1
    const kind = kindOf(steps[n])
    const next = step.holdMs === 0 && kind === 'press' ? 'same' : kind
    if (kindOf(step) === 'press') await trail.foot()
    if ('cell' in step) {
      const key = keyOf(step.cell)
      await stage.page.keyboard.down(key)
      await stage.page.waitForTimeout(step.holdMs ?? HOLD_MS)
      await stage.page.keyboard.up(key)
      trail.did(n, `cell ${step.cell}${step.holdMs !== undefined && step.holdMs !== HOLD_MS ? ` for ${step.holdMs} ms` : ''}`, { next })
    } else if ('cells' in step) {
      await pressTogether(stage.page, step.cells, step.holdMs)
      trail.did(n, cellsText(step), { next })
    } else if ('down' in step) {
      for (const tile of step.down) { down.set(cellOf(tile), tile); await stage.page.keyboard.down(keyOf(cellOf(tile))) }
      trail.did(n, `down on ${step.down.map(tileName).join(' + ')}`, { next })
    } else if ('up' in step) {
      await lift(step.up.map(cellOf))
      trail.did(n, `up from ${step.up.map(tileName).join(' + ')}`, { next })
    } else if ('wait' in step) {
      await trail.wait(n, step.wait, { resting: down.size === 0 })
    } else if ('waitFor' in step) {
      const began = Date.now()
      const limit = began + (step.timeoutMs ?? 10000)
      let held
      for (;;) {
        // Polling is not recorded sample by sample: only the last probe of the wait is kept.
        const polled = await read(`step ${n}`)
        const last = polled.value ?? null
        held = probeMatches(last, step.waitFor)
        if (held || Date.now() > limit) {
          if (polled.value) reached(`step ${n}`, polled)
          if (!held) missed(n, step.waitFor, last)
          break
        }
        await stage.page.waitForTimeout(100)
      }
      trail.did(n, `wait ${((Date.now() - began) / 1000).toFixed(1)} s for ${waitText(step.waitFor)}${held ? '' : ', which never came'}`, { next: 'press' })
    } else if ('shot' in step) {
      await shot(step.shot)
      trail.did(n, `picture ${step.shot}`, { next: 'press' })
    } else if ('reload' in step) {
      await trail.settled()
      await reload(n)
      // The keyboard outlives the page: a key still down there would only repeat, and the runtime takes no repeats.
      await lift([...down.keys()])
      trail.did(n, 'load the page again', { judged: false })
    } else if ('open' in step) {
      // The first page is already open as its step says.
      if (i > 0) { await trail.settled(); down.clear(); await open(n, openSettings(step)) }
      trail.did(n, `open the game${Object.entries(step.open).map(([k, v]) => `, ${k} ${v}`).join('')}`, { judged: false })
    }
  }
  await lift([...down.keys()])
}
