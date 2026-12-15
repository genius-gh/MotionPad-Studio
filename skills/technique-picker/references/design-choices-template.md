# DESIGN-CHOICES.md template

Copy to the game project root as `DESIGN-CHOICES.md`.

```
# Design choices: <title>

Concept: see CONCEPT.md

## Picked
| Technique | Why this game needs it | Parameters (starting point -> tuned) | Test |
|---|---|---|---|
| debounce | foot chatter on a bouncing foot | 50 ms -> 50 ms | test/rules.test.js "chatter" |

## Rejected
| Technique | Why not |
|---|---|
| screen-shake | children watch from close; a simple flash is enough |

## Open questions for the next playtest
- Are the outer hit windows wide enough for small children?

## Last playtest
Date, who played (age range, count), what broke, what you changed.
```
