# The game package, players and the mat

A game is a folder of ordinary web files: an entry page plus everything it loads (scripts, images, sounds, fonts, WebAssembly, engine data packs), any technology, relative paths only. It reads the mat only through `window.MotionPad`, which the host injects before the page starts; the game never ships its own copy. `export` zips the folder with a `manifest.json` (file list with sizes and hashes, mat layouts, sizes) and a detached Ed25519 signature `manifest.sig`; a host refuses a package without a valid signature. Game sound must stay clear of the mat: nothing above 16 kHz, kept at least 60 dB under the rest of the sound. The format rules are the proposal in `contracts/`. No file may sit in a top-level folder named `__motionpad`: the host serves its own files from there. The entry page sits at the top of the folder, not in a subfolder: the runtime finds `manifest.json` and the assets relative to it.

## The mat

A 3 x 3 floor mat, cells numbered 1 2 3 / 4 5 6 / 7 8 9, stepped on with the feet. One to eight people play at once: the mat is shared out in groups by a layout (`full`, `cross2`, `pairs4`, `solo8`, or one a game declares itself), and a game reads who stepped where through `window.MotionPad`. On a computer the keys Q W E / A S D / Z X C stand for cells 1 to 9. The layouts, position names and the events a game receives are in `skills/mat-game-design/references/layouts.md`.

## Players in `game.json`

`pad.players` `{ "min", "max" }` says how many people the game seats (1 to 8). The top-level `"players"` is an older list that holds only the counts 1 and/or 2 (`[1]`, `[2]`, `[1, 2]`); the package reader refuses anything else and `check` says so. A 2 to 4 player game writes `"players": [2]` and `"pad": { "layouts": ["pairs4"], "players": { "min": 2, "max": 4 } }`. Details: `skills/mat-game-design/references/layouts.md`.

## Languages in `game.json`

`"languages"` lists the languages the game's text is in, as BCP 47 tags: `["en"]`, `["zh-Hant", "en"]`, `["ja"]`. Any language may be listed. It is optional, and `export` copies it into `manifest.json` as written. The rule, the same in `check`, `export` and the package reader: a list of 1 to 32 tags, each like `^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$`, none listed twice (case is ignored when comparing). The reader refuses anything else with `manifest_field`; `check` reports it as `E_LANGUAGES_FORMAT`. A host may show the list to players.

English is recommended, not required. `check` warns with `W_LANG_UNDECLARED` when there is no `languages`, and with `W_LANG_NO_EN` when the list has no English tag (`en`, `en-GB`, ...). Neither warning stops an export, and a game in one language is accepted. A host may tell the game its display language as `MotionPad.language` (a proposal, not yet in the runtime): show that language when the game has it, otherwise the game's own default. The starters' menu module does this with `pickLang`.

## Listing texts in the package

A package may carry `listing.json`: the title, summary, description and update notes per language, and the age rating, so a publishing service can fill in its upload form from the package. It is written in the project folder (`mpstudio listing` starts it) and `export` packs it at the top of the package, in `files` and signed with the game, with `"listing": "listing.json"` in the manifest. The package reader accepts `listing` only with that value and only when the file is in `files`, and refuses anything else with `manifest_field`; it does not read the texts. `check` and `export` check them. Write the texts in every language the game declares in `languages`. The format, limits and findings are in [tags-and-listing.md](tags-and-listing.md).
