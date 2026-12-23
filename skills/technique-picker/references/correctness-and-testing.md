# Correctness and testing

Scripted-event tests, replay, and real playtests. See `scripted-events.md`.

One line per technique: when to add it, cost to add, link. Costs are rough: low is an hour, medium is an afternoon, high needs art or design time. Open a technique file only when you decide to add it.

- [determinism-replay](techniques/determinism-replay.md): seeded random and fixed steps so a recorded script replays exactly. Cost: medium.
- [event-log-replay](techniques/event-log-replay.md): record real events in preview and replay them as a test. Cost: medium.
- [fuzz-invariants](techniques/fuzz-invariants.md): random event storms with laws checked after every step. Cost: medium.
- [input-to-photon](techniques/input-to-photon.md): measure event-to-picture time as one number. Cost: low.
- [real-playtest](techniques/real-playtest.md): watch real people on the real mat; every game, cannot be scripted. Cost: medium.

Described here only (no separate file):

- A/B captures (term 301, ADAPT): Compare screenshots before and after a visual change on a TV-sized frame. Cost: medium.
- Look development (term 304, ADAPT): Judge the look on a real TV at real distance, not on the laptop. Cost: low.
- Bisecting regressions (term 308, ADAPT): Use git bisect with the scripted-event test as the check. Cost: medium.
- Visual regression testing (term 309, ADAPT): Screenshot after a scripted event run; compare to a baseline. Cost: medium.
