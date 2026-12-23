# Tags, the listing texts and the export history

## Tags (proposed manifest field)

`game.json` may carry `"tags"`: a list of at most 8 distinct ids from a fixed, versioned list (list version 3: 86 ids in 6 groups; `mpstudio tags` prints it, `mpstudio tags --group <id>` one group). Each group has its own limit and answers one question about the game:

| Group | id | Limit | What it says |
|---|---|---|---|
| Genre | `kind` | at least 1, at most 2 | the kind of game a store files it under: arcade, puzzle, racing |
| Play mode | `mode` | at most 2 | how people play together: co-op, versus, take turns |
| Movement | `move` | at most 2 | what the feet do on the mat |
| Mechanics | `mechanic` | at most 3 | what players do in the game: reaction, memory, collecting |
| Theme & look | `theme` | at most 2 | what it is about and how it looks: space, animals, pixel art |
| Occasion & mood | `mood` | at most 2 | when it fits and how it feels: family, party, cozy |

Every game needs at least one Genre tag. Pick the Genre and the Play mode first, then Mechanics, Theme & look and Occasion & mood; Movement when what the feet do is part of the game's appeal. The ids are not free text; an id keeps its meaning, and an id a list version retires is never used again with another meaning.

The list, its English names, the mapping from list version 2 and a set of test cases are one file, `src/core/tags-v3/vectors.json`, a pinned copy of the file the player app uses too. `src/core/tags-v3/UPSTREAM.json` records where it comes from and its sha256, and `test/tags-v3.test.mjs` checks the hash and runs every case. Do not edit the copy here.

**From list version 2.** Version 3 keeps 27 version 2 ids with the same meaning (`coop`, `puzzle`, `step`, `family` and others, some now in another group) and retires 10: `vehicle`, `complement`, `tethered`, `sandbox`, `stations`, `codrive`, `asymmetric`, `spatial`, `assembly` and `momentum`. The groups of version 2 (`play`, `action`, `scene`, `genre`) are gone. A list is turned into version 3 by one rule, the same in Studio, the player app and the publishing service: a version 3 id stays, with priority 1; a retired id is replaced by what the table gives it, with the table's priority (`stations` and `asymmetric` have no successor and are dropped); any other string is dropped; an id reached twice keeps the smaller priority; the ids are then placed in order of priority and list order, and one is dropped when the total of 8 or its group is full; the result is in list order. `vectors.json` states the rule (`rule`, `order`), the table (`fromV2`) and the expected result of 169 inputs (`cases`: `tags`, `dropped`, `replaced`, `noSuccessor`, `unknown` and `codes`).

`mpstudio upgrade <dir>` applies the rule to a `game.json` that has a retired id and prints what it replaces, what it drops and the result; `--apply` writes it (with the kit files, or alone for a project with no kit) and reminds you to choose a Genre tag when none is left. Nothing else in `game.json` changes. Check that the result still describes the game.

`tags` is a proposed field of the package manifest. It is not in the contract copy under `contracts/` and the package reader does not look at it: a package without `tags` is still read. Studio copies `tags` from `game.json` into the manifest.

`check` reports, as errors: a field that is not a list (`E_TAGS_FORMAT`), an id in neither list (`E_TAG_UNKNOWN`), a retired version 2 id (`E_TAG_RETIRED`, with what it becomes and the `mpstudio upgrade --apply` line), more than 8 (`E_TAG_COUNT`), more than a group allows (`E_TAG_GROUP_COUNT`), a repeat (`E_TAG_DUPLICATE`), and no Genre tag or no `tags` at all (`E_TAG_NO_KIND`, left out while there is another tag error). `export` runs the same check and stops on them. To set tags, edit `game.json`.

## listing.json (the listing texts)

`listing.json` in the project folder, next to `game.json`, holds the texts a game is listed with, per language, and its age rating. `export` packs it into the game: it goes to the top of the package, is listed in the manifest's `files` (so it is signed with the game) and the manifest says `"listing": "listing.json"`. Its only use is to let a publishing service fill in its upload form from the package; the person still reviews the form there, and the service checks the texts again. Studio uploads nothing. The file is optional: without it, nothing else changes.

```json
{
  "format": "motionpad-listing",
  "formatVersion": 1,
  "texts": {
    "zh-Hant": { "title": "燈火小徑", "summary": "...", "description": "...", "updateNotes": "..." },
    "en": { "title": "Lantern Trail", "summary": "...", "description": "...", "updateNotes": "..." }
  },
  "rating": "all"
}
```

- `format` and `formatVersion` are required; this Studio reads version 1. No other top-level field is allowed: tags, languages and players stay in `game.json` and the manifest, and a rights declaration is never in the package (the person makes it on the publishing service).
- `texts`: 1 to 32 languages. Each key follows the same rule as `languages` in `game.json` (a BCP 47 tag such as `zh-Hant`, `en` or `pt-BR`, none twice, case ignored when comparing). Each language has `title`, and may have `summary` (one sentence), `description` and `updateNotes` (what changed in this version); no other field. In a package a field that is there must be text that is not empty. Text is well-formed Unicode: half a character (an unpaired surrogate, which only a `\u` escape can write) is refused, as in the title of `game.json` (`E_TITLE_TEXT`).
- **Empty places, in the project's file only.** `""` (or white space) marks a text still to be written, and a top-level `note` holds a reminder for whoever writes it. `export` leaves out the note, every empty field and every language with no text, so an empty text is never published; a language with a `summary` or `description` and no `title` is an error that names it, and so is a file in which no language has a title. A file with no note and no empty place is packed byte for byte as it is.
- Limits, measured after Unicode NFC normalisation and trimming the white space at both ends: `title` at most 40 columns and `summary` at most 80 columns, where East Asian wide and fullwidth characters (Chinese, Japanese, Korean, fullwidth forms and the emoji blocks U+1F300 to U+1F64F, U+1F680 to U+1F6FF and U+1F900 to U+1F9FF) count 2, combining marks 0 and every other code point 1; `description` at most 2000 and `updateNotes` at most 500 characters, counted as grapheme clusters. These are the limits a publishing service applies to the same fields, with the same way of counting (`src/core/listing-rules.js`).
- `rating` is optional: `"all"`, `"7+"` or `"12+"`, the youngest age the game suits. The tool does not decide it; the person chooses it.
- The file is strict JSON in UTF-8 (no byte order mark, no repeated key) of at most 64 KiB.

`check` and `export` check the content: a file that is not strict JSON (`E_LISTING_JSON`), over 64 KiB or not a plain file (`E_LISTING_FILE`), the wrong `format` or shape (`E_LISTING_FORMAT`), another `formatVersion` (`E_LISTING_VERSION`), a field it does not have (`E_LISTING_UNKNOWN_KEY`), a key that is not a language tag or a language twice (`E_LISTING_LANGUAGE`), a missing title, a text that is not text, or in a package an empty one (`E_LISTING_TEXT`), a text over its limit (`E_LISTING_TEXT_LENGTH`) and another rating (`E_LISTING_RATING`) are errors, and `export` stops on them. When there is no error it warns, without stopping: no `listing.json` at all (`W_LISTING_MISSING`), no `zh-Hant` texts (`W_LISTING_NO_ZH_HANT`; a publishing service may require a Traditional Chinese title, and the key must be written `zh-Hant`), no English texts (`W_LISTING_NO_EN`, the same recommendation as for `languages`), any other language with a place and no text yet (`W_LISTING_NOT_WRITTEN`, one line for all of them), and texts in a language that `game.json`'s `languages` does not list (`W_LISTING_LANG_NOT_DECLARED`). The listing's languages are the store page's, not the game's: texts in the four languages of the catalogue (`zh-Hant`, `zh-Hans`, English and `ja`) never give `W_LISTING_LANG_NOT_DECLARED` and never change `languages`, so a game in English only reaches no warning with all four written; texts in another undeclared language still do. On a package, `check` reads the packed `listing.json` the manifest points at. The package reader itself checks only the pointer: `listing` must be `"listing.json"` and that file must be in `files`, or the package is refused with `manifest_field`; it does not read the texts.

The package's `listing.json` always comes from the project folder's. A `listing.json` at the top of the output folder is never packed from there: when the output folder is the project folder (`"dist": "."`) it is the same file, and otherwise `check` and `export` report it as `E_LISTING_IN_OUTPUT` (move it next to `game.json`, out of the static folder). A file of that name in a subfolder of the output is an ordinary file.

`mpstudio listing` writes `listing.json` when the project has none: a place (`title`, `summary` and `description`) for each of the four languages the player app and MotionPad Plaza show a game's page in, `zh-Hant`, `zh-Hans`, `en` and `ja`, and for any other language `game.json` declares. The title in `game.json` is in one language, so it is written once, in the first language `game.json` declares (English when it declares none); every other place starts empty. The new file has no error and can be exported at once. It never overwrites an existing file. Each run reports each language's texts against their limits, the rating and the findings above, and exits with 1 when there is an error.

Write each language for the people who read it, and leave a place empty rather than copy another language into it. Simplified Chinese (`zh-Hans`) is not a copy of Traditional Chinese (`zh-Hant`), nor the same text with the characters converted: many of the words are different too (程式 and 程序, 螢幕 and 屏幕, 品質 and 质量). Plaza reads the texts of a package under exactly those four keys, spelled that way, and skips any other language. The MCP tool `listing` reports the same and never creates the file. `test/vectors/listing-v1.json` holds the cases another implementation of these rules can run (a case has `listing`, the file as JSON, or `text`, the exact file text, or `absent`; optionally `languages`; `ok`; and `code`, the only finding expected, or no `code` for no finding); `test/listing.test.mjs` runs every case.

`LISTING.md`, the older plain-text draft that earlier versions of `mpstudio listing` made, is no longer made. A project that has one keeps it: it is never packed (a `LISTING.md` at the top of the output folder is skipped, whatever the output folder is) and `mpstudio listing` mentions it. Copy its texts into `listing.json`.

## Export history

After the package is written Studio tries to record `{ version, sha256, contentDigest, date, fingerprint }` (the package hash, the digest shown in the export summary, the day in UTC, the public key fingerprint). The file is `<game id>.history.json` in `MPSTUDIO_STATE_DIR`, or in a `state` folder inside the key folder; the last 50 per game are kept. A record that fails is reported separately and does not undo the package. Studio creates the folder (mode 0700) and the file (0600) for you only on systems with POSIX permissions; it is written to a new file and renamed over the old one under a lock, so two exports at once keep both records as long as the lock is not older than its time limit when it is taken over. An existing state folder must be owned by you and closed to other accounts (checked on POSIX systems), and may not be inside a game project; otherwise the history is neither read nor written, and the export reports that it could not record. By default it is not in the project. `mpstudio history` shows it; `mpstudio status` shows the last export, whether the content changed since (`yes`, `no`, or `unknown` when nothing was exported or the output is not built) and whether `version` changed. The digest covers the manifest, which names the Studio version, so a newer Studio can report a change with no edit of the game. Export warns, and does not stop, when the version equals the last exported version and the content differs.
