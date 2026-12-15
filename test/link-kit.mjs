import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Creating a link needs a privilege or developer mode on Windows, so a test tries it and skips for that one reason only.
function canLink() {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-linkprobe-'))
  try {
    writeFileSync(join(dir, 'f'), 'x')
    symlinkSync(join(dir, 'f'), join(dir, 'l'))
    return true
  } catch {
    return false
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export const linksAllowed = canLink()
export const noLinks = !linksAllowed && 'this user may not create links here'

/** The ways to link a folder: a junction exists only on Windows and is reported by lstat as a link. */
export const FOLDER_LINKS = process.platform === 'win32' ? ['symlink', 'junction'] : ['symlink']
export const linkFolder = (target, path, kind = 'symlink') => symlinkSync(target, path, kind === 'junction' ? 'junction' : undefined)
export const linkTitle = (title, kind) => (kind === 'symlink' ? title : `${title} (${kind})`)
