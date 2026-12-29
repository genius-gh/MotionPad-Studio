---
name: adapt-game
description: Bring a web game the person already has onto the floor mat without changing what it is. Load when they say they have a game, a prototype or a web page to play with the feet, or when the folder holds a game that was not made with Studio.
---

# Bringing an existing game to the mat

Where to go instead: no game yet: `mpstudio skill motionpad-game`; it is on the mat and `check` fails: `mpstudio skill playtest-and-check`.

The game is theirs and it works. You change how it is played, not what it is. Lay no kit over it (`create` is for new games), rewrite nothing that works, tidy nothing in passing. Any other change you would like goes on the list in step 7.

## 1. Change nothing: play it, then see what is missing

- Work on a copy, so the original stays playable beside yours.
- Play it the way they do, in an ordinary browser. If you cannot, ask them to play it and tell you. Not with `preview` yet: it applies the package's security policy, and a game with its script inside the page is dead there.
- Write down the screens, how a round ends, and every input: how often, how fast, how exact, and what else happens at the same moment.
- Run `mpstudio check <folder>` on the folder that holds its `index.html` (after its own build, if it has one). It needs no `game.json` for this. It is a first list only: a blocked script hides everything after it.

## 2. Ask three things

1. **What must still be true afterwards?** One sentence, in their words. It goes at the top of `DESIGN-CHOICES.md`, and every later step is held against it.
2. **Which actions are the game?** Show the list of inputs and let them rank it: what would they miss most?
3. **Who made it, and under which licence?** The code, and separately the pictures, sounds, fonts, and names or characters. Will it be published or stay at home? Write the answers down, "unknown" included. Do not judge what may be used and give no legal advice: say what is unknown, and suggest asking the owner or a professional before the game is shared.

## 3. List what has to change

Take the rules from the tools, not from memory: the findings of step 1 and `mpstudio skill webgl-game csp-and-bundling.md`. Read the source too: `check` sees most of them only when its session runs into them.

| | What | Where it shows |
|---|---|---|
| Refused | anything from or to another address, web fonts included; a script or `onclick` inside the page; `eval`; `data:` pictures; frames; `alert`, `confirm`, `prompt`; new windows, downloads, file pickers; file names with capitals or spaces; file types off the list | errors in `check`, when the session meets them |
| Also needed | `game.json` with a Genre tag, `MotionPad.ready()` after the first screen, sound within the rule (`mpstudio skill game-audio`) | errors in `check` and `check --session-audio` |
| Fails on the mat | play that needs a keyboard, a mouse or a finger; a step on the centre tile, which has no sensor; no way to leave; a clock that runs on through `pause`; paths that start with `/`; a page that scrolls or does not fill the screen | a warning at best |

**PASS does not mean it is on the mat.** A mouse game with none of its play moved passes `check`. A keyboard game can even seem to work, because the preview's keys for the tiles are Q W E / A S D / Z X C: a game that still listens to W A S D answers to them. So take the old listeners out once their action has moved (the original still has them), add `window.__probe`, and read the report's note on whether it ever changed.

## 4. Decide every input

One line each, in a table the person agrees to before you build:

| Decision | When it fits |
|---|---|
| **Keep**: one tile, always the same | the action is the game, and there is time between two uses |
| **Merge**: one tile, meaning by place or moment | two actions that never happen together |
| **Automate**: the game does it | needed all the time, or too exact for a foot (aiming, reloading), and not at the top of their ranking |
| **Standing position**: where the player stands | a held key, a cursor, a dial. Feet hold a place better than they tap |
| **Drop**, or move to the menu | shortcuts, mute, debug keys |

Two feet hold two tiles at most. The top of their ranking is never automated or dropped without asking again. Then try the table on the original's hardest moment: is there anything that no tile can answer? Mend that first; no change of speed will. Patterns: `mpstudio skill mat-game-design mapping-patterns.md`; seats and tiles: `mpstudio skill mat-game-design layouts.md`.

## 5. One slice, then retune it

- Wire one scene from start to end with the feet alone: start, play, end, again, leave. A thin file that turns steps into the calls the game already makes is enough: `references/wiring.md`.
- Then change its numbers: speed, spacing, time to react, how many things at once. New controls on old numbers are rarely playable, because a step is slower and less exact than a key. Begin on the easy side, and change numbers before rules.
- Let the person play it and read their sentence again. Only then do the other scenes.

## 6. One change at a time

After each change run `playtest` with the same `--shots` file and look: is the original play still there? Compare with the list from step 1. If a change breaks their sentence, take it back and ask.

## 7. Only now, suggestions

Text size, rests, menus run by feet, tile pictures, a second player, sound, a look, a game that shows itself with nobody on the mat (`mpstudio skill motionpad-game attract.md`). Offer them with a reason each; they may take none. Text size: `mpstudio skill technique-picker techniques/legibility-safe-area.md`. Rests: `techniques/fatigue-pacing.md` there. Menus: `mpstudio skill mat-game-design menus.md`. Do not touch the look unless they ask (`mpstudio skill game-look`).

Then carry on with `mpstudio skill playtest-and-check` and `mpstudio skill export-game`.

## Say plainly

- Steps 4 and 5 come from people who moved games between other controllers. Nobody has measured them for a mat.
- What you did not test: a real mat, a phone, whether it is still fun.
- Every "unknown" from step 2.
