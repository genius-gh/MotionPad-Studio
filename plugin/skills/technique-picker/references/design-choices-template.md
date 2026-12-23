# Design note templates

Both sizes say what was picked and what was not. Leave out what every game has (`instant-feedback`, `event-ordering`, `real-playtest`), unless this game does something special with it.

## Small game: one note, at most ten lines

One loop, no chapters, a menu at most. Save it as `DESIGN-CHOICES.md`; no `CONCEPT.md` is needed.

```
# <title>: <who does what with their feet, and what for>
Players and layout:
Tiles (what each does, how the screen shows it):
The loop, and where the feet rest:
Can one fail; how it shows that it went well:
Look and sound:
Picked (technique, why, number):
Not picked (technique, why not):
Ask at the next playtest:
Last playtest (date, who, what changed):
```

## Larger game: two notes

The concept is `CONCEPT.md` (`mpstudio skill mat-game-design concept-template.md`). Save this one beside it as `DESIGN-CHOICES.md`:

```
# Design choices: <title>

## Shape
- The whole: rounds / chapters / no end, and roughly how long:
- Why go on:
- One stretch: what the feet do, for how long, what rest follows:
- Players walking apart, and the camera (or "no"):
- Can one fail, and how the game shows that it went well:

## Picked
| Technique | Why this game needs it | Parameters (starting point -> tuned) | Test |
|---|---|---|---|
| hold-vs-tap | the kite climbs while the foot stays | hold from 450 ms -> 380 ms | test/rules.test.js "climb" |

## Not picked
| Technique | Why not |
|---|---|
| screen-shake | children watch from close; a simple flash is enough |

## Open questions for the next playtest
- Can a small child keep the kite up long enough to see the bay?

## Last playtest
Date, who played (age range, count), what broke, what you changed.
```
