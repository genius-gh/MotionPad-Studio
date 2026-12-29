# Contributing

Creators who only make games never run this repository's tests: they run `mpstudio doctor` and `mpstudio check`. This page is for people who change Studio itself. Thank you for helping; by taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md), and a security problem goes through [SECURITY.md](SECURITY.md), not an issue.

## Where things are

`src/core/` library, `src/cli/` command line, `src/mcp/` MCP server, `src/handoff/` the local page for steps that need a person, `src/dashboard/` the read-only dashboard, `kits/` game starters, `skills/` methods for the agent (`plugin/skills/` is a generated copy: run `node plugin/sync-skills.mjs` after editing), `examples/` finished games, `docs/` the long documentation, `contracts/` a pinned copy of the interface (do not edit it here; open an issue), `tools/` repository checks.

## Setup

Node 24, Chrome (or `MPSTUDIO_BROWSER` pointing at a Chrome or Chromium executable), Python 3.9 or newer for `tools/check-public.py`. Then `npm ci`. Use temporary folders for `MPSTUDIO_KEY_DIR` and `MPSTUDIO_STATE_DIR` and set `MPSTUDIO_NO_OPEN=1` when you try `export`, `keygen` or `pair` by hand, so your own key and browser stay out of it.

## Two test tiers

| Command | Tier | Needs |
|---|---|---|
| `npm run test:fast` | fast | Node 24 and Chrome. No Godot, no npm registry. Aim: a few minutes. |
| `npm test` | full | The fast tier plus the files below. Godot 4.7.x with its web export templates, and the npm registry for the kit and example installs. Takes tens of minutes. |

Run the fast tier while you work and the full tier before you hand a change over. The full tier is the whole `test/*.test.mjs` glob; the fast tier is the explicit list in `test/tiers.mjs`.

Every file in `test/` that ends in `.test.mjs` must be named in exactly one of the two lists in `test/tiers.mjs` (`FAST` or `FULL_ONLY`). `test/tiers.test.mjs` fails when one is in neither, in both, or no longer exists, so a new test file forces a decision.

## Full-only files

- `cover-export.test.mjs`: checks and exports a game with a square, heavy cover and one with no cover, signed, through the headless browser checks (about a minute).
- `first-check.test.mjs`: follows the next steps `create` prints, for every kit, to the end of the first check; needs the npm registry and Godot (a few minutes).
- `examples.test.mjs`: builds the example games, runs their own rule tests and, when Godot is installed, exports lava-hop (pedal-pals gets only its sound-script test); needs the npm registry and Godot.
- `kits.test.mjs`: creates, builds and checks every kit, including the Godot export; needs the npm registry and Godot (about six minutes).
- `project.test.mjs`: whole-session browser runs of generated projects (several minutes).
- `session-gaps.test.mjs`: tones played in short sound sessions, one for each way sound can go unmeasured, and whole checks of games that are heard or not (about four minutes).
- `session-sound.test.mjs`: short sound sessions of small games, one for each way sound reaches a speaker or could slip past the recording, and a sample-by-sample comparison (about two minutes).
- `export-hardening.test.mjs`: signed exports under concurrent changes, overwrite and record locking, with the slow key derivation (a few minutes).
- `unattended-guards.test.mjs`: unattended export through the browser playtest: replacing a package in the project, and the non-default key folder notice and history flag (about a minute).
- `export-candidate.test.mjs`: drives the export confirmation prompt and key opening (about three minutes).
- `keys-export-record.test.mjs`: drives a whole signed export through the browser playtest (about twenty seconds).
- `agent-flows.test.mjs`: signed exports without a terminal through the browser playtest, with and without a key (about two minutes).
- `playtest-fixed.test.mjs`: a playtest without a shots file (keyboard, host mode, two screen sizes) and a whole check of the same game (about a minute).
- `playtest-play-odd.test.mjs`: simulated players on a dozen games whose right answer is known, some broken on purpose, in browsers side by side (about two minutes).
- `host-mode.test.mjs`: a host-mode browser session per fixture, at three screen sizes (a few minutes).
- `agent-flows-protected.test.mjs`: unattended export of a passphrase-protected key driven through the local page, with the slow key derivation (about two minutes).
- `mcp-flows-export.test.mjs`: MCP export through a real client: a signed export with the headless browser checks, with and without a passphrase-protected key and its slow key derivation (about two minutes).
- `key-pages-flows.test.mjs`: the key pages end to end with passphrase-protected keys and real backups, through the command line, MCP and a real browser, with the slow key derivation (about a minute).
- `export-many-flows.test.mjs`: several games signed with one passphrase and the key buttons of the done page, through real signed exports, the command line, MCP and a real browser, with the slow key derivation (a few minutes).
- `keys-hardening.test.mjs`: key file races, backup publishing and passphrase entry with the slow key derivation (about two minutes).
- `no-shell-scripts.test.mjs`: on Windows, runs the three scripts a person double-clicks, with a whole check and a signed export (a few minutes); skips elsewhere.
- `g2-export.test.mjs`: signed export with the headless browser checks, run on a project whose game.json changes between the first read and the checks (about a minute).
- `keys.test.mjs`: key creation, passphrase and backup with the slow key derivation (about two minutes).
- `attract-frame.test.mjs`: games that show themselves in the frame of another site, without sound or focus, in a real browser: small ones, neon-grid and, when Godot is installed, lava-hop; needs the npm registry and Godot (about three minutes).
- `record-page.test.mjs`: plays in the preview's recording page in a real browser, keeps the last seconds as a video and measures what is in it (about two minutes).
- `export-video.test.mjs`: signed exports of one game with a preview video, without one and with one that cannot be used, through the command line and MCP (about fifteen minutes).
- `video-cut.test.mjs`: records clips of small games, cuts videos from them with scripts and reads from the pixels and the sound which moment stands where (about three minutes).
- `video-record.test.mjs`: records short preview videos of small games with sound in the browser and measures what is in them, then checks and exports a game that has one (about six minutes).
- `tags-listing-history.test.mjs`: export history after real signed exports, with the slow key derivation (about a minute and a half).
- `desktop-bundle.test.mjs`: packs the bundle for the Claude desktop app with its dependencies, then makes, checks and exports a game with it as the app would; needs the npm registry (about a minute).
- `desktop-entry.test.mjs`: installs the package as `docs/mcp.md` says for the ChatGPT desktop app, then makes, checks and exports a game through that entry; needs the npm registry (about a minute).

Everything else in `test/` is in the fast tier. `npm test` also runs `tiers.test.mjs`, which keeps this list and `test/tiers.mjs` in step.

## Before a commit

- Before a commit, run `python3 tools/check-public.py` (a push adds `--history`).
- Keep the README and its translations (`.github/README.*.md`) in step: `test/readme.test.mjs` checks that they have the same sections and links, and that every relative link resolves.
- Add a line to `CHANGELOG.md` under "Unreleased" for a change a user can see.

## Licence of contributions

By contributing you agree that your contribution is licensed under the Apache License 2.0 (section 5). Every commit must carry a Developer Certificate of Origin sign-off (`git commit -s`, which adds `Signed-off-by: Your Name <email>`); see https://developercertificate.org/. Do not contribute code or descriptions of the mat's sensing or transmission.

## Releasing

1. Raise the version in `package.json` (`npm version <x.y.z> --no-git-tag-version`), run `node plugin/sync-skills.mjs` so the plugin manifests follow, and give the `CHANGELOG.md` entry its date. Merge that to `main`.
2. Publish a GitHub release whose tag is `v<x.y.z>`, with no file attached.
3. `.github/workflows/release.yml` checks that the tag matches `package.json`, runs the public-content check and the fast tests, packs `motionpad-studio.tgz` and, from that same file, `motionpad-studio.mcpb` for the Claude desktop app, tries the second one out (`desktop-bundle.test.mjs`), attaches both to the release and stages the first on npm with provenance. npm accepts it through trusted publishing: the package's settings on npmjs.com name this repository, `release.yml` and the `npm` environment, and no npm token is stored anywhere. The trusted publisher may only stage.
4. A maintainer approves the staged version with 2FA on npmjs.com (or `npm stage approve`). Only then can anyone install it.

A failed run stages nothing; fix the cause, delete the release and its tag, and publish it again.

## Pull requests

Small, one purpose each, with the commands you ran in the description. The pull request template lists what is checked. Commit messages are in English and say in one line what was done. CI runs the public-content check, the plugin copy check and the fast tier on Linux, Windows and macOS.
