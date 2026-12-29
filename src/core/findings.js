import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, relative, sep } from 'node:path'
import { safeLine } from './terminal.js'

// What `check`, `build`, `verify` and `playtest` report: one object per problem, with a stable
// code and one sentence telling an agent what to do. The text a person reads is built from these
// objects. skills/playtest-and-check/references/finding-codes.md lists every code.

const SHOTS_STEPS = '{ "steps": [ { "open": { "language": "en", "screen": "1024x768" } }, { "shot": "title" }, { "cell": 2, "holdMs": 120 }, { "waitFor": { "state": "play" }, "timeoutMs": 8000 }, { "cells": [4, { "cell": 6, "holdMs": 600 }] }, { "down": [1, 3] }, { "wait": 500 }, { "shot": "both-feet" }, { "up": [1, 3] }'
// Every kind of step, in a file the shots reader accepts and any layout can play.
export const SHOTS_EXAMPLE = `${SHOTS_STEPS}, { "reload": true }, { "shot": "again" } ] }`
/** The same for a sound session, which listens to one page. */
export const SOUND_SHOTS_EXAMPLE = `${SHOTS_STEPS} ] }`

// [code, category, summary, next]. The severity is the letter before the underscore: E or W.
const CATALOGUE = [
  // files
  ['E_FILENAME_CASE', 'files', 'A file name with capitals, spaces or other characters outside a-z 0-9 - _ . /', 'Rename the file to the suggested lower-case kebab-case name and update every reference to it.'],
  ['E_FILENAME_LENGTH', 'files', 'A file path that is too long', 'Shorten the file or folder name.'],
  ['E_FILENAME_INVALID', 'files', 'A file name the package format refuses (reserved name, empty or dot segment)', 'Rename the file; avoid names such as con, aux, nul and segments that are empty or dots.'],
  ['E_EXTENSION', 'files', 'A file type that cannot be in a package', 'Convert the file (images to webp or png, sound to m4a or wav, fonts to woff2) or remove it.'],
  ['E_SYMLINK', 'files', 'A symbolic link in the output folder, in the static folder the build copies, or where check results are written', 'Replace the link with a real copy of the file or folder, or remove it.'],
  ['E_RESERVED_NAME', 'files', 'manifest.json or manifest.sig at the package root', 'Rename the file; export writes those two itself.'],
  ['E_ENTRY_MISSING', 'files', 'The entry page declared in game.json is not in the output folder', 'Build the project, or fix "entry" in game.json to a file that exists in the output folder.'],
  // size
  ['E_FILE_TOO_BIG', 'size', 'A file over the per-file limit', 'Compress the file, subset a font, or split a long sound.'],
  ['E_TOTAL_TOO_BIG', 'size', 'The whole game over the total size limit', 'Remove unused files and compress the largest ones; `check` prints the size table.'],
  ['E_TOO_MANY_ENTRIES', 'size', 'More files than the entry limit', 'Merge or remove files.'],
  ['E_COMPRESSION_RATIO', 'size', 'A file that compresses further than the ratio limit', 'Check that the file is real content, not padding; replace it.'],
  ['W_WAV_LARGE', 'size', 'A long .wav sound', 'Encode long sounds and music as .m4a; short effects can stay .wav.'],
  // security policy
  ['E_CSP_CONNECT', 'security', 'The game tried to reach another host (fetch, XHR, EventSource)', 'Bundle the data into the game or load it with a relative path or MotionPad.assets.url; the game has no network.'],
  ['E_CSP_EVAL', 'security', 'eval, new Function or a string timer was used', 'Remove eval and new Function from the game and from the libraries it bundles; use a build of the library without them.'],
  ['E_CSP_INLINE', 'security', 'An inline script or event-handler attribute', 'Move the code into a .js file loaded with a script tag that has a relative src.'],
  ['E_CSP_IMG', 'security', 'An image from another origin or a data: image', 'Ship the image as a file in the package and use a relative path.'],
  ['E_CSP_WORKER', 'security', 'A worker created from a blob: or another origin', 'Ship the worker as a file in the package and start it by relative path.'],
  ['E_CSP_OTHER', 'security', 'Another security-policy violation', 'Read the message for the directive and remove what it blocked.'],
  ['E_EXTERNAL_REQUEST', 'security', 'A request to an address outside the game', 'Bundle the file, or use a relative path or MotionPad.assets.url.'],
  ['E_WEBSOCKET', 'security', 'A WebSocket was opened', 'Remove it; a game package has no network.'],
  ['W_EXTERNAL_URL', 'security', 'An absolute URL in a source file', 'Remove external URLs from shipped code, or confirm the URL is only text in a comment or string.'],
  ['W_ROOT_ABSOLUTE_URL', 'security', 'A path starting with / that will not resolve inside a package', 'Use a path relative to the page, without a leading slash.'],
  // what the browser may do
  ['E_NAVIGATION', 'browser', 'The page navigated away from the game', 'Remove the link or redirect; show information inside the game.'],
  ['E_DOWNLOAD', 'browser', 'A download was attempted', 'Remove the download link or saveAs call.'],
  ['E_POPUP', 'browser', 'A new window was opened', 'Remove window.open and target="_blank" links.'],
  ['E_SERVICE_WORKER', 'browser', 'A service worker is registered or configured', 'Remove the registration, or turn off the PWA / service worker option in the export preset, and rebuild.'],
  ['W_SERVICE_WORKER_POSSIBLE', 'browser', 'Code that may register a service worker', 'Check the code; remove any registration and rebuild.'],
  ['W_SERVICE_WORKER_FILE', 'browser', 'A file that looks like a service worker script', 'Remove the file if nothing needs it; hosts do not allow service workers.'],
  ['W_SERVICE_WORKER_NOT_SCANNED', 'browser', 'A file too large to scan for service worker registration', 'Make sure that file (often an engine runtime) does not register a service worker.'],
  ['E_PERMISSION', 'browser', 'The game asked for a device permission (camera, microphone, location ...)', 'Remove the request; the game does not need device permissions.'],
  ['E_DIALOG', 'browser', 'alert, confirm or prompt was used', 'Show messages in the game\'s own screens.'],
  ['E_FILE_CHOOSER', 'browser', 'A file chooser was opened', 'Remove the upload control.'],
  ['W_APP_UNSUPPORTED_API', 'browser', 'The source calls fullscreen, pointer lock, window.open, alert, confirm or prompt, which a compatible app does not support', 'Remove the call or keep it to the keyboard preview: the app already shows the game full screen and has no pointer, windows or dialogs; show messages in the game\'s own screens.'],
  // the session
  ['E_UNCAUGHT', 'runtime', 'An exception nobody caught', 'Read the message, find the cause in the source and fix it.'],
  ['E_CONSOLE_ERROR', 'runtime', 'console.error was called, or a file failed to load', 'Read the message and fix the cause; a missing file shows as a failed load, so check the path.'],
  ['E_READY_TIMEOUT', 'runtime', 'MotionPad.ready() was not called within 10 s of load', 'Call MotionPad.ready() once the first screen can be shown, and look for an earlier error in this list.'],
  ['E_PROBE_THREW', 'runtime', 'window.__probe() threw', 'Make __probe return a plain object such as { state, score } without touching undefined values.'],
  ['E_SHOTS_STEP', 'runtime', 'A shots step waited for a state the game never reached', 'Compare the step with what window.__probe() returns in a playtest, and fix the step or the game state it waits for.'],
  ['E_SHOTS_FILE', 'runtime', 'The shots file is not one Studio reads (the message names the step)', `Write it like this one, which is correct: ${SHOTS_EXAMPLE} Each step is one of those kinds; a tile is a cell or { "player": 0, "key": "left" }, and the names and values in waitFor are the ones the game's own window.__probe() returns.`],
  // a game that says it can show itself ("attract" in game.json)
  ['E_ATTRACT_NO_NEXT', 'runtime', 'The game says that it can show itself, but names no tile to step on: no `next` in window.__probe() within 20 s after the page had loaded', 'Report `next` in window.__probe() on every screen from the moment the game has loaded: the steps that would help now, an empty list where nothing would (`mpstudio skill playtest-and-check simulated-players.md`). Or take "attract" out of game.json: a game need not show itself.'],
  ['E_ATTRACT_STUCK', 'runtime', 'The game says that it can show itself, but stopped: for 8 s neither `score` nor `state` in window.__probe() changed', 'Where `MotionPad.attract === true`, let the game go on with nobody there: no title, menu or lesson, a new round by itself after the last one, and no waiting for a touch, for the focus or for sound, which a web site does not give it. Report a `score` that moves as the play does, at the latest every 5 s. Or take "attract" out of game.json.'],
  ['E_ATTRACT_NOT_PLAYING', 'runtime', 'The game says that it can show itself, but never got to its play', 'Where `MotionPad.attract === true`, go straight to the play once the game has loaded: call MotionPad.ready() and then MotionPad.setRoute("game"), and let a step change `score` or `state` in window.__probe(). Or take "attract" out of game.json.'],
  ['W_ATTRACT_SAVES', 'runtime', 'While it showed itself the game saved something in a place that a host does not keep apart: IndexedDB, a cookie or the Cache API', 'Save nothing where `MotionPad.attract === true`. MotionPad.storage, localStorage and sessionStorage need nothing: they are empty and forgotten then.'],
  ['E_PLAYTEST_TIMEOUT', 'runtime', 'The session took longer than its time limit', 'Look for an endless loop, a huge load or a stuck loading screen; run `playtest` again alone.'],
  ['E_PLAYTEST_STOPPED', 'runtime', 'The browser session stopped early', 'Run `playtest` again alone; if it repeats, look for a crash in the game start-up.'],
  ['E_BROWSER_MISSING', 'runtime', 'No browser could be started', 'Install Google Chrome, or set MPSTUDIO_BROWSER to the path of a Chrome or Chromium executable; `mpstudio doctor` shows what was found. If the message names EPERM or EACCES, the environment (often an agent sandbox) does not allow starting programs.'],
  ['W_PAGE_BLANK', 'runtime', 'Every picture taken while the game ran is one flat colour: the game started and drew nothing', 'Look at the screenshots, then at the code that draws the first screen (a canvas of no size, a scene never rendered, text in the background\'s colour). If a screen of one colour is the design, ignore this.'],
  ['W_STEPS_CHANGE_NOTHING', 'runtime', 'No step on any tile changed what the game reports, with the keyboard or in host mode: it may not react to steps, or never leave its first screen', 'Play it with `mpstudio preview` and make sure steps from MotionPad.on(\'down\') reach the game and take it out of its first screen, and that __probe reports what they change, such as { state, score }. If a game that does not answer steps is the design, or it starts only after a long intro or by standing on tiles longer than the two seconds tried here, ignore this.'],
  ['W_UNPARSEABLE_SOURCE', 'runtime', 'A source file the scanner could not parse', 'Check the file for syntax errors; every URL in it is listed unfiltered.'],
  // host mode and screen sizes
  ['E_HOST_READY_TIMEOUT', 'host', 'In host mode (the way a compatible app runs the game) MotionPad.ready() was not called within 10 s of load', 'Call MotionPad.ready() whatever the device: do not wait for a tap, a key or a desktop-only API, and look for a host-mode error in this list.'],
  ['W_HOST_WAITS_FOR_TAP', 'host', 'In host mode the steps did not advance the game, and it listens for pointer, touch or click input', 'A compatible app passes no touches to the game: start and advance every screen with MotionPad steps, and keep any tap handling optional.'],
  ['W_HOST_NO_PROGRESS', 'host', 'In host mode the steps did not advance the game, though they did with the keyboard', 'Read steps only through MotionPad.on(\'down\') and MotionPad.isHeld, never through keyboard events, and do not need cell 5 (it has no sensor).'],
  ['W_HOST_CENTRE_ONLY', 'host', 'In host mode steps on the eight outer tiles left the game in its first state, and a step on the centre tile (cell 5) took it on', 'The real mat has no sensor in the centre, so nobody could get past this screen: let any of the cells 1 to 4 and 6 to 9 do what cell 5 does. If the game is meant to stay on its first screen this long and cell 5 is only a shortcut for testing, ignore this.'],
  ['W_HOST_PAUSE_IGNORED', 'host', 'The picture kept changing after the host sent "pause"', 'On MotionPad.on(\'pause\') stop the game clock, the world and the music until \'resume\'; a small blinking label is fine.'],
  ['W_VIEWPORT_FIT', 'host', 'At a phone or tablet screen size the canvas does not fill the screen, or the page scrolls', 'Size the canvas to the window (100vw x 100vh, resized on the resize event), keep the layout inside it at 20:9 and 4:3, and hide overflow.'],
  ['W_VIEWPORT_ERROR', 'host', 'An error or a missing ready() seen only at a phone or tablet screen size', 'Read the message and fix the cause; make the layout code handle narrow (4:3) and wide (20:9) screens.'],
  // text a player reads
  ['W_TEXT_CELL_NUMBER', 'text', 'Player-facing text names a cell by number ("4 + 6 同時", "cell 7", "step on 4")', 'Show the tile as a picture of the player\'s tiles, an arrow or a position word (mat-game-design, "Telling a player which tile to step"); keep cell numbers in code.'],
  ['W_TEXT_KEYBOARD_ONLY', 'text', 'Player-facing text names keyboard keys ("方向鍵", "WASD", "arrow keys", "press Enter")', 'Show a keyboard hint only when MotionPad.source === \'keyboard\' (the preview keys for cells 1 to 9 are Q W E / A S D / Z X C) and a mat hint otherwise; if the text is already shown only then, ignore this.'],
  // sound
  ['E_AUDIO_RULE', 'sound', 'A sound file over the high-frequency limit', 'Process the file as the game-audio skill describes, then check again.'],
  ['E_AUDIO_DECODE', 'sound', 'A sound file the browser cannot decode', 'Convert it to m4a or wav.'],
  ['E_SESSION_AUDIO', 'sound', 'Sound played during the live session is over the limit', 'Find which sound the game plays at that moment (see the game-audio skill) and process or lower it. If each sound passes by itself, they are louder together than a speaker can play: turn the whole mix down, with a lower master gain or a compressor.'],
  ['E_SESSION_AUDIO_MEASURE', 'sound', 'The live session sound could not be measured, or not all of it: sound from an iframe, a page that loaded again or went to another page, more than 90 s of sound, a page that stalled while its sound went on, for longer than the 8 s that can be made up for, sound rendered offline at 48000 beside a context at another sampleRate, or samples that are not numbers (the message says which)', 'Change what the message names. For a page that stalled: load in smaller steps, or start the sound when loading is done. For samples that are not numbers: look for a division by 0 or a filter that runs away in the code that makes the sound. For anything else run the check again.'],
  // game.json
  ['E_PAD', 'pad', 'The "pad" field in game.json is not valid', 'Fix "pad" as skills/mat-game-design/references/layouts.md describes.'],
  ['E_PLAYERS_LIST', 'pad', 'The top-level "players" list in game.json is not valid', 'Keep "players" to [1], [2] or [1, 2] and declare the real range in "pad.players".'],
  ['E_PAD_SETUP', 'pad', 'pad-setup.json breaks a rule of the pad-setup format (the message names the layout, step, piece or tile)', 'Fix pad-setup.json where the message says, as skills/mat-game-design/references/layouts.md describes; steps, pieces and feet count from 1, groups from 0.'],
  ['E_PAD_SETUP_FILE', 'pad', 'game.json names pad-setup.json ("padSetup"), but the project folder has none, or it is not a regular file of at most 64 KiB', 'Keep pad-setup.json a plain file (not a link or a folder) of at most 64 KiB next to game.json, or remove "padSetup" from game.json.'],
  ['E_PAD_SETUP_IN_OUTPUT', 'pad', 'A pad-setup.json at the top of the output folder, which is not the project folder, in a game whose game.json names one ("padSetup")', 'Move it next to game.json (out of the static folder): the package\'s pad-setup.json is always taken from the project folder.'],
  ['W_PAD_SETUP_MISSING', 'pad', 'A custom mat layout that pad-setup.json gives no steps for, so a compatible app lays the mats out for it on its own', 'Add the layout to pad-setup.json next to game.json (one to three steps that show how to put its pieces together) and name the file in game.json with "padSetup": "pad-setup.json", as skills/mat-game-design/references/layouts.md describes. Without it the game still exports and plays, and any version of the app shows it.'],
  ['E_COVER_MISSING', 'metadata', 'The declared cover is not in the output folder', 'Put the cover image in the output folder (for a build, in the static folder) or remove "cover" from game.json.'],
  ['E_COVER_TYPE', 'metadata', 'The cover is not a png, jpg or webp image', 'Convert the cover to webp or png.'],
  ['W_NO_COVER', 'metadata', 'The game names no cover, so a catalogue has no picture for it', 'Make a 16:9 picture (1920x1080 WebP suggested, under 300 KB), put it in the output folder (for a build, in the static folder) and name it in "cover" in game.json; `mpstudio skill export-game cover.md` has directions to offer the person. The game exports without one.'],
  ['W_COVER_RATIO', 'metadata', 'The cover is not close to 16:9, the shape every cover is cut to, or its size cannot be read', 'Make the cover 16:9 (1920x1080 suggested) with nothing important at the edges; the message says how much of the picture is cut off now. The game exports as it is.'],
  ['W_COVER_LARGE', 'metadata', 'The cover is larger than 300 KB', 'Save it as WebP at 1920x1080 with a lower quality until it is under 300 KB (about 150 KB is usual) and look at it again. The game exports as it is.'],
  ['E_VERSION_FORMAT', 'metadata', 'The version does not look like 1.2.3 or 1.2.3-beta.1', 'Set "version" in game.json to dotted numbers, optionally followed by - and a pre-release tag.'],
  ['E_TITLE_LENGTH', 'metadata', 'The title is empty or too long', 'Give the game a title of 1 to 200 characters.'],
  ['E_TITLE_TEXT', 'metadata', 'The title has half a character in it (an unpaired surrogate, which only a \\u escape can write)', 'Write the character itself in game.json, in UTF-8; written as escapes, an emoji needs both halves, for example "\\ud83d\\ude00".'],
  ['E_TAGS_FORMAT', 'metadata', 'The "tags" field in game.json is not a list', 'Write "tags" as a list of up to 8 ids from `mpstudio tags`, with at least one from "Genre", for example ["arcade", "coop", "jump"].'],
  ['E_TAG_UNKNOWN', 'metadata', 'A tag that is not in the fixed tag list', 'Pick ids from `mpstudio tags`; tags cannot be invented.'],
  ['E_TAG_RETIRED', 'metadata', 'A tag from tag list version 2 that version 3 no longer has', 'Run `mpstudio upgrade .` in the project folder to see the plan (the tags it rewrites by the version 2 to 3 table, and any kit files), then `mpstudio upgrade --apply .`, which prints what it replaced and dropped. Check that the result still describes the game.'],
  ['E_TAG_COUNT', 'metadata', 'More than 8 tags', 'Keep the 8 tags that describe the game best.'],
  ['E_TAG_GROUP_COUNT', 'metadata', 'More tags from one group than it allows (Mechanics 3, Genre, Play mode, Movement, Theme & look and Occasion & mood 2 each)', 'Keep the tags from that group that describe the game best, within its limit (see `mpstudio tags`).'],
  ['E_TAG_DUPLICATE', 'metadata', 'The same tag twice', 'Remove the repeated tag.'],
  ['E_TAG_NO_KIND', 'metadata', 'No tag from the "Genre" group (kind), or no "tags" at all', 'Add the one or two Genre tags that say what kind of game it is (`mpstudio tags --group kind`), then the Play mode; export refuses a game without a Genre tag.'],
  ['E_LANGUAGES_FORMAT', 'metadata', 'The "languages" field in game.json is not a list of 1 to 32 different language tags', 'Write "languages" as a list of the BCP 47 tags of the languages the game\'s text is in, each once, for example ["en"] or ["zh-Hant", "en"].'],
  ['W_LANG_UNDECLARED', 'metadata', 'game.json does not say which languages the game\'s text is in', 'Add "languages" to game.json, for example ["en"] or ["zh-Hant", "en"]; a host can then show players which languages the game has.'],
  ['W_LANG_NO_EN', 'metadata', 'The game\'s "languages" has no English', 'English is recommended, so more players can read the game: add English text and "en" to "languages". A game in one language only is still accepted.'],
  ['E_LISTING_FILE', 'metadata', 'listing.json is not a regular file of at most 64 KiB in the project folder', 'Keep listing.json a plain file (not a link or a folder) of at most 64 KiB next to game.json.'],
  ['E_LISTING_IN_OUTPUT', 'metadata', 'A listing.json at the top of the output folder, which is not the project folder', 'Move it next to game.json (out of the static folder): the package\'s listing.json is always taken from the project folder.'],
  ['E_LISTING_JSON', 'metadata', 'listing.json is not strict JSON in UTF-8', 'Write listing.json as plain JSON in UTF-8 without a BOM, with no repeated key; `mpstudio listing` makes a valid one when there is none.'],
  ['E_LISTING_FORMAT', 'metadata', 'listing.json does not have the listing shape', 'Start it with "format": "motionpad-listing" and "formatVersion": 1, and put the texts in "texts": { "<language tag>": { "title": "...", "summary": "...", "description": "...", "updateNotes": "..." } } (docs/tags-and-listing.md).'],
  ['E_LISTING_VERSION', 'metadata', 'listing.json has a formatVersion this Studio does not read', 'Use "formatVersion": 1, or update Studio.'],
  ['E_LISTING_UNKNOWN_KEY', 'metadata', 'A field listing.json does not have', 'Remove it. Only format, formatVersion, texts, rating and "note" (a reminder for the writer, not packed) are read, and in each language title, summary, description and updateNotes; tags, languages and players stay in game.json.'],
  ['E_LISTING_LANGUAGE', 'metadata', 'A key of "texts" in listing.json is not a language tag, or a language is there twice', 'Use BCP 47 tags as in "languages", for example "zh-Hant" or "en", each once.'],
  ['E_LISTING_TEXT', 'metadata', 'A listing text is missing or not text, or empty in a package (every language with a text needs a title)', 'Give every language that has a text a "title". In the project\'s listing.json a text still to be written stays "" and is not packed; in a package it must not be there.'],
  ['E_LISTING_TEXT_LENGTH', 'metadata', 'A listing text is too long (title 40 and summary 80 columns, Chinese, Japanese and Korean characters counting 2; description 2000 and updateNotes 500 characters)', 'Shorten it; the limits are the ones a publishing service applies to the same fields.'],
  ['E_LISTING_RATING', 'metadata', 'The "rating" in listing.json is not "all", "7+" or "12+"', 'Set "rating" to the youngest age the game suits ("all", "7+" or "12+"), or remove it and choose on the publishing form; the tool does not decide it.'],
  ['W_LISTING_MISSING', 'metadata', 'The project has no listing.json, so the package carries no listing texts', 'Run `mpstudio listing` to make listing.json, then write the title, summary and description in the four languages of the catalogue, each for the people who read it.'],
  ['W_LISTING_NO_ZH_HANT', 'metadata', 'listing.json has no Traditional Chinese ("zh-Hant") texts', 'Add "zh-Hant" texts with at least a title: a publishing service may require a Traditional Chinese title.'],
  ['W_LISTING_NO_EN', 'metadata', 'listing.json has no English texts', 'English is recommended, so more players can read the listing: add "en" texts. A listing in one language is still accepted.'],
  ['W_LISTING_NOT_WRITTEN', 'metadata', 'listing.json has a place for a language with no text in it yet, so the package does not carry that language', 'Write its texts for the people who read that language, or remove its entry from listing.json. Do not copy another language into it: Simplified Chinese (zh-Hans) is not a copy of Traditional Chinese (zh-Hant).'],
  ['W_LISTING_LANG_NOT_DECLARED', 'metadata', 'listing.json has texts in a language the game does not declare in "languages" (the four of the catalogue, zh-Hant, zh-Hans, English and ja, never count: the listing has a place for them whatever the game\'s languages)', 'Add the language to "languages" in game.json if the game\'s text is in it; otherwise say in the listing which languages the game is in.'],
  ['W_NO_LICENSES', 'metadata', 'Third-party assets or libraries but no licenses/third_party.txt', 'Add licenses/third_party.txt to the static folder listing each font, image, sound and library with its licence.'],
  // packages
  ['E_PACKAGE_REJECTED', 'package', 'A .mpsg file the import rules refuse', 'Export the package again from its project (`mpstudio export`).'],
  ['W_MIN_PLAY', 'package', 'The package needs a newer MotionPad Play than the first version (its minPlay); older versions of the app do not show the game', 'Nothing to fix: players update MotionPad Play to that version or newer. The message names the feature that needs it; leave that feature out only if the game must reach older versions of the app.'],
  // a review report read from a file
  ['E_REVIEW_FILE', 'review', 'The review report is not a regular file of at most 256 KiB inside the project folder', 'Ask the person to put the downloaded report file in the project folder and pass its relative path; a link, folder, archive or file outside the project is refused.'],
  ['E_REVIEW_INVALID', 'review', 'The review report does not follow the report format', 'Do not guess what it says; ask the person to download the report again, and read docs/review-report.md for the format.'],
  ['E_REVIEW_UNSUPPORTED', 'review', 'The review report has a format or version this Studio does not read', 'Update Studio, or ask the person for the report in a version Studio reads; nothing in the file was used.'],
  ['W_REVIEW_UNKNOWN_CODE', 'review', 'The review report holds findings whose codes Studio has no entry for (the count is in "count")', 'Run `check` and fix what it reports; ask the person what the publishing service says about the others.'],
  // a performance report a compatible app wrote on a phone
  ['E_PERF_REPORT_FILE', 'perf', 'The performance report is not a regular file of at most 2 MiB inside the project folder', 'Ask the person to put the report file the app shared in the project folder and pass its relative path; a link, folder or file outside the project is refused.'],
  ['E_PERF_REPORT_INVALID', 'perf', 'The performance report does not follow the report format', 'Do not guess what it says; ask the person to share the report from the app again, and read docs/perf-report.md for the format.'],
  ['E_PERF_REPORT_UNSUPPORTED', 'perf', 'The performance report has a format or version this Studio does not read', 'Update Studio, or ask the person for a report from an app version Studio reads; nothing in the file was used.'],
  ['W_PERF_FPS_LOW', 'perf', 'The game ran under 55 frames a second on the phone', 'Draw less per frame: fewer draw calls (batch or atlas sprites, share materials), smaller canvas or render scale, fewer lights and shadows; then play it on the phone again.'],
  ['W_PERF_SCRIPT_SLOW', 'perf', 'The game\'s own code takes more than 8 ms per frame on the phone', 'Profile the game loop in a browser with CPU throttling: move work out of the frame (precompute, cache, pool objects instead of allocating), and update only what changed.'],
  ['W_PERF_LONG_FRAMES', 'perf', 'More than one frame a minute took over 50 ms (a visible stutter)', 'Look for work that runs now and then: loading or decoding during play, garbage from per-frame allocations, shader compilation on first use; do it before play starts.'],
  ['W_PERF_MEMORY_RISING', 'perf', 'Memory kept rising during play', 'Look for something that grows every round and is never released: listeners, nodes, textures or sounds created again on restart; reuse them or free them.'],
  // the preview video of a game
  ['E_VIDEO_FILE', 'video', 'The preview video is no MP4 that can be read, is cut off, or is not put together as an MP4 has to be', 'Give the .mp4 file itself, whole. When it is whole and plays, save it again from the program it comes from, or run `ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`, which puts it in order and changes neither picture nor sound. `mpstudio video <dir>` records the game and writes one that fits.'],
  ['E_VIDEO_INDEX', 'video', 'The MP4 cannot start to play while it is downloaded: its index (moov) is not at the front, or it is written in fragments', 'Record it with `mpstudio video <dir>`, which writes it the right way, or save it again in the program it comes from with "fast start" (also called "web optimised" or "progressive download") turned on. The pictures need no new encoding for it. A publishing service refuses it as it is.'],
  ['E_VIDEO_TRACKS', 'video', 'The video has more or fewer tracks than one picture track and at most one sound track', 'Save it again with one picture track and one sound track or none, without subtitles, timecode, chapters or data tracks.'],
  ['E_VIDEO_PICTURE_CODEC', 'video', 'The pictures are not H.264 with 4:2:0 colour and 8 bits', 'Save it again as H.264 (AVC), 8 bit, yuv420p; HEVC, VP9, AV1, 10 bit and 4:4:4 do not play on every phone.'],
  ['E_VIDEO_SOUND_CODEC', 'video', 'The sound is neither AAC-LC nor Opus', 'Save it again with AAC-LC sound (not HE-AAC), or without sound.'],
  ['E_VIDEO_LENGTH', 'video', 'The video is shorter than 5 or longer than 15 seconds, or says different lengths in different places', 'Make it about 10 seconds long and choose the ones that show best how it feels to play.'],
  ['E_VIDEO_SHAPE', 'video', 'The video is not 16:9 across between 854x480 and 1280x720 in square pixels, or is turned, mirrored or scaled by a note in the file', 'Save it at 1280x720, upright and with square pixels. Do not stretch it: cut a game of another shape, or leave black at the sides.'],
  ['E_VIDEO_LOCATION', 'video', 'The video says where it was recorded', 'Take the place out, and a publishing service will not refuse the video for it: on an iPhone or a Mac share or export it with Location turned off under Options, or run `ffmpeg -i in.mp4 -map_metadata -1 -map_metadata:s -1 -c copy -movflags +faststart out.mp4`, which changes neither picture nor sound. A video that Studio records never has it.'],
  ['E_VIDEO_FRAME_RATE', 'video', 'The video has more than 30 pictures a second', 'Save it again at 30 pictures a second.'],
  ['E_VIDEO_TOO_BIG', 'video', 'The video is over 4 MB', 'Save it again with fewer bits a second (2 Mbit/s is enough for a game at 720p), or make it shorter.'],
  ['E_VIDEO_BLACK', 'video', 'The video is black from beginning to end', 'Look at the game with `mpstudio playtest <dir>` first; then record it again from a moment when it shows something.'],
  ['E_VIDEO_STILL', 'video', 'Nothing moves in the video', 'Record a moment of play: let somebody step (a simulated player, or the steps of a shots file) and begin when the round runs (`--from <state>`). For one picture that stands still there is the cover.'],
  ['W_VIDEO_MENU', 'video', 'The video looks like a menu or a wait, not like play', 'Look at its pictures. To record play, begin later: `--from <state>` waits for a state of window.__probe(), `--after <seconds>` waits longer, and in a shots file the step { "shot": "video" } says where to begin. If this is the moment to show, ignore this.'],
  ['W_VIDEO_FLASHING', 'video', 'A large part of the picture seems to flash more than three times a second (a rough measure)', 'Watch the video with this in mind. Fast flashing can cause seizures, a review refuses it, and the video plays without being asked: choose another moment, and make the effect in the game slower or smaller.'],
  ['W_VIDEO_SILENT', 'video', 'The video has nothing to be heard in it', 'If the game has sound, begin at a moment when it plays; if it has none, or on purpose, leave the sound out (`--no-sound`), so that nobody is offered sound where there is none.'],
  ['W_VIDEO_CHOPPY', 'video', 'The game drew few pictures a second while it was recorded, so the video is not smooth', 'Record it again with nothing else heavy on this computer. If it stays like this, the game is slow here: draw less, or record it on a faster computer.'],
  ['E_VIDEO_PLAY', 'video', 'The moment to record never came, or the game stopped before all of it was recorded', 'Read the states of the game in the answer and give one of them (`--from <state>`), or play up to the moment with a shots file (`--shots <file.json>`), and look at the way there with `mpstudio playtest <dir> --shots <file.json>` first.'],
  ['E_VIDEO_CUT', 'video', 'The script of the cut could not be drawn to its end', 'Correct what the message says, in the line it names, and make the video again; the one you had is still there. What a script may use: `mpstudio skill export-game preview-cut.md`.'],
  ['E_VIDEO_WRITE', 'video', 'The preview video, or a clip for one, could not be written into the project', 'Do what the message says, then do it again. What was there before is still there.'],
  ['E_VIDEO_BROWSER', 'video', 'The browser cannot make an H.264 video', 'Install Google Chrome: Chromium builds without the H.264 encoder cannot record a preview.'],
  // commands and environment
  ['E_PROJECT_MISSING', 'project', 'The project folder or file does not exist', 'Pass the folder that holds game.json; `mpstudio create <dir>` makes a new project there.'],
  ['E_PROJECT_CONFIG', 'project', 'game.json is missing or not valid', 'Run the command inside the project folder, or fix the field the message names.'],
  ['E_BUILD_FAILED', 'project', 'The build step failed', 'Fix the error the build printed in the source, then build again.'],
  ['W_BUILD', 'project', 'The build finished with a warning', 'Read the warning; fix it if it names your code. One that ends "(check memory on a phone)" is about the Godot engine runtime: play the game for 10 minutes or more on a phone and watch its memory (`mpstudio skill godot-game web-export.md`).'],
  ['E_GODOT_MISSING', 'project', 'Godot was not found', 'Install Godot 4.7 with its web export templates and put it on the PATH, or set MPSTUDIO_GODOT to its path; `mpstudio doctor` shows what was found.'],
  ['W_GODOT_VERSION', 'project', 'Godot is not the tested version line', 'Install the tested Godot version, or rely on `check` rather than on the build.'],
  ['E_LIMITS', 'project', 'The limits given are not valid', 'Pass limits as { "name": whole number } with values at or below the built-in ones.'],
  ['E_NEEDS_TERMINAL', 'project', 'A command only a person at a terminal may run', 'This step needs a person: with the CI environment variable set, steps that would wait for a person on a page (key steps, pair, preview --sensor, export --overwrite, signing with a passphrase) refuse at once. Run it without CI, where Studio opens a page for the person, or ask the person to run it in a terminal of their own.'],
  ['E_NO_NETWORK_ADDRESS', 'project', 'No local network address was found', 'Pass --host <address> with the computer\'s address on the network.'],
  ['E_LISTEN_BLOCKED', 'project', 'The environment refused a local server on 127.0.0.1 (listen EPERM or EACCES)', 'The environment (often an agent\'s sandbox) does not allow listening on 127.0.0.1, which playtest, check and preview need; `mpstudio doctor` cannot see this. Use the MCP tools (playtest, check, preview), which the host usually starts outside the sandbox, or run the command outside the sandbox.'],
  ['E_ARGS', 'project', 'The command was called with wrong or missing arguments', 'Run `mpstudio --help` and call the command as shown.'],
  ['E_INTERNAL', 'project', 'An error with no specific code', 'Run `mpstudio doctor`; if the environment is fine, run the command again and report the message.'],
]

export const CODES = Object.freeze(Object.fromEntries(CATALOGUE.map(([code, category, summary, next]) => [code, Object.freeze({ code, severity: code.startsWith('E_') ? 'error' : 'warning', category, summary, next })])))

const unknown = (code) => { throw new Error(`unknown finding code ${code}`) }

/**
 * One finding. extra: { file, line, layout, next, key }. `key` says which findings are the
 * same root cause (default: the message); `layout` is the mat layout whose session found it;
 * both stay internal and `layouts` is what the output carries.
 */
export function makeFinding(code, message, extra = {}) {
  const def = CODES[code] ?? unknown(code)
  const f = { code, severity: def.severity, category: def.category, message, next: extra.next ?? def.next }
  if (extra.file !== undefined) f.file = extra.file
  if (extra.line !== undefined) f.line = extra.line
  for (const hidden of ['layout', 'key']) {
    if (extra[hidden] !== undefined) Object.defineProperty(f, hidden, { value: extra[hidden], enumerable: false, writable: true, configurable: true })
  }
  return f
}

// The reader's codes whose cause a new export with this Studio does not mend.
const REJECTED_NEXT = Object.freeze({
  manifest_version: 'The package needs a newer package reader than this Studio has (a newer format, API or runtime version: a newer Studio made it). Update MotionPad Studio, then run `mpstudio verify <file>` again.',
})

/** The next step for a package the reader refused with this code. */
export const rejectedNext = (code) => REJECTED_NEXT[code] ?? CODES.E_PACKAGE_REJECTED.next

/** The finding for a package the reader refused: r is readPackage's { code, detail }. */
export const packageRejectedFinding = (r) => makeFinding('E_PACKAGE_REJECTED', `REJECTED ${r.code}: ${r.detail}`, { next: rejectedNext(r.code) })

export const errorMessages = (findings) => findings.filter(f => f.severity === 'error').map(f => f.message)
export const warningMessages = (findings) => findings.filter(f => f.severity === 'warning').map(f => f.message)

/** Puts the layout whose session found these on each of them. */
export function tagLayout(findings, layout) {
  if (layout === undefined) return findings
  for (const f of findings) Object.defineProperty(f, 'layout', { value: layout, enumerable: false, writable: true, configurable: true })
  return findings
}

// Chrome's own sentences. The last one is all that a refused full screen says.
const NO_TOUCH = /because (?:the )?user (?:didn't interact with the document|hasn't tapped on the frame)|(?:Must be handling|can only be initiated by|that never had) a user gesture|A user gesture is required to request|^(?:\w+: )?Failed to execute '[^']+' on '[^']+': .*requires user activation|Permissions check failed/
const FETCH_FAILURE = /^(?:TypeError: )?(?:Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed)$/
const hasCode = (list, ...codes) => list.some(f => codes.includes(f.code))

/**
 * Within one session: a console error or an exception that only repeats a security-policy
 * violation the same session already reported is folded into that violation. A report with no
 * matching violation stays where it is. Entries carry `echo: { code }` or `echo: { fetch: true }`.
 */
export function foldEchoes(findings, echoes) {
  const kept = []
  for (const f of findings) {
    const echo = echoes.get(f)
    const folds = echo && (echo.code
      ? findings.some(o => o.code === echo.code && !echoes.has(o))
      : hasCode(findings, 'E_CSP_CONNECT', 'E_EXTERNAL_REQUEST'))
    if (!folds) { kept.push(f); continue }
    const target = findings.find(o => !echoes.has(o) && (echo.code ? o.code === echo.code : ['E_CSP_CONNECT', 'E_EXTERNAL_REQUEST'].includes(o.code)))
    target.folded = (target.folded ?? 0) + 1
  }
  return kept
}

/** The security-policy code for a violated directive and what it blocked. */
export function cspCode(directive, blocked = '') {
  const d = String(directive)
  if (d.startsWith('connect-src')) return 'E_CSP_CONNECT'
  if (d.startsWith('script-src') || d === 'default-src') {
    if (/^(?:eval|wasm-eval)$/.test(blocked) || /unsafe-eval|evaluat/i.test(blocked)) return 'E_CSP_EVAL'
    if (blocked === 'inline') return 'E_CSP_INLINE'
  }
  if (d.startsWith('img-src')) return 'E_CSP_IMG'
  if (d.startsWith('worker-src')) return 'E_CSP_WORKER'
  return 'E_CSP_OTHER'
}

/** What a browser console line says about a security-policy violation: { code } or null. */
export function cspFromConsole(text) {
  if (/Refused to connect|Fetch API cannot load .* violates/i.test(text)) return { code: 'E_CSP_CONNECT' }
  const m = /Content Security Policy directive:? ["']?([a-z-]+)/i.exec(text) ?? /violates the following Content Security Policy/i.exec(text)
  if (!m) return null
  if (/evaluat(?:e|ing) a string|(?<!wasm-)unsafe-eval' is not an allowed/i.test(text)) return { code: 'E_CSP_EVAL' }
  if (/inline/i.test(text) && /script/i.test(text)) return { code: 'E_CSP_INLINE' }
  return { code: m[1] ? cspCode(m[1]) : 'E_CSP_OTHER' }
}

export const isFetchFailure = (text) => FETCH_FAILURE.test(text.trim())

/**
 * Whether Chrome refused something because nobody has touched the page yet: sound, vibration, the full screen, the
 * pointer. text: a line of the console, where a game may tell it with words of its own, or the message of an exception,
 * and then name: the exception's. One that the game made itself is an Error of its own and never counts.
 */
export const lacksTouch = (text, name) => name !== 'Error' && NO_TOUCH.test(text)

/**
 * The same root cause once. Findings with the same code and key become one, listing the layouts
 * they occurred in.
 * Errors come first, then warnings, each in the order first seen.
 */
export function consolidate(list, { layoutCount = 0 } = {}) {
  const byId = new Map()
  for (const f of list) {
    const id = `${f.code}|${f.key ?? f.message}`
    const seen = byId.get(id)
    if (!seen) {
      const copy = { ...f }
      for (const k of ['key', 'layout']) if (f[k] !== undefined) Object.defineProperty(copy, k, { value: f[k], enumerable: false, writable: true, configurable: true })
      copy._layouts = f.layout !== undefined ? [f.layout] : []
      byId.set(id, copy)
    } else {
      if (f.layout !== undefined && !seen._layouts.includes(f.layout)) seen._layouts.push(f.layout)
      if (f.folded) seen.folded = (seen.folded ?? 0) + f.folded
    }
  }
  const all = [...byId.values()]
  const out = all
  return [...out.filter(f => f.severity === 'error'), ...out.filter(f => f.severity === 'warning')].map(({ _layouts, ...f }) => {
    const done = { ...f }
    if (_layouts.length > 0 && layoutCount > 1) done.layouts = _layouts
    return order(done)
  })
}

// A fixed key order, so reports from two runs compare line by line.
function order(f) {
  const out = {}
  for (const k of ['code', 'severity', 'category', 'message', 'file', 'line', 'layouts', 'folded', 'next']) if (f[k] !== undefined) out[k] = f[k]
  return out
}

/** The lines `check` prints for one finding (a person reads these; an agent reads the objects). */
export function findingLines(f) {
  const where = [f.file !== undefined ? `at ${f.file}${f.line !== undefined ? `:${f.line}` : ''}` : null, f.layouts ? `layouts: ${f.layouts.join(', ')}` : null, f.folded ? `${f.folded} related report(s) folded in` : null].filter(Boolean)
  return [`${f.severity}: ${f.message}`, `  ${f.code}${where.length ? `; ${where.join('; ')}` : ''}`, `  next: ${f.next}`].map(safeLine)
}

/** Counts of findings per category, in the order the categories are first met. */
export function categoryCounts(findings) {
  const counts = new Map()
  for (const f of findings) {
    if (f.severity !== 'error') continue
    counts.set(f.category, (counts.get(f.category) ?? 0) + 1)
  }
  return [...counts]
}

export const CATEGORY_TITLES = Object.freeze({
  files: 'Files and names', size: 'Size', security: 'Security policy', browser: 'Browser capabilities', runtime: 'Session and exceptions',
  sound: 'Sound', text: 'Player-facing text', host: 'Host mode and screen sizes', pad: 'Mat layout', review: 'Review report', perf: 'Performance on a phone', video: 'Preview video', metadata: 'Cover, version and title', package: 'Package', project: 'Project and commands',
})

/**
 * Turns anything thrown at the command-line or MCP boundary into { code, message, next }.
 * An error made with StudioError keeps its own code and next; the others are matched by their
 * message, and an unmatched one gets E_INTERNAL.
 */
export class StudioError extends Error {
  constructor(message, code, next) {
    super(message)
    this.studioCode = code
    this.next = next
  }
}

const THROWN = [
  [/is only available to a person at a terminal/, 'E_NEEDS_TERMINAL'],
  [/no LAN address/, 'E_NO_NETWORK_ADDRESS'],
  [/^Godot was not found/, 'E_GODOT_MISSING'],
  [/^build failed|failed \(godot exit|export did not write|GODOT_CONFIG was not found|must contain \/\*GODOT_CONFIG/, 'E_BUILD_FAILED'],
  [/^game\.json: build\.|^game\.json has no "build"|"dist" must be a folder|the shell folder needs/, 'E_PROJECT_CONFIG'],
  [/^cannot read .*game\.json|^game\.json: |^no game\.json in /, 'E_PROJECT_CONFIG'],
  [/^limits:|--limit|--limits/, 'E_LIMITS'],
  [/^entry .* is not in /, 'E_ENTRY_MISSING'],
]

export function explainError(error, { target } = {}) {
  const message = error instanceof Error ? error.message : String(error)
  if (error?.studioCode) return { code: error.studioCode, message, next: error.next ?? CODES[error.studioCode]?.next ?? CODES.E_INTERNAL.next }
  if (error?.code === 'ENOENT') {
    const path = error.path ?? target
    return { code: 'E_PROJECT_MISSING', message: `${path ?? 'a file or folder'} does not exist`, next: CODES.E_PROJECT_MISSING.next }
  }
  if (error?.syscall === 'listen' && (error.code === 'EPERM' || error.code === 'EACCES')) return { code: 'E_LISTEN_BLOCKED', message, next: CODES.E_LISTEN_BLOCKED.next }
  for (const [pattern, code] of THROWN) if (pattern.test(message)) return { code, message, next: CODES[code].next }
  return { code: 'E_INTERNAL', message, next: CODES.E_INTERNAL.next }
}

/** A finding for something thrown, for the reports that carry findings. */
export const findingFromError = (error, options) => {
  const { code, message, next } = explainError(error, options)
  return makeFinding(code, message, { next })
}

export const SCHEMA_VERSION = 1

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g
const LOOPBACK = /https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+/g
// Whatever home folder or private-network address a message happens to carry, known root or not.
const HOME_PATH = /(?:\/Users|\/home)\/[^/\s'"`]+|[A-Za-z]:\\Users\\[^\\\s'"`]+/g
const LAN_URL = /https?:\/\/(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?::\d+)?/g

/**
 * A string that came from the project or from a thrown error, made safe to print in a machine
 * result: control characters and newlines become spaces, and the project folder, the home folder,
 * the temporary folder and the local preview address are replaced by placeholders.
 */
export function sanitizeText(text, roots = []) {
  const project = roots.filter(r => typeof r === 'string' && r.length > 1)
  const others = [process.env.HOME, process.env.USERPROFILE, tmpdir(), realpathOrSelf(tmpdir())].filter(r => typeof r === 'string' && r.length > 1)
  const all = [...project.flatMap(r => [[r, '<project>'], [realpathOrSelf(r), '<project>']]), ...others.map(r => [r, '<folder>'])].sort((x, y) => y[0].length - x[0].length)
  let out = String(text)
  // A folder is masked where it is a whole path (it ends at a separator, a space or the end), not inside a longer name.
  const SEGMENT = '[A-Za-z0-9_.~-]'
  for (const [from, to] of all) {
    const bare = from.length > 1 ? from.replace(/[\\/]+$/, '') : from
    if (bare.length > 1) out = out.replace(new RegExp(`(?<!${SEGMENT})${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${SEGMENT})`, 'g'), to)
  }
  return out.replace(LOOPBACK, '<preview>').replace(HOME_PATH, '<home>').replace(LAN_URL, '<address>').replace(CONTROL, ' ').replace(/\s{2,}/g, ' ').trim()
}

function realpathOrSelf(p) {
  try { return realpathSync(p) } catch { return p }
}

/** A path inside the project as a project-relative one with forward slashes; anything else becomes null. */
export function relativeInProject(path, projectDir) {
  if (typeof path !== 'string' || !projectDir) return null
  const rel = relative(realpathOrSelf(projectDir), realpathOrSelf(path))
  return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? null : rel.split(sep).join('/')
}

const capped = (value, max, roots) => sanitizeText(value, roots).slice(0, max)
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : undefined)

/**
 * A finding made safe for a machine result: a copy that holds only the known keys, each of them
 * sanitised and capped. Whatever else a finding object carries (a project's own values, a stray
 * property) never reaches an agent through here.
 */
export function publicFinding(f, roots) {
  // The game's own probe values are its text, not the checker's: a finding never speaks them.
  const message = f.code === 'E_SHOTS_STEP' ? String(f.message).replace(/ \(last: .*\)$/s, '') : f.code === 'E_PROBE_THREW' ? 'window.__probe() threw' : String(f.message)
  const out = {
    code: capped(f.code, 64, roots),
    severity: f.severity === 'warning' ? 'warning' : 'error',
    category: typeof f.category === 'string' ? capped(f.category, 32, roots) : undefined,
    message: capped(message, 2000, roots),
    file: typeof f.file === 'string' ? capped(f.file, 300, roots) : undefined,
    line: count(f.line),
    layouts: Array.isArray(f.layouts) ? f.layouts.slice(0, 20).map(l => capped(l, 40, roots)) : undefined,
    folded: count(f.folded),
    next: typeof f.next === 'string' ? capped(f.next, 600, roots) : undefined,
    count: count(f.count),
    field: typeof f.field === 'string' ? capped(f.field, 24, roots) : undefined,
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined))
}

/** Plain data from a command, copied with every string sanitised and every size capped. */
function publicData(value, roots, depth = 0) {
  if (typeof value === 'string') return capped(value, 400, roots)
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean' || value === null) return value
  if (depth >= 5) return null
  if (Array.isArray(value)) return value.slice(0, 200).map(v => publicData(v, roots, depth + 1))
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 50).map(([k, v]) => [capped(k, 64, roots), publicData(v, roots, depth + 1)]))
  return null
}

// The data each command may add to its result; anything else a caller passes is dropped.
const EXTRA_KEYS = Object.freeze({
  build: ['built', 'files', 'fileCount'],
  playtest: ['steps', 'probe', 'shots', 'overview'],
  check: ['sizes', 'limits', 'sessionSound'],
  verify: ['package', 'reason'],
  review: ['review'],
  'perf-report': ['perf'],
  video: ['video', 'clips'],
})

/** The result a thrown error becomes in a machine result: one schema with the success results. */
export function errorResult(error, { command, roots = [], target } = {}) {
  const e = explainError(error, { target })
  return { schemaVersion: SCHEMA_VERSION, ok: false, command, error: { code: e.code, message: sanitizeText(e.message, roots), next: e.next } }
}

/**
 * The one result shape of `--json` and of the MCP tools, for success and for failure alike
 * (errorResult is the failure of a thrown error). Nothing in it is an absolute path: files are
 * project-relative and project text is sanitised. The game's own probe values are in no finding or
 * note; a playtest carries them as `steps` and `probe`, cut short (evidence.js).
 * `extra` adds plain data (counts, sizes) the command wants to carry.
 */
export function machineResult(command, { findings, checker, projectDir, outDir, notes = [], screenshot, reportFile, extra = {} }) {
  const roots = [projectDir, outDir].filter(Boolean)
  const safe = findings.map(f => publicFinding(f, roots))
  const rel = (p) => (p ? relativeInProject(p, projectDir) : null)
  return {
    schemaVersion: SCHEMA_VERSION,
    ok: !safe.some(f => f.severity === 'error'),
    command,
    checker,
    counts: { errors: safe.filter(f => f.severity === 'error').length, warnings: safe.filter(f => f.severity === 'warning').length },
    findings: safe,
    notes: notes.map(n => sanitizeText(n.replace(/(__probe\(\) never changed during the session): .*$/s, '$1'), roots)),
    screenshot: rel(screenshot),
    report: rel(reportFile),
    ...Object.fromEntries((EXTRA_KEYS[command] ?? []).filter(k => extra[k] !== undefined).map(k => [k, publicData(extra[k], roots)])),
  }
}
