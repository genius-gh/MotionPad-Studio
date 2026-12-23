---
name: export-game
description: How a finished game becomes a signed .mpsg package: what to prepare, how to run the export and the steps that need the person, what to tell them after. Load when the person asks to export, share, pair with a phone, or publish a game.
---

# Exporting a game

Where to go instead: `check` fails before the export: `mpstudio skill playtest-and-check`; a sound file is refused: `mpstudio skill game-audio`. Lost, the game not playable yet, or starting one: `mpstudio skill motionpad-game`.

You can take a game all the way to a signed `.mpsg` file. A person is needed for the steps only a person can do: scanning a code with a phone, typing a key passphrase, backing up the key, publishing. Studio opens a page in their browser for the first three (and for the key steps, such as adding a passphrase) and waits; you relay what it says. When the `CI` environment variable is set, no page opens: a step that needs one is refused at once with `E_NEEDS_TERMINAL`. Report that and do not try to get around it; only an export with a key that has no passphrase, replacing no file, works there.

## The protocol

1. Run `export` (CLI: `mpstudio export <dir>`; MCP: the `export` tool). It builds and checks first, then signs and writes `<id>.mpsg` next to the project. An existing file is never replaced: the new one is `<id>-2.mpsg`, `-3`, and so on (only `--overwrite` replaces, only when the person asked for it; without a terminal only a `.mpsg` file inside the project, and the person confirms it on a page).
2. If the output starts with `waiting-for-person: ...` (MCP: `state: "waiting-for-person"` with `tellThePerson`), a person is needed: a page is open in their browser and you are given no address (it is given only when no browser could be started: then show it only to the person, because it holds a private code, and know that this is the weaker mode in which the passphrase alone protects the key). Tell them in your own words what the page asks (type the key passphrase; scan the code) and wait until they say they are done. Do not poll in a loop and do not ask for the passphrase. On the CLI the command itself waits (`--wait <seconds>`, default 600; `--no-open` starts no browser); over MCP, when the person says they are done, call `handoff_status` with the handoff id. The page lives only while the command (CLI) or the session's Studio server (MCP) runs, and closes after the wait without an answer (`tellThePerson` gives the time): never tell the person to come back to the address later; if the run ended, start the step again. **The person sees an empty page?** The page's own text says what to do, and so does the line `page: a browser fetched the page, but ...` (MCP: `handoff_status` with `pageState: "no-script"`): they copy the whole address from that window's address bar into a private window or another browser. They do not send it to you. Do not name a cause nobody checked.
3. The waiting command ends with exit code 0 (done), 1 (stopped or failed), 2 (wrong usage), 3 (the person cancelled) or 4 (nobody answered in time). On 3 or 4, ask the person whether to try again.
4. First key: when no author key exists the first `export` creates one, without a passphrase, and prints a notice with its fingerprint. Tell the person plainly: this key is the author of every game they sign; they must back it up now (start `key backup`, MCP `key_backup`: a page opens where they type a backup passphrase and their browser downloads the file, so the passphrase and the file never reach you; the done page of that export also has a "back up the key" button); if it is lost, games already shared cannot be updated as the same author, and a compatible app treats a version signed with another key as a separate game. Mention they can add a passphrase (`key protect` / `key_protect`, or the "set a passphrase" button on the done page): without one, anything that runs as them, an agent included, can sign. What the person does on the done page is not reported to you; `key show` / `key_show` says whether a backup was recorded.
4a. Several games, one passphrase (the official set of games, for example): `mpstudio export <dir> <dir>... [--out-dir <dir>]` or the MCP tool `export_many` with `projectDirs`. At most 50 games at a time. Every game is checked first and nothing is signed if one fails its check or a package file already exists (it never replaces one, and `-o` and `--overwrite` do not apply); a write that fails after the person confirmed leaves the other games written, and the result names the one that failed. The key must already exist. A key with a passphrase opens one page that lists every game and asks once; tell the person what it asks, as in step 2. MCP writes each package into its own project folder; the command line can send them all to `--out-dir`. Do not loop `export` over the games when the key has a passphrase: that asks for it once per game.
4b. Before the person uploads it to MotionPad Plaza, check it against the limits of their level there. A new creator's package may be at most 32 MB (of 1,000,000 bytes) and 500 files, `manifest.json` and `manifest.sig` included: `mpstudio verify <id>.mpsg --limit packageBytes=32000000 --limit entries=500`. It reads the file, needs no browser, and names the limit a package is over. Higher levels allow more and the numbers change: https://motionpad-plaza.genius-gh.com/en/make/limits is the authority, not this page. Over the limit is not a fault of the game elsewhere; `check` prints the size table to see what is large.
5. After export, tell the person where the file is and what is left, then stop. The export says it (`next:` lines, `next` in `--json` and MCP): (a) back up the author key, as long as no backup is recorded: offer to start `mpstudio key backup` (MCP `key_backup`) now; when the key is not in the default folder the command needs the same `--key-dir`; (b) try it on a phone with a compatible app: `mpstudio pair <file>` (MCP `pair`) opens a scan page; they scan it, the phone downloads the package once; (c) publish it: they sign in at a compatible publishing service, such as MotionPad Plaza (https://motionpad-plaza.genius-gh.com/), and upload the file themselves. Studio never uploads and contacts no service.

## What stays with the person

- Adding or removing the key's passphrase, backing the key up, restoring it and replacing it are finished by the person: you may start them (`mpstudio key protect`, `key unprotect`, `key backup`, `key import`, `keygen --force`, or the MCP tools `key_protect`, `key_unprotect`, `key_backup`, `key_restore`, `key_replace`), and Studio opens a page where the person types the passphrases, chooses the file or confirms. A passphrase, the key and the backup never pass through you; you get only the result. Start a replace or a restore only when the person asked for it.
- Never read, print, copy or paste a key file, a backup or a passphrase. Never put a key in the project, a prompt, a commit or a log.
- Never publish or upload. Do not promise a place or a date.
- Do not look for a way around a refusal: no editing the plugin or the server, no environment variables to bypass a check, no calling internals directly. Report it and say what the person can do.
- `docs/security.md` says what Studio does and does not protect; point the person to it when they ask.

You may run `verify` (reads a package, changes nothing).

## Before the person exports

Run through this list and report each line as done or not:

1. `check` says PASS (and `check --session-audio` for games with sound).
2. The design note is current: `DESIGN-CHOICES.md`, and `CONCEPT.md` when the game has one.
3. `game.json` has the right `id`, `title`, `version` (bumped if this updates an earlier export), `players`, `orientation`, `logicalSize`, `pad`, `cover`, and `languages` for the languages its text is in.
4. The cover is a 16:9 image (1920×1080 WebP suggested) showing only what is in the game, under 300 KB; if the person asks you to make it, offer 2 or 3 directions (suggestions in `references/cover.md`). `check` and `export` say when there is none (`W_NO_COVER`), when it is not 16:9 (`W_COVER_RATIO`) or when it is large (`W_COVER_LARGE`), and never stop on it.
4a. Tags: `mpstudio tags` lists the fixed tag list, version 3, group by group (`--group <id>` shows one). Up to 8 ids, at most 3 from Mechanics and 2 from each other group. Choose them in this order: first the Genre (`kind`, at least one: the kind of game a store would file it under), then the Play mode (`mode`: co-op, versus, turns and so on), then Mechanics (`mechanic`), Theme & look (`theme`) and Occasion & mood (`mood`); add a Movement tag (`move`) when what the feet do is part of the appeal. Suggest them from what the design note says the game is (`mpstudio skill mat-game-design genres.md`) and set them by editing `tags` in `game.json`. `check` and `export` refuse a game without a Genre tag. They also refuse an id from tag list version 2 (`E_TAG_RETIRED`): run `mpstudio upgrade .` to see the plan and `mpstudio upgrade --apply .` to rewrite them, read what it replaced and dropped, and ask the person for a Genre tag if none is left.
4b. Listing texts: run `mpstudio listing` in the project folder to make `listing.json` once from `game.json` (never overwritten); the MCP tool `listing` only reports and never creates the file. The draft has a place for the four languages the catalogue shows (`zh-Hant`, `zh-Hans`, `en`, `ja`), whatever languages the game itself is in. With the person, write a `title`, a one-sentence `summary` and a `description` in as many of them as you can write well, always `zh-Hant` (a publishing service may require its title) and English; `updateNotes` for an update; and the `rating` (`all`, `7+` or `12+`) only as the person chooses it. Title 40 and summary 80 columns (Chinese, Japanese and Korean characters count 2), description 2000 and update notes 500 characters.
   - Write each language for the people who read it. **Simplified Chinese is not a copy of Traditional Chinese**, nor the same text with the characters converted: the words differ too (程式 is 程序, 螢幕 is 屏幕, 品質 is 质量), and a reader sees at once that the page was not written for them.
   - A language nobody can write stays empty: it is left out of the package, and `W_LISTING_NOT_WRITTEN` says so. Never fill a place by copying another language into it.
   - Run `mpstudio listing` again until it reports no error. `export` packs the written texts into the game, signed, so a publishing service can fill in its form from them; you never upload anything. No tags, languages or rights declaration go in it (docs/tags-and-listing.md).
4c. A custom layout: its `pad-setup.json` (named in `game.json` with `"padSetup": "pad-setup.json"`) teaches players how to lay the mats out, and `check` passes it (`mpstudio skill mat-game-design layouts.md`). Tell the person that a game with the file needs MotionPad Play 1.1.0 or newer (`W_MIN_PLAY`): Play 1.0.0 does not open it. Without the file the game plays on every version and the app lays the mats out on its own (`W_PAD_SETUP_MISSING`).
5. Third-party notices are in `licenses/third_party.txt` (fonts, music, engine, libraries).
6. No debug overlay, event recorder, or test hook is on in the build.
7. `playtest` screenshots were looked at: title, play, result.
8. You have said what is not verified: no real mat, no phone.

## What export does

In order: build; the full check, including a second run that measures all sound the game plays; manifest and zip; sign; read the result back with the same rules the player app uses; write `<id>.mpsg` next to the project (or at `-o`). The key is not loaded until the check has passed. The first time a key signs the project it records that key's fingerprint (a public value, never the key) in `game.json` as `lastSignedBy`; it is how a later export notices a different key. This is the one change export makes to the project's own files (the file is replaced atomically, so its formatting may change): commit it with the rest. It prints the path, size, sha256 and fingerprint. Nothing is written unless every step passed. Export does not process sound: it measures every sound file and the whole played session, and refuses to write the package when one fails the rule. It never resamples, filters, normalises, converts or encodes. Preparing sound that passes is the author's job, before export (`game-audio`).

## Trying it on a phone

`mpstudio pair <file>.mpsg` offers the package once over the local network (plain HTTP: tell the person to use a network they trust). A scan page opens for the person; when the computer has several network addresses the page asks them to pick one. The code expires after a few minutes and after one download. The person scans it with a phone that has a compatible app. `mpstudio preview <dir> --sensor` does the reverse: the phone is the mat and drives the preview.

## What the package can do

- It plays in a compatible app. Studio itself only previews it with the keyboard or a phone used as a sensor.
- Studio has no accounts, and the tool itself collects nothing and sends nothing anywhere. Publishing is the author's own upload to wherever they choose; the compatible publishing service they upload on receives the package and their account. Do not promise a place or a date.
- A signed package that differs in a single byte fails verification; do not edit files inside it. Change the project and export again.

## When the work is finished

`mpstudio clean <project>` (command line only) removes what builds and checks leave behind: the output folder (for a project with a build step), `.mpstudio/` and the Godot import cache. It keeps the sources and every `.mpsg`. `build` and `clean` empty the output folder only if it is absent, empty or marked `.mpstudio-build` by an earlier build; otherwise they refuse and name the folder: pick another `dist` or empty it yourself, never point `dist` at a folder with your own files. Run it before committing or sharing the project folder, and again after export if the folder will be scanned (a content check reads whatever is in the tree).

## After a change

`mpstudio status` and `mpstudio history` show the last export recorded on this computer (kept outside the project) and whether the content changed since; export warns when the content changed but `version` did not. Write what changed into `updateNotes` of every language in `listing.json`. Bump `version`, run `check`, run `export` again (same protocol). Packages signed with the same key are updates of the same game; a different key is a different game.

## Not in this skill

- fixing what `check` reports: `mpstudio skill playtest-and-check`
- sound that is refused: `mpstudio skill game-audio`
- changing the game itself: `mpstudio skill motionpad-game`
