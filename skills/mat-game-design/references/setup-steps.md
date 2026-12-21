# Cutting a set-up into steps, and joining each group into one piece

How to write the steps of `pad-setup.json` for a custom layout. The format, the rules and the codes `check` gives are in `references/layouts.md` ("Set-up steps for a custom layout"); its `diag2` example is the one used here.

## What players do

The app's lobby starts from the assembled 3 x 3 and plays your steps one after the other, over again, and a player can stop on one. Each step is one picture of the floor: in the first, the tiles leave the grid one after the other for their places; in a later one, every tile that changed moves at once. A step is what a pair of hands does between two pictures, so give it one action: take apart, turn, stand on. The app shows at most three steps, and there is one set of steps for a layout whatever the number of players: players lay out every group. Groups past the game's most players (`pad.players.max`) are drawn faded.

## Three steps, one action each

The usual cut, as `diag2` has it:

1. **Take apart and join.** Every group becomes its own piece, flat (no `turn`), in the shape it will keep, with room round it to turn. A spare blank mat goes where a piece needs a middle.
2. **Turn.** The same pieces with their `turn`. Only the angle changes, so players see each piece turn as one.
3. **Stand on.** The same pieces again, and `feet`: where each player stands. The app adds the phone in front and the distance in this step; the file does not place it.

Use fewer steps when there is less to do: a layout where nothing turns needs two (join, stand on), and a layout played on the uncut mat needs one (the whole grid as one piece, with the feet). If a layout seems to need more than three, simplify the layout.

## Joining one piece

- Choose the tile the player stands on as the piece's `[0, 0]`: the blank centre mat `5`, a spare `b1` to `b3`, or a sensing tile. Then `at` is where the player stands, and the feet of the last step can be `at` itself.
- Put the other tiles round it in whole tiles, each touching another tile of the piece along an edge. Mats join by the teeth on their edges, so two tiles that only meet at a corner are not joined. `check` refuses such a piece only in the last step; an earlier step with one passes, so look at those steps in the preview.
- All the cells of a group go in one piece. One piece may hold several groups (the uncut grid holds all of them), and a group of one cell can be a piece of its own.
- A second plus needs a middle: the spare blank mats `b1` to `b3` fill it. Use as few as the layout allows; each one is a mat the players must have.
- Put each sensing tile where its position name says: `front` towards the phone (a smaller y), `back` away from it, `left` at a smaller x. The game maps actions to names, so a tile in the wrong place sends the player the wrong way.
- Keep the pieces apart. A turned piece is wider than it was, and `check` names two pieces that overlap (`pieces 1 and 2 overlap`).

## Turning

- Turn a piece only when the game needs it, for example to put a plus on the diagonals (45°). The angle is from -90 to 90: the sound holes never face away from the phone. At 0 they face it.
- A piece turns as one, about `at`, because joined mats only interlock at the same angle. Two pieces may have different angles.
- The arrow printed on a mat points to that tile's place in the assembled grid, and it turns with the piece. After moving and turning it may point elsewhere: in `diag2` the corners slide into a plus and turn by 45°, so they lie on the diagonals while their arrows point up, right, down and left. Tell players to look at where a tile is, not at its arrow, in the steps and in the game.

## Writing the text

- One title and one body per step and language: what the hands do, and with which tiles, named by colour and place (the corners, the black edge mats, the blank mat in the middle). Never a cell number: players do not know them.
- Short. A title has at most 24 characters and a body at most 120; the lobby on a phone held sideways has room for a few lines, so two short sentences are better than the limit.
- Write it in every language the game declares. The app shows its own language, else English, else the first one written.

## Checking it

- `mpstudio check` judges the file with the reader's rules and names the step, the piece and the group of each problem.
- `mpstudio preview` prints a `set-up:` address per layout: watch all the steps. The groups past the game's most players are faded there as in the app. The dashboard's mat page plays the same steps.
- On a real mat, if you can: lay it out from the steps alone, with someone who has not seen the game.
