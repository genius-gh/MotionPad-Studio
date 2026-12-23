---
name: game-look
description: Decide how a floor-mat game looks and check it on screenshots. Load when a prototype plays but has no look of its own yet, or when the person says it is ugly or wants a certain feeling.
---

# Deciding on a look, and checking it

Where to go instead: it does not play yet: `mpstudio skill motionpad-game`; text and shapes at a distance in detail: `mpstudio skill technique-picker readability-from-distance.md`.

Grey boxes are fine until the game plays. After that a look comes from a few rules, chosen early and kept everywhere, more than from good pictures.

- The look is the person's. You ask, sketch, draw and check.
- Make or fetch no pictures, and no fonts. Draw in code, or use the files they give you; ask where each came from and note it in `licenses/third_party.txt`.
- Do not recommend a style and do not offer a palette you know. Every game made with this page would drift to the same one.

## 1. Ask, then listen

Ask one question: what should it feel like to stand in front of this game? If they bring something (a photo, a drawing, a room, another game), ask what they like in it. **Let them say their own picture before you show or name one**: the first picture people see is hard to put away.

Then ask for one thing from their own world: a place, an object, a material, a person's habit. Keep going back to it at every later step, not only for the first idea.

If they know exactly what they want, go to step 3.

## 2. Two or three directions that differ in kind

- First name to yourself what you would draw for any game like this one, and leave it out.
- Make the directions differ in where we look from, what things are made of, how the light falls, or how things move. The same screen in other colours is one direction, not two.
- Show each as a quick sketch of the same moment of this game, side by side, with the present version untouched. One line each: what it gives, and what it costs (work, room for text, speed on a phone).
- They pick one, mix them, or refuse them all. "You choose" is an answer too: choose, and write that it is provisional.

## 3. The look note

`LOOK.md` in the project folder, one page at most:

1. The feeling, in the person's words.
2. The one thing from their world.
3. Colours by role: each player, the tile to step or the goal, danger, background, text. One each.
4. One rule for shapes: which shapes belong to whom.
5. One rule for lines or material.
6. Light: where it comes from, and what is brightest.
7. Type: the font, the smallest size, and that it has every character of every declared language.
8. Motion: how things start and stop, and what never moves.
9. What it will not look like.

Keep the values in one place in the code and let every drawing read them from there. Then a change reaches everything, and the checks below are quick to set up.

## 4. One screen first

Finish the screen people look at longest, usually play, with its text and numbers, until the person says yes. Then carry the rules to the title, the results, pause and the menus. The kits' menu brings its own colours and type (`public/index.html` in the web kits): it is part of the look. The cover comes last.

## 5. Check it on screenshots

Take title, play at its busiest and results with `playtest --shots`; `references/screenshot-checks.md` has the page that makes the views below. Open the pictures and look; do not answer from what you meant to draw.

| View | Ask |
|---|---|
| **Small**, as from a few metres | Can you point at once to the player, the goal, the tile to step and any danger? |
| **Grey** | Do they still stand out from the background and from each other? |
| **Silhouettes** | Is each role known by its shape alone? |
| **Side by side**: title, play, results | Is it the same game? |
| **Every declared language** | Missing characters, a few letters in another typeface, text cut off or run into something? |
| **Overlaps**: longest text, biggest numbers, most players, the moment one screen follows another | Does anything lie on top of something else, or stay behind from the screen before? |
| **The note, line by line** | Which lines can be seen in the picture? One that cannot was not done. |
| **Another title** put over it | Would the look suit another game just as well? Then go back to line 2 of the note and let it decide something you can see. |

Fix, take the pictures again, and show the person the page.

## Say plainly

- Steps 1 to 4 are practice and opinion. Nobody has measured them on mat games.
- The checks show whether things can be found and read. Whether it is beautiful, and whether it feels right, is for the person to say.
- A small picture is not a television across the room, and you are not hopping while you look. Ask them to put the game on the screen they will use, stand on the mat, and tell you what they cannot make out.

Then run `check` again (`mpstudio skill playtest-and-check`): a new look can change speed, size and what the package holds.

## Not in this skill

- what the screen has to tell the player: `mpstudio skill mat-game-design`
- drawing it with a stack: `mpstudio skill webgl-game` or `mpstudio skill godot-game`
- the cover: `mpstudio skill export-game cover.md`
