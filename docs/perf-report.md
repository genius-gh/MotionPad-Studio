# Performance report format

A compatible app can measure a game while it plays on a phone and, when the person asks, write the numbers to one file and hand it to the phone's share or save dialog. Nothing is sent anywhere on its own. The person puts the file in the project folder and runs `mpstudio perf-report <file>`, or an agent calls the MCP tool `perf_report`. Studio reads it offline and never connects.

## The file

UTF-8 JSON without a byte order mark, no duplicate keys, nesting at most 5 levels, at most 2 MiB. The shared test fixture is [`test/vectors/perf-report-v1.json`](../test/vectors/perf-report-v1.json).

```json
{
  "format": "motionpad-perf-report",
  "version": 1,
  "created": "2026-12-14T09:30:00Z",
  "app": { "version": "0.1.0" },
  "device": { "platform": "android", "model": "SM-A356E", "os": "Android 15 (API 35)" },
  "game": { "id": "lava-hop", "version": "1.0.0", "origin": "<26 characters a-z 2-7>" },
  "measured": { "frames": true, "scriptTime": true, "jsHeap": true, "appMemory": "androidAppPss", "webProcessMemory": false },
  "summary": { "seconds": 180, "fps": 50.6, "fpsMin": 38.0, "scriptMs": 9.4, "scriptMaxMs": 21.3, "frameMs": 19.8, "long33": 18, "long50": 6, "mem": [] },
  "frames": [ { "t": 2.0, "ms": 1000.0, "n": 52, "l33": 0, "l50": 0, "worst": 19.4, "cbn": 52, "cbs": 488.8, "cbmax": 11.2 } ],
  "memory": [ { "t": 5.0, "kind": "androidAppPss", "mb": 310.0 } ]
}
```

| Key | Rule |
|---|---|
| `format`, `version` | Exactly `"motionpad-perf-report"` and `1`. Anything else is refused as an unsupported version (`E_PERF_REPORT_UNSUPPORTED`) and nothing else in the file is read. A later version adds a new number; an app writes the version it knows, and a Studio that does not know it says so instead of guessing. |
| `created` | UTC time, `YYYY-MM-DDTHH:MM:SSZ` (fractional seconds allowed). |
| `app.version` | The app's version: dotted numbers with an optional `-` tag. |
| `device.platform` | `android` or `ios`. |
| `device.model`, `device.os` | The hardware model code and the system version, 1 to 64 characters of `A-Z a-z 0-9 space . _ , ( ) / + -`. Never the name a person gave the phone. |
| `game.id`, `game.version` | The game's id (package rule) and version. `game.origin` is the app's 26-character code for the installed copy; it is checked and not output. |
| `measured` | Which numbers this phone could give. `frames` and `scriptTime` (the page's frame rate and the time its own animation-frame callbacks took); `jsHeap` (the page's JavaScript heap, where the web engine reports it); `appMemory`: `androidAppPss` (the app process's proportional set size), `iosAppFootprint` (the app process's physical footprint) or `null`; `webProcessMemory`: whether the web content process the game runs in was measured (no app can read it on either platform today, so `false`). |
| `summary` | The app's own summary, for a person reading the file. It must be an object; Studio does not use it and computes everything from the samples. |
| `frames[]` | At most 7,200 samples, one per second or so of play. `t`: seconds since measuring started; `ms`: the time the sample covers (100 to 60,000); `n`: frames in it; `l33`, `l50`: frame intervals over 33.4 ms and over 50 ms (`l50` ≤ `l33` ≤ `n`); `worst`: the longest interval, ms; `cbn`: frames in which the page's own callbacks ran; `cbs`: their time summed, ms; `cbmax`: the longest single frame of it, ms. Only samples taken while the game was running (not paused, not in the background) are written. |
| `memory[]` | At most 5,000 points. `t`: seconds since measuring started; `kind`: `androidAppPss`, `iosAppFootprint` or `jsHeap`; `mb`: megabytes (MiB). |

Keys outside the format are ignored and counted (`ignoredKeys`); their values are never output.

## What Studio does with it

- The file must be a regular file inside the folder (the current folder for the command, the project folder under `--root` for the MCP tool): no URL, absolute path, `..` or symbolic link. It is opened once and at most 2 MiB are read. A path that is not allowed, a missing file or one over the cap is `E_PERF_REPORT_FILE`; anything wrong in its data is `E_PERF_REPORT_INVALID`, with no text from the file. No path or name in the file is ever opened.
- From the samples Studio computes, over the whole report: the average frame rate, the lowest one-second frame rate, the average frame interval, the game's own time per frame (average and worst), the frames over 33 ms and over 50 ms, and for each memory kind the first, last and peak value and whether it kept rising.
- **Kept rising**: the series, at least two minutes long and with at least 8 points, split in four by time; each quarter's mean is above the one before, and the last quarter's is at least 8 MB and 3 % above the first's. A garbage-collection sawtooth that ends where it began is not a rise.
- The findings (all warnings; `ok` stays true): `W_PERF_FPS_LOW` under 55 fps on average; `W_PERF_SCRIPT_SLOW` over 8 ms of the game's own code per frame on average (half of a frame at 60 frames a second; the web view needs the rest to draw); `W_PERF_LONG_FRAMES` more than one frame over 50 ms a minute; `W_PERF_MEMORY_RISING` for each kind that kept rising. The result carries the budget as `perf.budget`.
- The result has the shape of `check --json` with `command: "perf-report"` and a `perf` object: `device`, `app`, `game` (id and version), `measured`, `frames`, `memory`, `budget`, `provenance` (the file comes from a phone and is not verified) and `ignoredKeys`.
- What a phone can measure is not everything: the web content process holds most of a game's memory, and neither platform lets an app read it. A rise there shows up, if at all, in `jsHeap` (Android) or not at all (iOS).
