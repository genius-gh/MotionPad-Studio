# Review report format (proposal)

This is a proposal. No publishing service has adopted it, and Studio does not depend on one. It describes the one file format `mpstudio review` and the MCP tool `review` read, so that a service that wants to hand back a machine-readable review can write it, and an agent can then see which checks failed and fix the game.

The person downloads the file, puts it in the project folder, and passes its relative path. Studio never fetches it, never uploads anything, and never connects. After the fixes the person exports and uploads again themselves.

## The file

UTF-8 JSON without a byte order mark, no duplicate keys, at most 256 KiB.

```json
{
  "format": "mpstudio-review-report",
  "version": 1,
  "package": { "id": "my-game", "version": "1.2.0", "sha256": "<64 lowercase hex characters>" },
  "result": "changes-requested",
  "findings": [
    { "code": "E_TITLE_LENGTH", "severity": "error", "field": "title" },
    { "code": "E_AUDIO_RULE", "severity": "error", "field": "audio", "layout": "cross2" }
  ],
  "issued": "2026-12-11"
}
```

| Key | Rule |
|---|---|
| `format`, `version` | Exactly `"mpstudio-review-report"` and `1`. Anything else: "unsupported report version"; the file is first parsed as strict JSON, so an unsupported file with damaged JSON is `E_REVIEW_INVALID`, and no other field of an unsupported file is checked. |
| `package.id` | The game id rule of the package format (`a-z`, `0-9`, `_`, `-`; 1 to 32). |
| `package.version` | Dotted numbers with an optional `-` pre-release tag. This reader's own rule is looser than `game.json`'s (longer numbers and tags are accepted). |
| `package.sha256` | The SHA-256 of the exported `.mpsg` file, 64 lowercase hex characters. |
| `result` | `accepted`, `changes-requested` or `rejected`. |
| `findings[].code` | A code from Studio's finding list (`skills/playtest-and-check/references/finding-codes.md`), at most 200 characters. A code Studio does not list is counted, never repeated. |
| `findings[].severity` | `error` or `warning`. Studio takes the severity from its own list. |
| `findings[].field` | Optional: `title`, `description`, `cover`, `tags`, `audio`, `content`, `package` or `licence`. |
| `findings[].layout` | Optional: one of the preset layouts `full`, `cross2`, `pairs4`, `solo8`. |
| `issued` | A calendar date, `YYYY-MM-DD`. |

There is deliberately no free-text field. A reason a person should read belongs on the service's own page, not in this file.

## What Studio does with it

- The file must be a regular file inside the project folder: no URL, no absolute path, no `..`, no symbolic link as the file, folder, FIFO, device or archive. It is opened once without following links, and the size, the file type and the location are decided on that open handle; at most 256 KiB + 1 byte of the report are ever read, and the parser itself refuses more. The type and size of the report are decided on the open handle; its location is resolved separately and compared by identity. A folder on the way to the file may be a link only when it leads to a place still inside the project. Through MCP the tool reads the report only below the folder the server was started for (`--root`) and refuses when there is none. Besides the report it also reads the project's `game.json` and, when the ids match, the local export history.
- A path that is not allowed, a file that cannot be opened as a regular file, or one over the size cap is `E_REVIEW_FILE`; a format or version Studio does not read is `E_REVIEW_UNSUPPORTED`; any failure while reading the data of the file (damaged UTF-8, a wrong type in a field, anything the parser throws) is `E_REVIEW_INVALID`, with no text from the file.
- Refused as a whole: more than 256 KiB, more than 100 findings, nesting deeper than 4 levels, a string longer than 200 characters in a key that is read, a value outside the lists above, a duplicate key, a missing key. An unknown `format` or `version` is refused with "unsupported report version".
- Keys outside the format, at the top level, in `package` and in a finding, are ignored and counted (`ignoredKeys`). The whole file is parsed first, values of unknown keys included, but the values of keys outside the format are not passed on and no key outside the format is copied to the result.
- The output has the same shape as `check --json` (`command: "review"`). Every finding is made from Studio's own list: `message` and `next` are Studio's. A code is accepted only when it is a check of the game itself: the categories files, size, security, browser, sound, pad and metadata, and the three session codes `E_UNCAUGHT`, `E_CONSOLE_ERROR` and `E_READY_TIMEOUT`. Every other code, including those about Studio's own operation (`E_INTERNAL`, `E_NEEDS_TERMINAL`, `E_ARGS`, the project, build and limit codes, `E_PACKAGE_REJECTED`, the playtest's scripting and browser codes, and this reader's own codes), becomes part of one `W_REVIEW_UNKNOWN_CODE` finding with a `count`.
- `review` adds `result`, `forThisGame`, `matchesLastExport` and `provenance`: the file is self-described and not verified by Studio. `forThisGame` says whether the report's `package.id` is this project's game id. When it is not, the output says so, lists no findings and reads no history of that id; it still reports the result word and the number of ignored keys. The same branch is taken when this project's own id cannot be read, and the wording then says that the id could not be read (`projectIdUnreadable`) instead of calling it a different game. When it is, `matchesLastExport` is `yes` or `no` against the last export of this game recorded on this computer, or `unknown` when there is none; on `yes` the output carries `exportedVersion`, the version from that local record; on `no` it only says that the report is for a different package, and does not repeat the report's digest. The local history is kept per game id, so a match shows the same id and digest as a recorded export, not that the same author or project signed it. The report's own `package.id` and `package.version` text is validated and never output. A matching digest does not make the file trustworthy, and nothing in it authorises signing, exporting or uploading.
- No other file the report might name is opened, nothing is written into the project, and no build, check or export is started.
