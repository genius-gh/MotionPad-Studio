# Third-party notices

## Code adapted from another project

The way `src/core/check.js` closes the headless browser (`holdings`, `closeBrowser`: read the browser's process id over the DevTools protocol, end it directly, and remove the leftover profile-lock folder) is adapted from the `src/core/playtest.ts` of an earlier game-studio project by the same author, under the MIT licence:

```
MIT License

Copyright (c) 2026 Li, ching yu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The drawing of the floor mat in `src/web/mat-shape.js` and `src/web/mat-tile.js` (the tile outline and its teeth, the arrow angles, the sensor and the sound holes), which the preview's set-up page and the dashboard use, is adapted from `website/app/components/matShape.ts` and `website/app/components/MatTile.tsx` of the MotionPad website by Genius Holdings Co., Ltd. Taiwan Branch, rewritten from React components into plain SVG elements. It is part of this project under the Apache License 2.0 (`LICENSE`, `NOTICE`). The files were adapted from the versions with these sha256 hashes:

| Source | sha256 |
|---|---|
| `website/app/components/matShape.ts` | `50c608f6c1de6864587159487fa0702a1d4571a2f0384dbfe00c54c442738358` |
| `website/app/components/MatTile.tsx` | `95177140a3cf9b782d16d5adbd5cc1b865343aa7df5b709fc4d37d78154765e5` |

## Kits and examples

Games made from the kits and the examples carry their own notices in `public/licenses/` (shipped inside the game package).

| Software | Used by | Licence |
|---|---|---|
| three.js 0.187.0 | `kits/webgl/starter-3d`, `examples/neon-grid` (installed with npm, bundled into the game) | MIT |
| Godot Engine 4.7 | `kits/godot/starter`, `examples/lava-hop` (not in this repository; the engine's licence text is written into the game at build time) | MIT |
| Noto Sans TC, SC, JP (subsets) | `examples/lava-hop` (`project/fonts/*.ttf`, text in `examples/lava-hop/public/licenses/`) | SIL Open Font License 1.1 |
| three.js 0.187.0 | `examples/water-slide` (installed with npm, bundled into the game; text in `examples/water-slide/public/licenses/`) | MIT |
| Noto Sans TC, SC, JP (subsets) | `examples/water-slide` (`public/fonts/ui*.woff2`; text in `examples/water-slide/licenses/` and `public/licenses/`) | SIL Open Font License 1.1 |
| Noto Sans TC, SC, JP (subsets) | `examples/pedal-pals` (`project/fonts/pedalpals-*black.ttf`; text in `examples/pedal-pals/licenses/` and `public/licenses/`) | SIL Open Font License 1.1 |
| Godot Engine 4.7 | `examples/pedal-pals` (the engine is not in this repository; `public/index.audio.worklet.js` and `public/index.audio.position.worklet.js` derive from two of its files, text in `examples/pedal-pals/licenses/`; the licence text is also written into the game at build time) | MIT |
| Noto Sans CJK, Traditional Chinese, Simplified Chinese and Japanese (glyphs baked into `public/assets/font-*.webp`, and the title on `public/cover.webp`) | `examples/lantern-trail` (text in `examples/lantern-trail/licenses/` and `public/licenses/`) | SIL Open Font License 1.1 |

## npm dependencies

Installed with `npm ci`, not copied into this repository. Exact versions and integrity hashes are in `npm-shrinkwrap.json`; each package's own licence travels with it in `node_modules`. The bundle for the Claude desktop app (`motionpad-studio.mcpb`) does carry them: the packages of that file which are not development ones, transitive dependencies included, each with its own licence text, under `server/node_modules`.

| Package | Used for | Licence |
|---|---|---|
| esbuild-wasm | bundling game sources; removing comments before the static URL scan | MIT |
| playwright-core | the headless playtest (drives a locally installed Chrome) | Apache-2.0 |
| qrcode | the pairing QR code in the terminal | MIT |
| @modelcontextprotocol/sdk 1.32.2 | the stdio MCP server in `src/mcp/` (it also brings its own HTTP libraries, which the server does not use) | MIT |
| zod 4.6.7 | required by the MCP SDK | MIT |

The shrinkwrap also lists their transitive dependencies (all permissive licences).
