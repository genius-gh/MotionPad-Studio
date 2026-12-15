# Real playtest

Category: correctness-and-testing. Source term: Playtesting.

**What.** Watch real people play with the real mat. Nothing else finds missed steps, confusion in the first ten seconds, fatigue, and who dominates.

**Add when** always, before the game is called finished, and again after a big change. It cannot be scripted. Ask the person who owns the mat to arrange it.

**What to look for.**

- The first ten seconds: does anyone stop and ask what to do?
- Missed steps: where, and for which players (small children, tall adults)?
- Tiredness: when do people sit down or slow down?
- Dominance: does one player always win? does one wait?
- Distance: can everyone read the text from where they stand?
- Cells: does anyone step on cell 5 expecting something?

**How to record.** Add the date, who played (age range, count), and the three things that went wrong to `DESIGN-CHOICES.md`, and change one parameter at a time. Keep the numbers you changed.

**Starting points.** Five minutes of play per group, two groups: one adult group and one with a child. Do not explain anything unless the group is stuck for ten seconds; note the moment.

**JavaScript and Godot.** Nothing to code. Make the game easy to watch: a debug overlay with player count, last step cell, and frame time, hidden unless a person holds a corner cell for three seconds.

**Pitfalls.** Do not ask the players what they would change; watch what they do. A friendly crowd forgives; ask a stranger. A computer-only pass is not a playtest.

**Test.** None to script. After a real session, put a line in `DESIGN-CHOICES.md` under "Last playtest".
