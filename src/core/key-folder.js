// Whether the author key folder in use is Studio's default one. An agent can point a command at
// another folder with --key-dir or MPSTUDIO_KEY_DIR, so output it reads says when that happened,
// without naming the folder.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** Must name the same folder as the default in keyDir() (src/core/authorkey.js); a test pins that. */
export const defaultKeyFolder = () => resolve(join(homedir(), '.config', 'motionpad-studio'))

export const isDefaultKeyFolder = (folder) => resolve(folder) === defaultKeyFolder()

export const SIGNED_NON_DEFAULT = 'signed with a key from a non-default key folder (set by --key-dir or MPSTUDIO_KEY_DIR), not the folder Studio uses by default; it is not necessarily the key the person normally publishes with.'

export const CREATED_NON_DEFAULT = 'The key was created in a non-default key folder (set by --key-dir or MPSTUDIO_KEY_DIR), not the folder Studio uses by default: games signed with it carry this key\'s identity, not that of the key in the default folder.'
