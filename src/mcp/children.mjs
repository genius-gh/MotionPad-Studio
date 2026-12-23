// A step of the server may be under way when its host closes it: npm fetching a kit's libraries, a
// Godot export that takes minutes. Nobody is left to read the result, so the programs end with the
// server. Chrome is ended by playwright's own exit handler.
import { spawnSync } from 'node:child_process'
import { subscribe } from 'node:diagnostics_channel'
import { win32 } from 'node:path'

// What hands an address to the person's browser may be the browser's parent for a moment.
const OPENERS = /(^|[\\/])(open|xdg-open|rundll32\.exe)$/

/**
 * From now on every program this process starts is ended when it exits, however it exits, short of
 * being killed. Returns the function that ends them at once.
 */
export function endChildrenWithUs() {
  const alive = new Set()
  subscribe('child_process', ({ process: child }) => {
    child.once('spawn', () => { if (!OPENERS.test(child.spawnfile)) alive.add(child) })
    child.once('exit', () => alive.delete(child))
  })
  const end = () => {
    for (const child of alive) {
      // On Windows npm runs under a command window's program: only taskkill ends the tree.
      if (process.platform === 'win32') spawnSync(win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
      else child.kill('SIGKILL')
    }
    alive.clear()
  }
  process.on('exit', end)
  return end
}
