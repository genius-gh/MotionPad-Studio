# Tags, the listing texts and the export history

## Tags (proposed manifest field)

`game.json` may carry `"tags"`: a list of at most 6 distinct ids from a fixed, versioned list (list version 2: 37 ids in 5 groups; `mpstudio tags` prints it). Each group has its own limit: Genre (`genre`) at most 1, Mechanic (`mechanic`) at most 3, Play style (`play`), Movement (`action`) and Occasion (`scene`) at most 2 each. The Genre and Mechanic groups match the five genres and the mechanics of the `mat-game-design` skill; its balance and moving-in-sync mechanics are the Movement tags `balance` and `sync`. The ids are not free text and are never renamed or reused. The list lives in `src/core/tags.js`.

`test/vectors/tags-v2.json` is a list of cases another implementation of the same rules can run: each case has `tags`, `ok` (no error finding) and, when there is a finding, `code` (the only finding expected). A case without `code` expects no finding at all. `test/tags-listing-history.test.mjs` runs every case through `tagFindings`, so the file stays true.

`tags` is a proposed field of the package manifest. It is not in the contract copy under `contracts/` and nothing in the package reader requires it: a package without `tags` is valid, and Studio writes it into the manifest when `game.json` has it. How another version of the reader treats a manifest field it does not know has not been tested here. Studio copies `tags` from `game.json` into the manifest when it is there.

`check` reports: an unknown id, more than 6, more than a group allows (`E_TAG_GROUP_COUNT`), a repeat or a field that is not a list as errors; no tag from the "Play style" group, or no `tags` at all, as warnings (the "Play style" warning is left out when there is another tag error). `export` runs the same check and prints the errors; it stops on them. To set tags, edit `game.json`.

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
- `texts`: 1 to 32 languages. Each key follows the same rule as `languages` in `game.json` (a BCP 47 tag such as `zh-Hant`, `en` or `pt-BR`, none twice, case ignored when comparing). Each language has `title`, and may have `summary` (one sentence), `description` and `updateNotes` (what changed in this version); no other field. A field that is there must be text that is not empty; leave a field out rather than writing `""` or `null`.
- Limits, measured after Unicode NFC normalisation and trimming the white space at both ends: `title` at most 40 columns and `summary` at most 80 columns, where East Asian wide and fullwidth characters (Chinese, Japanese, Korean, fullwidth forms and the emoji blocks U+1F300 to U+1F64F, U+1F680 to U+1F6FF and U+1F900 to U+1F9FF) count 2, combining marks 0 and every other code point 1; `description` at most 2000 and `updateNotes` at most 500 characters, counted as grapheme clusters. These are the limits a publishing service applies to the same fields, with the same way of counting (`src/core/listing-rules.js`).
- `rating` is optional: `"all"`, `"7+"` or `"12+"`, the youngest age the game suits. The tool does not decide it; the person chooses it.
- The file is strict JSON in UTF-8 (no byte order mark, no repeated key) of at most 64 KiB.

`check` and `export` check the content: a file that is not strict JSON (`E_LISTING_JSON`), over 64 KiB or not a plain file (`E_LISTING_FILE`), the wrong `format` or shape (`E_LISTING_FORMAT`), another `formatVersion` (`E_LISTING_VERSION`), a field it does not have (`E_LISTING_UNKNOWN_KEY`), a key that is not a language tag or a language twice (`E_LISTING_LANGUAGE`), a missing title or an empty text (`E_LISTING_TEXT`), a text over its limit (`E_LISTING_TEXT_LENGTH`) and another rating (`E_LISTING_RATING`) are errors, and `export` stops on them. When there is no error it warns, without stopping: no `listing.json` at all (`W_LISTING_MISSING`), no `zh-Hant` texts (`W_LISTING_NO_ZH_HANT`; a publishing service may require a Traditional Chinese title, and the key must be written `zh-Hant`), no English texts (`W_LISTING_NO_EN`, the same recommendation as for `languages`), and texts in a language that `game.json`'s `languages` does not list (`W_LISTING_LANG_NOT_DECLARED`). The listing's languages are the store page's, not the game's: `zh-Hant` and English texts never give `W_LISTING_LANG_NOT_DECLARED`, so a game in English only reaches no warning with `zh-Hant` and `en` texts; texts in another undeclared language still do. On a package, `check` reads the packed `listing.json` the manifest points at. The package reader itself checks only the pointer: `listing` must be `"listing.json"` and that file must be in `files`, or the package is refused with `manifest_field`; it does not read the texts.

The package's `listing.json` is always the project folder's. A `listing.json` at the top of the output folder is never packed from there: when the output folder is the project folder (`"dist": "."`) it is the same file, and otherwise `check` and `export` report it as `E_LISTING_IN_OUTPUT` (move it next to `game.json`, out of the static folder). A file of that name in a subfolder of the output is an ordinary file.

`mpstudio listing` writes `listing.json` when the project has none: the title from `game.json` in each language `game.json` declares (English when it declares none), nothing else, so the file is valid from the start. It never overwrites an existing file. Each run reports each language's texts against their limits, the rating and the findings above, and exits with 1 when there is an error. Translate the title, and write the summary and description in every language the game declares. The MCP tool `listing` reports the same and never creates the file. `test/vectors/listing-v1.json` holds the cases another implementation of these rules can run (a case has `listing`, the file as JSON, or `text`, the exact file text, or `absent`; optionally `languages`; `ok`; and `code`, the only finding expected, or no `code` for no finding); `test/listing.test.mjs` runs every case.

`LISTING.md`, the older plain-text draft that earlier versions of `mpstudio listing` made, is no longer made. A project that has one keeps it: it is never packed (a `LISTING.md` at the top of the output folder is skipped, whatever the output folder is) and `mpstudio listing` mentions it. Copy its texts into `listing.json`.

## Export history

After the package is written Studio tries to record `{ version, sha256, contentDigest, date, fingerprint }` (the package hash, the digest shown in the export summary, the day in UTC, the public key fingerprint). The file is `<game id>.history.json` in `MPSTUDIO_STATE_DIR`, or in a `state` folder inside the key folder; the last 50 per game are kept. A record that fails is reported separately and does not undo the package. Studio creates the folder (mode 0700) and the file (0600) for you only on systems with POSIX permissions; it is written to a new file and renamed over the old one under a lock, so two exports at once keep both records as long as the lock is not older than its time limit when it is taken over. An existing state folder must be owned by you and closed to other accounts (checked on POSIX systems), and may not be inside a game project; otherwise the history is neither read nor written, and the export reports that it could not record. By default it is not in the project. `mpstudio history` shows it; `mpstudio status` shows the last export, whether the content changed since (`yes`, `no`, or `unknown` when nothing was exported or the output is not built) and whether `version` changed. The digest covers the manifest, which names the Studio version, so a newer Studio can report a change with no edit of the game. Export warns, and does not stop, when the version equals the last exported version and the content differs.
