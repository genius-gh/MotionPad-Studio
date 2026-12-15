# Event log recording and replay

Category: correctness-and-testing. Mat technique M13.

**What.** Record the cell events of a real play session to a file and replay them later as a test. A bug that a person hits on the mat becomes a repeatable test.

**Add when** a bug appears only with real steps, or you want a regression test from real play. **Not as** a telemetry feature: the game sends nothing anywhere; the log stays on the computer and is saved only when the person asks.

**Starting point.** Keep the last 5 minutes of events in memory (type, cell, t, strength, player, key). Offer a hidden key (a held corner cell, or a query parameter in preview) that downloads them as a `.json` file. Replay with `play()` from `mpstudio skill technique-picker scripted-events.md`.

```js
// src/event-log-replay.js
export function createRecorder(maxEvents = 20000) {
  const log = []
  return {
    record(e) {
      log.push({ type: e.type, cell: e.cell, t: e.t, strength: e.strength ?? 0, player: e.player ?? null, key: e.key ?? null, seq: e.seq })
      if (log.length > maxEvents) log.shift()
    },
    // Shifts times so the log starts at 0, ready to replay.
    export() {
      const t0 = log.length ? log[0].t : 0
      return JSON.stringify(log.map(e => ({ ...e, t: e.t - t0 })))
    },
  }
}
export const parseLog = text => JSON.parse(text)
```

```gdscript
# event_log_replay.gd
extends Node

var _log: Array[Dictionary] = []

func record(e: Dictionary) -> void:
	_log.append(e.duplicate())

func export_json() -> String:
	return JSON.stringify(_log)
```

Saving a file is a download, which the package rules do not allow in a shipped game. Offer the log only in preview or tests (for example through `console.log` that the person copies), and remove or disable it for the export build.

**Pitfalls.** Logs may contain times from before a `pause`: replay them with the same pause handling. Do not ship a recorder that writes files.

**Test.** Record three events, export, parse: the times start at 0 and the order is kept.

```js
// test/event-log-replay.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecorder, parseLog } from '../src/event-log-replay.js'
import { down, up } from './helpers.js'

test('round trip', () => {
  const r = createRecorder()
  r.record(down(4, 5000)); r.record(up(4, 5120)); r.record(down(6, 5300))
  const out = parseLog(r.export())
  assert.deepEqual(out.map(e => e.t), [0, 120, 300])
  assert.deepEqual(out.map(e => e.cell), [4, 4, 6])
})
```
