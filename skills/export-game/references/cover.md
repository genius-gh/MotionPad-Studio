# Making a cover

These are suggestions, not rules. A cover does not have to be a screenshot of the game: it should make someone want to open the game. When the person already has a composition in mind, theirs comes first; use this page to fill gaps.

The look of the game itself: `mpstudio skill game-look`. A few seconds of play beside the cover: `mpstudio skill export-game preview-video.md`.

When the person asks you to make the cover, offer 2 or 3 different directions and let them choose.

## How a cover is shown

MotionPad Plaza (the catalogue website) and MotionPad Play (the phone app) show every cover at 16:9, scaled to fill the box and cropped where it overflows. The smallest thumbnail on Plaza is 112 px wide. Play puts a player-count badge on the cover's top-left corner, and its wide "picked by the team" cards darken the cover from about 45% of its height downwards and write the game's name in the bottom-left corner. Plaza's game page puts a "try with the keyboard" control on the cover.

Neither service has published a rule about covers that are not screenshots; say so if the person asks, rather than guessing either way.

## A common base

1. **16:9. Draw at 3840×2160, hand in 1920×1080 WebP (about 150 KB).** Because every place crops to 16:9, and drawing at twice the size keeps edges clean when it is scaled down.
2. **Only characters, places and objects that are really in the game.** Because a player should find in the game what the cover promised. Backgrounds such as sky or ground may be drawn for the cover.
3. **Put the title in the upper middle; keep the top-left corner and the lower half free of anything important.** Because Play puts the player badge top-left, and its featured cards darken the lower half and print the name there.
4. **Shrink it to 112 px wide and look.** Because at that size at least one of the title or the main character should still be recognisable.

## Six directions

Camera distance is close, middle or far; picking directions at different distances makes the options clearly different.

1. **Group photo** (middle). For games with many characters and a story. The main characters in the foreground on both sides, the others in two or three rows.
2. **Hero close-up** (close). For a game with a clear hero or mascot. The hero fills about half the frame; the easiest to recognise as a thumbnail.
3. **Moment of action** (middle). For action, rhythm and racing. A diagonal composition, with a trail leading to the target.
4. **World view** (far). For exploring, building, games with a map. A landmark in the middle. The weakest thumbnail, so make the title big.
5. **Title badge** (close). For puzzles, abstract games, games with few assets. A flat colour with the game's own pattern, characters peeking in from the bottom edge.
6. **Playing on the mat** (middle). For party games, or when how to play needs showing. A nine-square mat seen at an angle. Before drawing the mat, check the platform's current guidance on how the mat may be shown.

**Games without characters** (for example a tile-flipping game) use the same six with objects in place of characters: a row of objects, an object close-up, the moment of a flip, the whole board (half flipped, showing the picture), a title badge, playing on the mat. The thumbnail is recognised by colour and shape, so the title matters more; show the before and after of a flip so the goal reads at a glance.

## Choosing 2 or 3

Starting points, not a formula:

| The game | Try |
|---|---|
| Many characters | Group photo + hero close-up |
| A clear hero | Hero close-up + moment of action |
| Action | Moment of action + playing on the mat |
| Exploring | World view + group photo |
| Puzzle, or few assets | Title badge + playing on the mat |
| Party | Playing on the mat + moment of action |
| No characters | Object close-up + flip moment or title badge |

## Steps

1. Ask the person for a six-part description: title, main character, other characters, the two sides, the far background, and the mood in one sentence. For a game without characters, the main and other characters become the main and secondary objects. If the person has no idea yet, read it from the game.
2. Pick 2 or 3 directions and say in one sentence each why it fits. If the person has their own composition, build on it.
3. Make one 1920×1080 draft per direction with a 112 px thumbnail beside it, all on one page to compare. Mark what is taken from the game and what was drawn for the cover.
4. The person may pick one, mix them, or reject all of them. Only the chosen one gets finished.
5. Before handing it in, look at the 112 px thumbnail, and at the cover with a badge on the top-left and the lower half darkened.

## Where the pictures come from

- **A game that draws in code**: redraw the same shapes at a large scale (5 to 14 times worked for paper-cut characters drawn in code). Bitmap and Godot games do not have this route.
- **Inside the game**: move the camera closer and take a screenshot.
- **The original art files**, when the game has them.

Studio does not make or convert covers. Put the finished file where `game.json` `cover` points. `check` and `export` then advise, and never stop, when there is no cover, when more than 2% of it falls outside 16:9 (1792×1024 and 1344×768, which picture tools give for 16:9, are fine), and when it is over 300 KB: everyone who browses the catalogue downloads it. Over 5 MB the same warning also says that MotionPad Plaza refuses the package.
