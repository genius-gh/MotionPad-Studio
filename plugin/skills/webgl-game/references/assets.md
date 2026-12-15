# Assets

- Declare groups in `game.json`:

```json
"assets": { "groups": { "boot": ["assets/boot.m4a"], "stage": ["assets/stage.m4a", "assets/tiles.webp"] } }
```

- Load a group before it is needed and show progress; `p` runs from 0 to 1 by bytes:

```js
await MotionPad.assets.load('stage', p => drawLoading(p))
const buffer = await (await fetch(MotionPad.assets.url('assets/stage.m4a'))).arrayBuffer()
```

- `MotionPad.assets.url(path)` accepts only package paths: lowercase letters, digits, `-`, `_`, `.`, `/`, no `..`, no leading slash. Resolve every file through it or through a path relative to the page.
- `release(group)` lets the runtime forget a group you no longer need.
- Call `MotionPad.ready()` after the first screen, before large groups; load the rest while a title or join screen is showing.

## Formats

| Kind | Use | Notes |
|---|---|---|
| Image | `.webp`, `.png`, `.jpg`, `.svg` | keep sheets small; one atlas per scene |
| Music | `.m4a` (AAC at 48 kHz) | see `game-audio` |
| Effects | `.wav` | keep each short; a long `.wav` makes a large file and `check` warns above a few hundred kilobytes |
| Font | `.woff2` | subset to the glyphs you use |
| Data | `.json`, `.txt` | |
| Video | not supported | use frame animation or a sprite sheet |

## Cover

`game.json` `cover` names an image in the output (for example `cover.webp`) used by listings. Take it from a real screenshot of the title screen.

## Licences

Put third-party notices in `licenses/third_party.txt` inside the package (the file name must be lower case). Include fonts, music, and engine licences.
