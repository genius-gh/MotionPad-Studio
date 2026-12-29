# Finding codes and the JSON output

`check`, `build`, `playtest`, `video` and `verify` take `--json`: one JSON document on stdout, nothing else, on success and on failure (the exit code is the same as without it). The MCP tools return the same document as their structured result. Nothing in it is an absolute path: files are relative to the project, and text that came from the project or the game is cleaned of control characters. The game's own `__probe` samples are not in it (they stay in the local `report.json`).

## Shape (schemaVersion 1)

```
{ schemaVersion, ok, command, checker: { name, version, rules },
  counts: { errors, warnings }, findings: [ finding ], notes: [ string ],
  screenshot: relative path | null, report: relative path | null, ...extras }

finding = { code, severity: "error" | "warning", category, message,
            file?, line?, layouts?, folded?, next }

failure of a command (a thrown error):
{ schemaVersion, ok: false, command, error: { code, message, next } }
```

- `code` is stable; read it, not the message. `next` is one sentence about what to do.
- The same root cause appears once. `layouts` lists the mat layouts whose session found it (only for a game that declares two or more); `folded` counts the repeated reports (console lines, follow-up exceptions, a URL warning for the same address) merged into it.
- `checker.rules` is a short hash of the rule set in force (limits, security policy, file types, version pattern, code list). Two reports with the same `checker` were judged by the same rules.
- `errors` fail the check; `warnings` do not. Warnings start with `W_`, errors with `E_`.
- The local `report.json` in `.mpstudio/check/` has the same `checker` and `findings`, plus the plain-text `errors` and `warnings` lists.

## Rules the early checks apply

- `version`: dotted numbers (one to four groups) with an optional `-` pre-release tag: `1`, `1.2.3`, `1.2.3-beta.1`.
- `title`: 1 to 200 characters.
- `cover`: a file in the output folder, `.png`, `.jpg` or `.webp`.
- `tags`: up to 8 distinct ids from the fixed list (`mpstudio tags`, tag list version 3), at most 3 from Mechanics and 2 from each other group, and at least one from Genre (`kind`); unknown, from tag list version 2 (`mpstudio upgrade --apply .` rewrites them), repeated, more than 8, over a group's limit, no Genre tag or no `tags` at all is an error, and export refuses it.
- `pad-setup.json` (optional, next to game.json, named in game.json with `"padSetup": "pad-setup.json"`): judged by the package reader's rules. Any other `padSetup` value, a named file that is missing and a file the reader would refuse are errors and export refuses them; a custom layout it gives no steps for, or no `padSetup` for a game with a custom layout, is a warning; a valid file makes the package `formatVersion` 2 with `minPlay` 1.1.0, which `W_MIN_PLAY` reminds of. Without `padSetup` a file of that name is an ordinary file: packed when it is in the output folder, not read otherwise.
- `licenses/third_party.txt`: a warning when the output has font or sound files, or the project lists libraries or uses the godot kit, and the file is missing.

## Codes

### files

| Code | Meaning | Next |
|---|---|---|
| `E_FILENAME_CASE` | A file name with capitals, spaces or other characters outside a-z 0-9 - _ . / | Rename the file to the suggested lower-case kebab-case name and update every reference to it. |
| `E_FILENAME_LENGTH` | A file path that is too long | Shorten the file or folder name. |
| `E_FILENAME_INVALID` | A file name the package format refuses (reserved name, empty or dot segment) | Rename the file; avoid names such as con, aux, nul and segments that are empty or dots. |
| `E_EXTENSION` | A file type that cannot be in a package | Convert the file (images to webp or png, sound to m4a or wav, fonts to woff2) or remove it. |
| `E_SYMLINK` | A symbolic link in the output folder, in the static folder the build copies, or where check results are written | Replace the link with a real copy of the file or folder, or remove it. |
| `E_RESERVED_NAME` | manifest.json or manifest.sig at the package root | Rename the file; export writes those two itself. |
| `E_ENTRY_MISSING` | The entry page declared in game.json is not in the output folder | Build the project, or fix "entry" in game.json to a file that exists in the output folder. |

### size

| Code | Meaning | Next |
|---|---|---|
| `E_FILE_TOO_BIG` | A file over the per-file limit | Compress the file, subset a font, or split a long sound. |
| `E_TOTAL_TOO_BIG` | The whole game over the total size limit | Remove unused files and compress the largest ones; `check` prints the size table. |
| `E_TOO_MANY_ENTRIES` | More files than the entry limit | Merge or remove files. |
| `E_COMPRESSION_RATIO` | A file that compresses further than the ratio limit | Check that the file is real content, not padding; replace it. |
| `W_WAV_LARGE` | A long .wav sound | Encode long sounds and music as .m4a; short effects can stay .wav. |

### security

| Code | Meaning | Next |
|---|---|---|
| `E_CSP_CONNECT` | The game tried to reach another host (fetch, XHR, EventSource) | Bundle the data into the game or load it with a relative path or MotionPad.assets.url; the game has no network. |
| `E_CSP_EVAL` | eval, new Function or a string timer was used | Remove eval and new Function from the game and from the libraries it bundles; use a build of the library without them. |
| `E_CSP_INLINE` | An inline script or event-handler attribute | Move the code into a .js file loaded with a script tag that has a relative src. |
| `E_CSP_IMG` | An image from another origin or a data: image | Ship the image as a file in the package and use a relative path. |
| `E_CSP_WORKER` | A worker created from a blob: or another origin | Ship the worker as a file in the package and start it by relative path. |
| `E_CSP_OTHER` | Another security-policy violation | Read the message for the directive and remove what it blocked. |
| `E_EXTERNAL_REQUEST` | A request to an address outside the game | Bundle the file, or use a relative path or MotionPad.assets.url. |
| `E_WEBSOCKET` | A WebSocket was opened | Remove it; a game package has no network. |
| `W_EXTERNAL_URL` | An absolute URL in a source file | Remove external URLs from shipped code, or confirm the URL is only text in a comment or string. |
| `W_ROOT_ABSOLUTE_URL` | A path starting with / that will not resolve inside a package | Use a path relative to the page, without a leading slash. |

### browser

| Code | Meaning | Next |
|---|---|---|
| `E_NAVIGATION` | The page navigated away from the game | Remove the link or redirect; show information inside the game. |
| `E_DOWNLOAD` | A download was attempted | Remove the download link or saveAs call. |
| `E_POPUP` | A new window was opened | Remove window.open and target="_blank" links. |
| `E_SERVICE_WORKER` | A service worker is registered or configured | Remove the registration, or turn off the PWA / service worker option in the export preset, and rebuild. |
| `W_SERVICE_WORKER_POSSIBLE` | Code that may register a service worker | Check the code; remove any registration and rebuild. |
| `W_SERVICE_WORKER_FILE` | A file that looks like a service worker script | Remove the file if nothing needs it; hosts do not allow service workers. |
| `W_SERVICE_WORKER_NOT_SCANNED` | A file too large to scan for service worker registration | Make sure that file (often an engine runtime) does not register a service worker. |
| `E_PERMISSION` | The game asked for a device permission (camera, microphone, location ...) | Remove the request; the game does not need device permissions. |
| `E_DIALOG` | alert, confirm or prompt was used | Show messages in the game's own screens. |
| `E_FILE_CHOOSER` | A file chooser was opened | Remove the upload control. |
| `W_APP_UNSUPPORTED_API` | The source calls fullscreen, pointer lock, window.open, alert, confirm or prompt, which a compatible app does not support | Remove the call or keep it to the keyboard preview: the app already shows the game full screen and has no pointer, windows or dialogs; show messages in the game's own screens. |

### runtime

| Code | Meaning | Next |
|---|---|---|
| `E_UNCAUGHT` | An exception nobody caught | Read the message, find the cause in the source and fix it. |
| `E_CONSOLE_ERROR` | console.error was called, or a file failed to load | Read the message and fix the cause; a missing file shows as a failed load, so check the path. |
| `E_READY_TIMEOUT` | MotionPad.ready() was not called within 10 s of load | Call MotionPad.ready() once the first screen can be shown, and look for an earlier error in this list. |
| `E_PROBE_THREW` | window.__probe() threw | Make __probe return a plain object such as { state, score } without touching undefined values. |
| `E_SHOTS_STEP` | A shots step waited for a state the game never reached | Compare the step with what window.__probe() returns in a playtest, and fix the step or the game state it waits for. |
| `E_SHOTS_FILE` | The shots file is not one Studio reads (the message names the step) | Write it like this one, which is correct: { "steps": [ { "open": { "language": "en", "screen": "1024x768" } }, { "shot": "title" }, { "cell": 2, "holdMs": 120 }, { "waitFor": { "state": "play" }, "timeoutMs": 8000 }, { "cells": [4, { "cell": 6, "holdMs": 600 }] }, { "down": [1, 3] }, { "wait": 500 }, { "shot": "both-feet" }, { "up": [1, 3] }, { "reload": true }, { "shot": "again" } ] } Each step is one of those kinds; a tile is a cell or { "player": 0, "key": "left" }, and the names and values in waitFor are the ones the game's own window.__probe() returns. |
| `E_ATTRACT_NO_NEXT` | The game says that it can show itself, but names no tile to step on: no `next` in window.__probe() within 20 s after the page had loaded | Report `next` in window.__probe() on every screen from the moment the game has loaded: the steps that would help now, an empty list where nothing would (`mpstudio skill playtest-and-check simulated-players.md`). Or take "attract" out of game.json: a game need not show itself. |
| `E_ATTRACT_STUCK` | The game says that it can show itself, but stopped: for 8 s neither `score` nor `state` in window.__probe() changed | Where `MotionPad.attract === true`, let the game go on with nobody there: no title, menu or lesson, a new round by itself after the last one, and no waiting for a touch, for the focus or for sound, which a web site does not give it. Report a `score` that moves as the play does, at the latest every 5 s. Or take "attract" out of game.json. |
| `E_ATTRACT_NOT_PLAYING` | The game says that it can show itself, but never got to its play | Where `MotionPad.attract === true`, go straight to the play once the game has loaded: call MotionPad.ready() and then MotionPad.setRoute("game"), and let a step change `score` or `state` in window.__probe(). Or take "attract" out of game.json. |
| `W_ATTRACT_SAVES` | While it showed itself the game saved something in a place that a host does not keep apart: IndexedDB, a cookie or the Cache API | Save nothing where `MotionPad.attract === true`. MotionPad.storage, localStorage and sessionStorage need nothing: they are empty and forgotten then. |
| `E_PLAYTEST_TIMEOUT` | The session took longer than its time limit | Look for an endless loop, a huge load or a stuck loading screen; run `playtest` again alone. |
| `E_PLAYTEST_STOPPED` | The browser session stopped early | Run `playtest` again alone; if it repeats, look for a crash in the game start-up. |
| `E_BROWSER_MISSING` | No browser could be started | Install Google Chrome, or set MPSTUDIO_BROWSER to the path of a Chrome or Chromium executable; `mpstudio doctor` shows what was found. If the message names EPERM or EACCES, the environment (often an agent sandbox) does not allow starting programs. |
| `W_PAGE_BLANK` | Every picture taken while the game ran is one flat colour: the game started and drew nothing | Look at the screenshots, then at the code that draws the first screen (a canvas of no size, a scene never rendered, text in the background's colour). If a screen of one colour is the design, ignore this. |
| `W_STEPS_CHANGE_NOTHING` | No step on any tile changed what the game reports, with the keyboard or in host mode: it may not react to steps, or never leave its first screen | Play it with `mpstudio preview` and make sure steps from MotionPad.on('down') reach the game and take it out of its first screen, and that __probe reports what they change, such as { state, score }. If a game that does not answer steps is the design, or it starts only after a long intro or by standing on tiles longer than the two seconds tried here, ignore this. |
| `W_UNPARSEABLE_SOURCE` | A source file the scanner could not parse | Check the file for syntax errors; every URL in it is listed unfiltered. |

`W_PAGE_BLANK`, `W_STEPS_CHANGE_NOTHING` and `W_HOST_CENTRE_ONLY` (under host) say that the game may be impossible to play. They compare what `window.__probe()` returns before and after the steps, leaving out samples taken during a pause, a `paused` flag, the menu's `captain` and values that keep changing on their own, such as a frame time (the game is watched for half a second before the first step, so a clock that ticks more slowly still counts as a change); without a `__probe` only the pictures can be compared, and a start on the centre tile is not seen. They never stop an export, they are not given while the session has an error (fix that first), and a game that is meant to behave so can ignore them. `W_STEPS_CHANGE_NOTHING` cannot tell a game that is too hard, or whose target can never be reached: only playing shows that.

### host

What the host-mode session and the two screen-size passes find (see `host-mode.md`). Only `E_HOST_READY_TIMEOUT` fails the check. An error the host session meets that the keyboard session did not meet keeps its usual code (`E_UNCAUGHT`, `E_CONSOLE_ERROR`, ...) and its message starts with `host mode:`.

| Code | Meaning | Next |
|---|---|---|
| `E_HOST_READY_TIMEOUT` | In host mode (the way a compatible app runs the game) MotionPad.ready() was not called within 10 s of load | Call MotionPad.ready() whatever the device: do not wait for a tap, a key or a desktop-only API, and look for a host-mode error in this list. |
| `W_HOST_WAITS_FOR_TAP` | In host mode the steps did not advance the game, and it listens for pointer, touch or click input | A compatible app passes no touches to the game: start and advance every screen with MotionPad steps, and keep any tap handling optional. |
| `W_HOST_NO_PROGRESS` | In host mode the steps did not advance the game, though they did with the keyboard | Read steps only through MotionPad.on('down') and MotionPad.isHeld, never through keyboard events, and do not need cell 5 (it has no sensor). |
| `W_HOST_CENTRE_ONLY` | In host mode steps on the eight outer tiles left the game in its first state, and a step on the centre tile (cell 5) took it on | The real mat has no sensor in the centre, so nobody could get past this screen: let any of the cells 1 to 4 and 6 to 9 do what cell 5 does. If the game is meant to stay on its first screen this long and cell 5 is only a shortcut for testing, ignore this. |
| `W_HOST_PAUSE_IGNORED` | The picture kept changing after the host sent "pause" | On MotionPad.on('pause') stop the game clock, the world and the music until 'resume'; a small blinking label is fine. |
| `W_VIEWPORT_FIT` | At a phone or tablet screen size the canvas does not fill the screen, or the page scrolls | Size the canvas to the window (100vw x 100vh, resized on the resize event), keep the layout inside it at 20:9 and 4:3, and hide overflow. |
| `W_VIEWPORT_ERROR` | An error or a missing ready() seen only at a phone or tablet screen size | Read the message and fix the cause; make the layout code handle narrow (4:3) and wide (20:9) screens. |

### text

What the static scan finds in text a player reads: string literals in the built `.js` files (escaped text in a bundle included, comments and `console` calls left out) and the text, `alt`, `title`, `aria-label` and `placeholder` of the `.html` files. `W_APP_UNSUPPORTED_API` (under browser) comes from the same scan of the `.js` code. All three are warnings, at most five per code and file (the fifth says how many more), each with `file` and `line` in the output folder (for a bundle, the line in the built file; search the source for the quoted text). The scan reads patterns, so it cannot tell whether a hint is already shown only for the keyboard, and it reads a bundled library's strings too. Godot's engine runtime is skipped, and text inside a Godot `.pck` is not read: check the Godot game's labels yourself.

| Code | Meaning | Next |
|---|---|---|
| `W_TEXT_CELL_NUMBER` | Player-facing text names a cell by number ("4 + 6 同時", "cell 7", "step on 4") | Show the tile as a picture of the player's tiles, an arrow or a position word (mat-game-design, "Telling a player which tile to step"); keep cell numbers in code. |
| `W_TEXT_KEYBOARD_ONLY` | Player-facing text names keyboard keys ("方向鍵", "WASD", "arrow keys", "press Enter") | Show a keyboard hint only when MotionPad.source === 'keyboard' (the preview keys for cells 1 to 9 are Q W E / A S D / Z X C) and a mat hint otherwise; if the text is already shown only then, ignore this. |

### sound

| Code | Meaning | Next |
|---|---|---|
| `E_AUDIO_RULE` | A sound file over the high-frequency limit | Process the file as the game-audio skill describes, then check again. |
| `E_AUDIO_DECODE` | A sound file the browser cannot decode | Convert it to m4a or wav. |
| `E_SESSION_AUDIO` | Sound played during the live session is over the limit | Find which sound the game plays at that moment (see the game-audio skill) and process or lower it. If each sound passes by itself, they are louder together than a speaker can play: turn the whole mix down, with a lower master gain or a compressor. If the message names a sampleRate, the step with it is another one first: give every audio context 48000, since the check can refuse clean sound at another rate. |
| `E_SESSION_AUDIO_MEASURE` | The live session sound could not be measured, or not all of it: sound from an iframe, a page that loaded again or went to another page, more than 90 s of sound, a page that stalled while its sound went on, for longer than the 8 s that can be made up for, sound rendered offline at 48000 beside a context at another sampleRate, or samples that are not numbers (the message says which) | Change what the message names. For a page that stalled: load in smaller steps, or start the sound when loading is done. For samples that are not numbers: look for a division by 0 or a filter that runs away in the code that makes the sound. For anything else run the check again. |

### pad

| Code | Meaning | Next |
|---|---|---|
| `E_PAD` | The "pad" field in game.json is not valid | Fix "pad" as `mpstudio skill mat-game-design layouts.md` describes. |
| `E_PLAYERS_LIST` | The top-level "players" list in game.json is not valid | Keep "players" to [1], [2] or [1, 2] and declare the real range in "pad.players". |
| `E_PAD_SETUP` | pad-setup.json breaks a rule of the pad-setup format (the message names the layout, step, piece or tile) | Fix pad-setup.json where the message says, as `mpstudio skill mat-game-design layouts.md` describes; steps, pieces and feet count from 1, groups from 0. |
| `E_PAD_SETUP_FILE` | game.json names pad-setup.json (`"padSetup"`), but the project folder has none, or it is not a regular file of at most 64 KiB | Keep pad-setup.json a plain file (not a link or a folder) of at most 64 KiB next to game.json, or remove `"padSetup"` from game.json. |
| `E_PAD_SETUP_IN_OUTPUT` | A pad-setup.json at the top of the output folder, which is not the project folder, in a game whose game.json names one (`"padSetup"`) | Move it next to game.json (out of the static folder): the package's pad-setup.json is always taken from the project folder. |
| `W_PAD_SETUP_MISSING` | A custom mat layout that pad-setup.json gives no steps for, so a compatible app lays the mats out for it on its own | Add the layout to pad-setup.json next to game.json (one to three steps that show how to put its pieces together) and name the file in game.json with `"padSetup": "pad-setup.json"`, as `mpstudio skill mat-game-design layouts.md` describes. Without it the game still exports and plays, and any version of the app shows it. |

### metadata

| Code | Meaning | Next |
|---|---|---|
| `E_COVER_MISSING` | The declared cover is not in the output folder | Put the cover image in the output folder (for a build, in the static folder) or remove "cover" from game.json. |
| `E_COVER_TYPE` | The cover is not a png, jpg or webp image | Convert the cover to webp or png. |
| `W_NO_COVER` | The game names no cover, so a catalogue has no picture for it | Make a 16:9 picture (1920x1080 WebP suggested, under 300 KB), put it in the output folder (for a build, in the static folder) and name it in "cover" in game.json; `mpstudio skill export-game cover.md` has directions to offer the person. The game exports without one. |
| `W_COVER_RATIO` | The cover is not close to 16:9, the shape every cover is cut to, or its size cannot be read | Make the cover 16:9 (1920x1080 suggested) with nothing important at the edges; the message says how much of the picture is cut off now. The game exports as it is. |
| `W_COVER_LARGE` | The cover is larger than 300 KB | Save it as WebP at 1920x1080 with a lower quality until it is under 300 KB (about 150 KB is usual) and look at it again. The game exports as it is. |
| `E_VERSION_FORMAT` | The version does not look like 1.2.3 or 1.2.3-beta.1 | Set "version" in game.json to dotted numbers, optionally followed by - and a pre-release tag. |
| `E_TITLE_LENGTH` | The title is empty or too long | Give the game a title of 1 to 200 characters. |
| `E_TITLE_TEXT` | The title has half a character in it (an unpaired surrogate, which only a \u escape can write) | Write the character itself in game.json, in UTF-8; written as escapes, an emoji needs both halves, for example "\ud83d\ude00". |
| `E_TAGS_FORMAT` | The "tags" field in game.json is not a list | Write "tags" as a list of up to 8 ids from `mpstudio tags`, with at least one from "Genre", for example ["arcade", "coop", "jump"]. |
| `E_TAG_UNKNOWN` | A tag that is not in the fixed tag list | Pick ids from `mpstudio tags`; tags cannot be invented. |
| `E_TAG_RETIRED` | A tag from tag list version 2 that version 3 no longer has | Run `mpstudio upgrade .` in the project folder to see the plan (the tags it rewrites by the version 2 to 3 table, and any kit files), then `mpstudio upgrade --apply .`, which prints what it replaced and dropped. Check that the result still describes the game. |
| `E_TAG_COUNT` | More than 8 tags | Keep the 8 tags that describe the game best. |
| `E_TAG_GROUP_COUNT` | More tags from one group than it allows (Mechanics 3, Genre, Play mode, Movement, Theme & look and Occasion & mood 2 each) | Keep the tags from that group that describe the game best, within its limit (see `mpstudio tags`). |
| `E_TAG_DUPLICATE` | The same tag twice | Remove the repeated tag. |
| `E_TAG_NO_KIND` | No tag from the "Genre" group (kind), or no "tags" at all | Add the one or two Genre tags that say what kind of game it is (`mpstudio tags --group kind`), then the Play mode; export refuses a game without a Genre tag. |
| `E_LANGUAGES_FORMAT` | The "languages" field in game.json is not a list of 1 to 32 different language tags | Write "languages" as a list of the BCP 47 tags of the languages the game's text is in, each once, for example ["en"] or ["zh-Hant", "en"]. |
| `W_LANG_UNDECLARED` | game.json does not say which languages the game's text is in | Add "languages" to game.json, for example ["en"] or ["zh-Hant", "en"]; a host can then show players which languages the game has. |
| `W_LANG_NO_EN` | The game's "languages" has no English | English is recommended, so more players can read the game: add English text and "en" to "languages". A game in one language only is still accepted. |
| `E_LISTING_FILE` | listing.json is not a regular file of at most 64 KiB in the project folder | Keep listing.json a plain file (not a link or a folder) of at most 64 KiB next to game.json. |
| `E_LISTING_IN_OUTPUT` | A listing.json at the top of the output folder, which is not the project folder | Move it next to game.json (out of the static folder): the package's listing.json is always taken from the project folder. |
| `E_LISTING_JSON` | listing.json is not strict JSON in UTF-8 | Write listing.json as plain JSON in UTF-8 without a BOM, with no repeated key; `mpstudio listing` makes a valid one when there is none. |
| `E_LISTING_FORMAT` | listing.json does not have the listing shape | Start it with "format": "motionpad-listing" and "formatVersion": 1, and put the texts in "texts": { "<language tag>": { "title": "...", "summary": "...", "description": "...", "updateNotes": "..." } } (docs/tags-and-listing.md). |
| `E_LISTING_VERSION` | listing.json has a formatVersion this Studio does not read | Use "formatVersion": 1, or update Studio. |
| `E_LISTING_UNKNOWN_KEY` | A field listing.json does not have | Remove it. Only format, formatVersion, texts, rating and "note" (a reminder for the writer, not packed) are read, and in each language title, summary, description and updateNotes; tags, languages and players stay in game.json. |
| `E_LISTING_LANGUAGE` | A key of "texts" in listing.json is not a language tag, or a language is there twice | Use BCP 47 tags as in "languages", for example "zh-Hant" or "en", each once. |
| `E_LISTING_TEXT` | A listing text is missing or not text, or empty in a package (every language with a text needs a title) | Give every language that has a text a "title". In the project's listing.json a text still to be written stays "" and is not packed; in a package it must not be there. |
| `E_LISTING_TEXT_LENGTH` | A listing text is too long (title 40 and summary 80 columns, Chinese, Japanese and Korean characters counting 2; description 2000 and updateNotes 500 characters) | Shorten it; the limits are the ones a publishing service applies to the same fields. |
| `E_LISTING_RATING` | The "rating" in listing.json is not "all", "7+" or "12+" | Set "rating" to the youngest age the game suits ("all", "7+" or "12+"), or remove it and choose on the publishing form; the tool does not decide it. |
| `W_LISTING_MISSING` | The project has no listing.json, so the package carries no listing texts | Run `mpstudio listing` to make listing.json, then write the title, summary and description in the four languages of the catalogue, each for the people who read it. |
| `W_LISTING_NO_ZH_HANT` | listing.json has no Traditional Chinese ("zh-Hant") texts | Add "zh-Hant" texts with at least a title: a publishing service may require a Traditional Chinese title. |
| `W_LISTING_NO_EN` | listing.json has no English texts | English is recommended, so more players can read the listing: add "en" texts. A listing in one language is still accepted. |
| `W_LISTING_NOT_WRITTEN` | listing.json has a place for a language with no text in it yet, so the package does not carry that language | Write its texts for the people who read that language, or remove its entry from listing.json. Do not copy another language into it: Simplified Chinese (zh-Hans) is not a copy of Traditional Chinese (zh-Hant). |
| `W_LISTING_LANG_NOT_DECLARED` | listing.json has texts in a language the game does not declare in "languages" (the four of the catalogue, zh-Hant, zh-Hans, English and ja, never count: the listing has a place for them whatever the game's languages) | Add the language to "languages" in game.json if the game's text is in it; otherwise say in the listing which languages the game is in. |
| `W_NO_LICENSES` | Third-party assets or libraries but no licenses/third_party.txt | Add licenses/third_party.txt to the static folder listing each font, image, sound and library with its licence. |

### package

| Code | Meaning | Next |
|---|---|---|
| `E_PACKAGE_REJECTED` | A .mpsg file the import rules refuse | Export the package again from its project (`mpstudio export`). For `manifest_version` (a newer format, API or runtime version than this Studio reads, so a newer Studio made it): update MotionPad Studio, then verify again. |
| `W_MIN_PLAY` | The package needs a newer MotionPad Play than the first version (its minPlay); older versions of the app do not show the game | Nothing to fix: players update MotionPad Play to that version or newer. The message names the feature that needs it; leave that feature out only if the game must reach older versions of the app. |

### review

| Code | Meaning | Next |
|---|---|---|
| `E_REVIEW_FILE` | The review report is not a regular file of at most 256 KiB inside the project folder | Ask the person to put the downloaded report file in the project folder and pass its relative path; a link, folder, archive or file outside the project is refused. |
| `E_REVIEW_INVALID` | The review report does not follow the report format | Do not guess what it says; ask the person to download the report again, and read docs/review-report.md for the format. |
| `E_REVIEW_UNSUPPORTED` | The review report has a format or version this Studio does not read | Update Studio, or ask the person for the report in a version Studio reads; nothing in the file was used. |
| `W_REVIEW_UNKNOWN_CODE` | The review report holds findings whose codes Studio has no entry for (the count is in "count") | Run `check` and fix what it reports; ask the person what the publishing service says about the others. |

### perf

| Code | Meaning | Next |
|---|---|---|
| `E_PERF_REPORT_FILE` | The performance report is not a regular file of at most 2 MiB inside the project folder | Ask the person to put the report file the app shared in the project folder and pass its relative path; a link, folder or file outside the project is refused. |
| `E_PERF_REPORT_INVALID` | The performance report does not follow the report format | Do not guess what it says; ask the person to share the report from the app again, and read docs/perf-report.md for the format. |
| `E_PERF_REPORT_UNSUPPORTED` | The performance report has a format or version this Studio does not read | Update Studio, or ask the person for a report from an app version Studio reads; nothing in the file was used. |
| `W_PERF_FPS_LOW` | The game ran under 55 frames a second on the phone | Draw less per frame: fewer draw calls (batch or atlas sprites, share materials), smaller canvas or render scale, fewer lights and shadows; then play it on the phone again. |
| `W_PERF_SCRIPT_SLOW` | The game's own code takes more than 8 ms per frame on the phone | Profile the game loop in a browser with CPU throttling: move work out of the frame (precompute, cache, pool objects instead of allocating), and update only what changed. |
| `W_PERF_LONG_FRAMES` | More than one frame a minute took over 50 ms (a visible stutter) | Look for work that runs now and then: loading or decoding during play, garbage from per-frame allocations, shader compilation on first use; do it before play starts. |
| `W_PERF_MEMORY_RISING` | Memory kept rising during play | Look for something that grows every round and is never released: listeners, nodes, textures or sounds created again on restart; reuse them or free them. |

### video

What `mpstudio video` finds in a preview video, the one it recorded or any MP4 it is given. An error means that the video cannot be used; the warnings are for you to look at. `check` has no part in it. `export` judges `preview-video.mp4` the same way: an error leaves the video behind and never the game.

| Code | Meaning | Next |
|---|---|---|
| `E_VIDEO_FILE` | The preview video is no MP4 that can be read, is cut off, or is not put together as an MP4 has to be | Give the .mp4 file itself, whole. When it is whole and plays, save it again from the program it comes from, or run `ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`, which puts it in order and changes neither picture nor sound. `mpstudio video <dir>` records the game and writes one that fits. |
| `E_VIDEO_INDEX` | The MP4 cannot start to play while it is downloaded: its index (moov) is not at the front, or it is written in fragments | Record it with `mpstudio video <dir>`, which writes it the right way, or save it again in the program it comes from with "fast start" (also called "web optimised" or "progressive download") turned on. The pictures need no new encoding for it. A publishing service refuses it as it is. |
| `E_VIDEO_TRACKS` | The video has more or fewer tracks than one picture track and at most one sound track | Save it again with one picture track and one sound track or none, without subtitles, timecode, chapters or data tracks. |
| `E_VIDEO_PICTURE_CODEC` | The pictures are not H.264 with 4:2:0 colour and 8 bits | Save it again as H.264 (AVC), 8 bit, yuv420p; HEVC, VP9, AV1, 10 bit and 4:4:4 do not play on every phone. |
| `E_VIDEO_SOUND_CODEC` | The sound is neither AAC-LC nor Opus | Save it again with AAC-LC sound (not HE-AAC), or without sound. |
| `E_VIDEO_LENGTH` | The video is shorter than 5 or longer than 15 seconds, or says different lengths in different places | Make it about 10 seconds long and choose the ones that show best how it feels to play. |
| `E_VIDEO_SHAPE` | The video is not 16:9 across between 854x480 and 1280x720 in square pixels, or is turned, mirrored or scaled by a note in the file | Save it at 1280x720, upright and with square pixels. Do not stretch it: cut a game of another shape, or leave black at the sides. |
| `E_VIDEO_LOCATION` | The video says where it was recorded | Take the place out, and a publishing service will not refuse the video for it: on an iPhone or a Mac share or export it with Location turned off under Options, or run `ffmpeg -i in.mp4 -map_metadata -1 -map_metadata:s -1 -c copy -movflags +faststart out.mp4`, which changes neither picture nor sound. A video that Studio records never has it. |
| `E_VIDEO_FRAME_RATE` | The video has more than 30 pictures a second | Save it again at 30 pictures a second. |
| `E_VIDEO_TOO_BIG` | The video is over 4 MB | Save it again with fewer bits a second (2 Mbit/s is enough for a game at 720p), or make it shorter. |
| `E_VIDEO_BLACK` | The video is black from beginning to end | Look at the game with `mpstudio playtest <dir>` first; then record it again from a moment when it shows something. |
| `E_VIDEO_STILL` | Nothing moves in the video | Record a moment of play: let somebody step (a simulated player, or the steps of a shots file) and begin when the round runs (`--from <state>`). For one picture that stands still there is the cover. |
| `W_VIDEO_MENU` | The video looks like a menu or a wait, not like play | Look at its pictures. To record play, begin later: `--from <state>` waits for a state of window.__probe(), `--after <seconds>` waits longer, and in a shots file the step { "shot": "video" } says where to begin. If this is the moment to show, ignore this. |
| `W_VIDEO_FLASHING` | A large part of the picture seems to flash more than three times a second (a rough measure) | Watch the video with this in mind. Fast flashing can cause seizures, a review refuses it, and the video plays without being asked: choose another moment, and make the effect in the game slower or smaller. |
| `W_VIDEO_SILENT` | The video has nothing to be heard in it | If the game has sound, begin at a moment when it plays; if it has none, or on purpose, leave the sound out (`--no-sound`), so that nobody is offered sound where there is none. |
| `W_VIDEO_CHOPPY` | The game drew few pictures a second while it was recorded, so the video is not smooth | Record it again with nothing else heavy on this computer. If it stays like this, the game is slow here: draw less, or record it on a faster computer. |
| `E_VIDEO_PLAY` | The moment to record never came, or the game stopped before all of it was recorded | Read the states of the game in the answer and give one of them (`--from <state>`), or play up to the moment with a shots file (`--shots <file.json>`), and look at the way there with `mpstudio playtest <dir> --shots <file.json>` first. |
| `E_VIDEO_CUT` | The script of the cut could not be drawn to its end | Correct what the message says, in the line it names, and make the video again; the one you had is still there. What a script may use: `mpstudio skill export-game preview-cut.md`. |
| `E_VIDEO_WRITE` | The preview video, or a clip for one, could not be written into the project | Do what the message says, then do it again. What was there before is still there. |
| `E_VIDEO_BROWSER` | The browser cannot make an H.264 video | Install Google Chrome: Chromium builds without the H.264 encoder cannot record a preview. |

### project

| Code | Meaning | Next |
|---|---|---|
| `E_PROJECT_MISSING` | The project folder or file does not exist | Pass the folder that holds game.json; `mpstudio create <dir>` makes a new project there. |
| `E_PROJECT_CONFIG` | game.json is missing or not valid | Run the command inside the project folder, or fix the field the message names. |
| `E_BUILD_FAILED` | The build step failed | Fix the error the build printed in the source, then build again. |
| `W_BUILD` | The build finished with a warning | Read the warning; fix it if it names your code. One that ends "(check memory on a phone)" is about the Godot engine runtime: play the game for 10 minutes or more on a phone and watch its memory (`mpstudio skill godot-game web-export.md`). |
| `E_GODOT_MISSING` | Godot was not found | Install Godot 4.7 with its web export templates and put it on the PATH, or set MPSTUDIO_GODOT to its path; `mpstudio doctor` shows what was found. |
| `W_GODOT_VERSION` | Godot is not the tested version line | Install the tested Godot version, or rely on `check` rather than on the build. |
| `E_LIMITS` | The limits given are not valid | Pass limits as { "name": whole number } with values at or below the built-in ones. |
| `E_NEEDS_TERMINAL` | A command only a person at a terminal may run | Without a terminal, replacing a file that is not a package inside the project (export --overwrite) needs a person at a terminal: ask the person to run it in a terminal of their own. With the `CI` environment variable set, anything that would wait for a person on a page (a key step, a passphrase, replacing a package, pairing, the phone sensor) is refused with this code: it works only where the person can open the page, so run it there. |
| `E_NO_NETWORK_ADDRESS` | No local network address was found | Pass --host <address> with the computer's address on the network. |
| `E_LISTEN_BLOCKED` | The environment refused a local server on 127.0.0.1 (listen EPERM or EACCES) | The environment (often an agent's sandbox) does not allow listening on 127.0.0.1, which playtest, check and preview need; `mpstudio doctor` cannot see this. Use the MCP tools (playtest, check, preview), which the host usually starts outside the sandbox, or run the command outside the sandbox. |
| `E_ARGS` | The command was called with wrong or missing arguments | Run `mpstudio --help` and call the command as shown. |
| `E_INTERNAL` | An error with no specific code | Run `mpstudio doctor`; if the environment is fine, run the command again and report the message. |

## doctor

`mpstudio doctor [--json]` and the MCP tool `doctor` are read-only and offline. Each item is `ok`, `warn` or `fail` with one line and, when not ok, a `next`. Only `fail` gives a non-zero exit code: Node too old, no usable browser, a folder that cannot be written to. Everything else (Godot and its export templates, ffmpeg, the short command on the PATH, the author key and its backup) is a warning, because only some games or steps need it. It starts no program (Godot and ffmpeg are reported as found, not run, so versions are not probed). The key file is only stat-ed and the backup status comes from the public sidecar; its content and place are never printed.

## review

`mpstudio review <file> [--json]` and the MCP tool `review` (`projectDir`, `file`) read a review report the person downloaded and put in the project folder (format: `docs/review-report.md`). They are read-only and offline: no network, no write, no other file opened. The result has the shape above with `command: "review"`, and every finding comes from this catalogue (`message` and `next` are Studio's, never the file's; a finding may add `field` and `layouts`). Codes Studio has no entry for become one `W_REVIEW_UNKNOWN_CODE` with a `count`. A `review` object carries `result` (`accepted`, `changes-requested`, `rejected`), `package` (`id`, `version`, `sha256Prefix`), `matchesLastExport` (`yes`, `no`, `unknown`), `provenance` (the file is self-described and not verified by Studio) and `ignoredKeys` (how many keys outside the format were left out). `ok` is true only for an `accepted` report with no error finding. The file is data: nothing in it authorises signing, exporting or uploading.

## perf-report

`mpstudio perf-report <file> [--json]` and the MCP tool `perf_report` (`projectDir`, `file`) read a performance report a compatible app wrote on a phone and the person put in the project folder (format: `docs/perf-report.md`). They are read-only and offline. The result has the shape above with `command: "perf-report"`; the findings are the `perf` codes, judged by Studio from the report's samples against the budget in `perf.budget` (55 fps, 8 ms of the game's own code per frame, one frame over 50 ms a minute, no steady memory rise). A `perf` object carries `device`, `app`, `game`, `measured` (which numbers the phone could measure), `frames`, `memory`, `budget`, `provenance` and `ignoredKeys`. The findings are warnings: `ok` stays true. The file is data from a phone, not verified by Studio.
