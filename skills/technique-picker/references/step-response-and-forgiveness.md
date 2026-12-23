# Step response and forgiveness

Making a foot step feel instantly answered and forgiving.

One line per technique: when to add it, cost to add, link. Costs are rough: low is an hour, medium is an afternoon, high needs art or design time. Open a technique file only when you decide to add it.

- [chord-window](techniques/chord-window.md): two steps close together, or both tiles held for a moment, are one action. Cost: low.
- [coyote-grace](techniques/coyote-grace.md): add to ledges, jumps, raft edges so a late step still counts. Cost: low.
- [debounce](techniques/debounce.md): merge a bouncing foot into one step; at the input edge; a usual default. Cost: low.
- [event-ordering](techniques/event-ordering.md): stable order, ignore repeated downs, release stuck cells; every game. Cost: low.
- [foot-alternation](techniques/foot-alternation.md): reward alternating cells as a gait, never claim which foot. Cost: low.
- [hold-vs-tap](techniques/hold-vs-tap.md): one cell, two meanings by duration; charge, block, jump height. Cost: medium.
- [input-buffer](techniques/input-buffer.md): remember a step that lands during recovery and act on it when legal. Cost: low.
- [instant-feedback](techniques/instant-feedback.md): react in the same frame as the step, before judging; every game. Cost: low.
- [rest-on-home](techniques/rest-on-home.md): treat "nothing held" as a rest, since cell 5 sends no events. Cost: low.
- [strength-floor](techniques/strength-floor.md): ignore very light downs once false triggers show up. Cost: low.
- [target-magnetism](techniques/target-magnetism.md): snap a pick to the nearest valid target when the step is imprecise. Cost: low.
- [tiered-hit-windows](techniques/tiered-hit-windows.md): perfect, good, ok windows much wider than thumb games; timed games. Cost: low.

Described here only (no separate file):

- Corner correction (term 15, ADAPT): Nudge the avatar past a small collision corner instead of blocking; add to cell-driven walkers in tight levels. Cost: low.
