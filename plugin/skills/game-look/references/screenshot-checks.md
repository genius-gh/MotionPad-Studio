# Making the views

One shots file, one page. Everything goes in `.mpstudio/look/` in the project folder: it is never packed, and `mpstudio clean .` removes it.

## 1. The pictures

Write `shots.json` as `mpstudio skill playtest-and-check` describes, with a shot named `title`, `play` (at the busiest moment, not the first second) and `results`, then:

```
mpstudio playtest . --shots shots.json --out .mpstudio/look/en
```

One folder per language, here English: the pictures land in `.mpstudio/look/en/shots/`. With `--layout <id>` the file names start with that id; take the layout with the most players as well.

The run has to end without an error. When a step never reaches its state, the later pictures are still taken, and the one called `play` may show the title: open each picture before you judge it. The lines `playtest` prints about the steps say where the game was at each picture, and `overview.jpg` in the same folder shows the whole set at once.

**Before and after.** Keep the pictures from before you started in `.mpstudio/look/before`, with the same shots file.

**Languages.** Take the set once per declared language, each in its own folder, and shoot every screen that has text, not only the title. A plain run shows the language of this computer, whichever that is, so let the first step of the file name it, for the first set too: `{ "open": { "language": "en" } }`. The game then gets that tag as `MotionPad.language` and as the browser's language, the way a player's app and phone would give it; nothing in the source changes. A game that shows the same words in every set reads neither: see how the kit's `src/main.js` picks its language. `"screen": "915x412"` in the same step takes the set at a phone's size.

**Silhouettes.** With the colours in one place, set every role to black and the background to white, leave light and effects out, take `play` into `.mpstudio/look/shape`, and put the colours back. For picture files: `ctx.filter = 'brightness(0)'` while drawing them on a 2D canvas, `scene.overrideMaterial` with a black basic material in three.js, `modulate = Color.BLACK` on the sprites in Godot.

It is an edit to the game for a picture: run `git diff` (or compare with your copy) afterwards, so that none of it stays.

## 2. The page

Save as `.mpstudio/look/sheet.html` and fill in the two lists.

```html
<!doctype html>
<meta charset="utf-8">
<title>Look check</title>
<style>
  body { margin: 24px; background: #808080; font: 18px sans-serif; }
  section { display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 32px; }
  h2 { width: 100%; margin: 0; }
  figure { margin: 0; }
  img { display: block; width: 480px; }
  .small img { width: 220px; }
  .grey img { filter: grayscale(1); }
</style>
<body></body>
<script>
  const SCREENS = ['title', 'play', 'results']
  const LANGUAGES = ['en']        // the folders you made; the first is judged in every view
  const row = (name, cls, files) => {
    const s = document.createElement('section')
    s.className = cls
    s.innerHTML = `<h2>${name}</h2>` + files.map(f => `<figure><img src="${f}"><figcaption>${f}</figcaption></figure>`).join('')
    document.body.append(s)
  }
  const from = (dir, screens = SCREENS) => screens.map(s => `${dir}/shots/${s}.png`)
  row('Side by side', '', from(LANGUAGES[0]))
  row('Small', 'small', from(LANGUAGES[0]))
  row('Grey', 'grey', from(LANGUAGES[0]))
  row('Silhouettes', '', from('shape', ['play']))
  for (const tag of LANGUAGES) row(tag, '', from(tag))
</script>
```

Open it in a browser. If you have none to look through, Chrome makes a picture of it. It is `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on a Mac, `google-chrome` on Linux, `C:\Program Files\Google\Chrome\Application\chrome.exe` on Windows, unless it was installed elsewhere:

```
"<path to Chrome>" --headless --screenshot=".mpstudio/look/sheet.png" --window-size=1560,2400 "file:///<project folder>/.mpstudio/look/sheet.html"
```

The second number is the height: add 400 for every language after the first. Chrome may end with an error once the picture is written; what counts is the file. The person can open the same page. For cut text and overlaps look at the pictures themselves, at full size.

## How small is small

What a screen looks like from the mat can be worked out: width on your desk = width of the screen ÷ its distance from the mat × your distance from the picture. A tablet 25 cm wide, 2.5 m away, looks like 6 cm at arm's length, about 220 pixels on a common monitor. A television 1.2 m wide, 3 m away, looks like 24 cm. Set `.small` for the smallest screen the game will be played on; a phone is smaller still. This is arithmetic, not a test with eyes: nobody is standing still while they play.

## What tends to go wrong

- A badge, a countdown or a hint bar that covers the thing it talks about; a bar or a label left over from the screen before.
- A long word in one language: a column sized for Chinese does not hold Japanese or English.
- Characters missing from a font cut down to the characters in use. In a web page they show in another typeface, so they are easy to miss; in Godot they are boxes. Compare every text with the font whenever a text changes.
- Chinese, Japanese and Korean share many characters but draw them differently, commas included. With a system font a page picks the shapes by its `lang`: set `document.documentElement.lang` to the language on screen.
- The language changed while the game is paused or on the results screen: text drawn once and kept stays in the old language, or loses its font. Change it there once and look.
