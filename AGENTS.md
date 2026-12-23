# Agent rules

## If you are helping someone MAKE A GAME with this tool

Read `skills/motionpad-game/SKILL.md` (path from the root of this clone) and follow it; it names the next skill and the `mpstudio` command for each step. The skills are plain files, so this works with or without the plugin. The contributor rules below are for changing this repository, not for making a game; the rules that matter to a game maker are in the skills (for example: you may export and pair, relay any `waiting-for-person` step to the person, never handle a passphrase, and leave the four key commands `key protect`, `key unprotect`, `key export` and `key import` to the person).

## If you are changing this repository (contributor rules)

For people and AI working in this repository.

### This repository is public

None of the following goes in, commit messages included:

- The mat's sensing code, its signal settings, or any frequency number other than the game-sound rule (nothing above 16 kHz may be audible: everything above 16 kHz must be at least 60 dB below the level of the main body of the sound; files at 48 kHz).
- Unreleased products, features or schedules.
- Personal e-mail addresses, absolute local paths, machine names, local-network addresses.
- Keys and credentials in any form.

Run `python3 tools/check-public.py` before every commit and `python3 tools/check-public.py --history` before every push; both must exit 0. The denied-term list `tools/public-deny.sha256` holds hashes only; add a term with `python3 tools/check-public.py --hash <term>`.

### How to work

- Node 24, ESM, one package. `npm test` runs everything (it needs Chrome). Tests serve and listen on 127.0.0.1 and use documentation ranges only; the kit and example tests also run `npm install`, which reaches the npm registry, and skip with a message when it is unreachable.
- Do not name a folder `lib` or `vendor`: the content check skips them.
- Docs and comments state what is true now; history lives in git. A comment gives a reason the code cannot show.
- `contracts/` is a pinned copy: do not edit it here; open an issue. Keep `contracts/UPSTREAM.json` hashes matching.
- A step that needs a person (a phone scan, a key passphrase) is handed to the person on a local page, never to the agent: a passphrase must not pass through a command argument, the environment, an MCP call or an agent's output. `key protect`, `key unprotect`, `key backup`, `key import` and `keygen --force` started by an agent open a page; never add a flag or argument that lets a passphrase or a backup reach the command any other way. Studio never uploads a package.
- Text for users says "mat" ("floor mat" only where a reader first meets the product) and "high-frequency sound", and gives no frequency numbers beyond the game-sound rule.
- No over-design: every change names why it is needed.
- Commit messages in English, one line saying what was done.
