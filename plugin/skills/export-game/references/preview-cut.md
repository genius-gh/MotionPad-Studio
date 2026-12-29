# Cutting a preview video from clips

A cut is a preview video made the way a trailer is made: the best moments of real play, one after the other, closer or slower where it helps, with a few big words. You write a small script; Studio draws it picture by picture in Chrome and writes `preview-video.mp4`. Nothing else has to be installed. Which moments to show, and what may be in a video at all, is in `preview-video.md`: read that first.

A straight recording is quicker and often good enough. Cut when the best moments lie far apart, when the action is small on the screen, or when a word or two make clear what the players do.

## The steps

1. **Record clips.** One command plays one game and keeps several pieces of it:

   ```sh
   mpstudio video . --clip run --from play --at 3,20,38 --seconds 4 --language en
   ```

   That gives `preview-video/run-1.mp4`, `run-2.mp4` and `run-3.mp4`, as they were 3, 20 and 38 seconds after the game said `play`, and a picture with stills from each to choose by. It plays by the `next` that the game reports, or steps on any tile when there is none; with `--shots`, the steps of the file play and every `{ "shot": "video" }` among them begins a clip. A second run goes on with `run-4.mp4`: nothing is replaced, `preview-video.mp4` neither. Record more than you need and throw the dull ones away. Clips are larger than the video, 1920x1080 with up to 60 pictures a second, so that a part of them can fill the screen; git leaves them out.
2. **Write the script**, `preview-video/cut.js`. Begin with the one below.
3. **Make the video:** `mpstudio video . --cut preview-video/cut.js`. A video of 10 seconds takes 10 to 30 seconds to make. Look at the pictures, change the script, run it again. The videos before are kept as `preview-video/earlier_video_1.mp4`, `earlier_video_2.mp4` and so on, the person's own among them; when the cut is done, tell the person which ones are there, and leave the choice of what to throw away to them.

Over MCP it is the `video` tool: `clip`, `from`, `at`, `seconds`, `language` for the first step, `cut` for the last.

A clip can also come from the person's own play: keep the last 10 seconds in the preview, then move that `preview-video.mp4` to `preview-video/mine.mp4`.

## A script to begin with

Three shots, each a little closer than the game is, two short lines, and a quick push from one shot to the next. Change the seconds first, then the words, then the look.

```js
export const seconds = 10
export const clips = { a: 'run-1.mp4', b: 'run-2.mp4', c: 'run-3.mp4' }
// The game's own font makes the words look like the game's: { title: '../public/fonts/ui.woff2' }
export const fonts = {}

// When each shot begins in the video; the second of its clip it begins at, and how fast that runs; how close, from and to; and around which point (0 to 1).
const shots = [
  { clip: 'a', at: 0, from: 0.2, speed: 1, zoom: [1.1, 1.25], x: 0.5, y: 0.55 },
  { clip: 'b', at: 3.4, from: 0.4, speed: 1, zoom: [1.4, 1.4], x: 0.5, y: 0.6 },
  { clip: 'c', at: 6.8, from: 0.3, speed: 1, zoom: [1.25, 1.1], x: 0.5, y: 0.55 },
]
const words = [
  { text: 'STEP TOGETHER', at: 0.2, until: 2.6 },
  { text: 'DON\'T STOP!', at: 7.2, until: 9.4 },
]
const PUSH = 0.25

// Every shot is heard with its own sound.
export const sound = shots.map(({ clip, at, from }, i) => ({ clip, at, from, seconds: (shots[i + 1]?.at ?? seconds) - at }))

export async function draw(c, t, { shot, span, ease, mix, width, height }) {
  const show = async (s, t) => {
    const end = shots[shots.indexOf(s) + 1]?.at ?? seconds
    const k = Math.min(1, (t - s.at) / (end - s.at))
    await shot(s.clip, s.from + (t - s.at) * s.speed, { zoom: mix(...s.zoom, k), x: s.x, y: s.y })
  }
  // Each shot comes in from the right and pushes the one before out. The one before the first is the
  // last: the video plays round and round, so its end leads back to the beginning.
  const i = shots.findLastIndex(s => s.at <= t)
  const push = span(t, shots[i].at, shots[i].at + PUSH, ease.out)
  c.save()
  if (push < 1) {
    const before = shots.at(i - 1)
    c.translate(-width * push, 0)
    await show(before, t < before.at ? t + seconds : t)
    c.translate(width, 0)
  }
  await show(shots[i], t)
  c.restore()

  for (const { text, at, until } of words) {
    if (t < at || t > until) continue
    const size = mix(0.6, 1, span(t, at, at + 0.3, ease.back))
    c.save()
    c.globalAlpha = Math.min(span(t, at, at + 0.12), 1 - span(t, until - 0.2, until))
    c.translate(width / 2, height * 0.24)
    c.scale(size, size)
    c.font = '900 96px title, system-ui, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = 18
    c.strokeStyle = '#10203c'
    c.strokeText(text, 0, 0)
    c.fillStyle = '#ffffff'
    c.fillText(text, 0, 0)
    c.restore()
  }
}
```

A push shows the shot before for a moment after its time is over, so leave `PUSH` seconds of clip behind each shot, the last one too.

## What a script has

| Export | What it is |
|---|---|
| `seconds` | How long the video is, 5 to 15; also a part of a second, such as 9.6. |
| `draw(c, t, tools)` | Draws the picture at second `t` on `c`, a canvas of 1280x720 (`CanvasRenderingContext2D`), empty and black each time. |
| `clips` | `{ name: 'file.mp4' }`. Every path is seen from the script; what it names must lie in the project. |
| `images` | The same for pictures (PNG, JPEG, WebP, SVG), used as `c.drawImage(images.name, ...)`. |
| `fonts` | The same for font files, used as `c.font = '900 96px name'`. A game's font file often holds only the characters the game shows: choose words it has, or the missing ones look different. |
| `sound` | The pieces that are heard, or leave it out for a silent video: `{ clip: 'a' }` or `{ file: '../public/music.m4a' }`, with `at` (when in the video), `from` (which second of the piece), `seconds`, `volume` (1) and `fade` (0.03, in and out). A clip in which the game made no sound is quiet; when nothing is to be heard at all, the video has no sound track. |

| Tool | What it does |
|---|---|
| `await shot(name, second, { zoom, x, y })` | Fills the picture with that second of the clip. `zoom: 2` shows half of its width, around the point `x`, `y` (0 to 1 from the left and the top). Transforms and clipping on `c` hold for it too. `await` is needed. |
| `span(t, a, b, how)` | 0 before second `a`, 1 after `b`, and eased between (`ease.inOut`). |
| `mix(a, b, k)` | The number between: `mix(1, 1.4, span(t, 0, 3))` is a slow approach. |
| `ease` | `linear`, `in`, `out`, `inOut`, `back` (goes a little too far and returns). |
| `images`, `width`, `height`, `seconds` | As above; 1280 and 720. |

- **Everything in `draw` comes from `t`.** The same `t` always gives the same picture: no `Math.random()`, no clock, nothing remembered from the picture before. Then every run gives the same video, and any second can be looked at alone.
- **Slow motion** is a clip second that runs slower than `t`: `from + (t - at) * 0.5`. Down to half speed it stays smooth.
- **What the script shows and plays lies in the project.** A clip, picture, font or sound at a web address is not loaded.
- A mistake is told with its second and its line (`E_VIDEO_CUT`), and the video that was there stays.

## Making it good

1. **Real play for most of the time, large in the picture.** A title over play is better than a title page. A small animation of your own can open the video, carry a cut or move the words; keep it to a moment, and make it look like a title, never like something the game can do.
2. **The first two seconds decide.** Begin inside the action with the strongest shot. The first words stand there by 0.3 s.
3. **Two to four shots in ten seconds.** Under two seconds nobody understands where the feet are; let one shot run long enough to see a step and what it does.
4. **Few words, very large:** two lines of two to five words in the whole video, at least 80 pixels high, each to be read for 1.5 s or more. Players of four languages see the same video, so the picture has to tell it without them. Leave out what the app says anyway, such as the name of the game. Where the game calls out words of its own ("Perfect!"), let those speak and put yours over another shot, not on top of them.
5. **Words in the upper middle:** between 260 and 1080 from the left and 90 and 370 from the top. A phone cuts off the upper and the lower 9% (65 pixels), the app writes over the lower left from about 380 down and over the right from about 1100, and it dims both.
6. **Closer is better on a phone.** The clips are 1.5 times as large as the video, so `zoom` stays sharp up to 1.5, and is still good enough up to about 1.8 for a game of plain shapes. Keep the players inside the middle, and what the game shows along an edge (a score, a bar) either whole or out of the picture: half of it looks like a mistake.
7. **A cut on a beat or on a step.** When every shot has its own sound, the music of the game jumps with it. Choose the clip seconds so that the bar goes on (at 120 beats a minute a bar is 2 s), or take the sound of one long clip for all of it, or let the game's own music file run through with the game's own sound files on it, each at the moment at which it is seen. A video as long as some whole bars of the music (four bars at 100 beats a minute are 9.6 s) also goes round without a stumble. Pieces are faded at both ends and turned down together when they would be too loud, so nothing clicks.
8. **An end that leads back to the beginning:** it plays round and round. The script above lets the first shot push the last one out, as at every other cut.
9. **No flashes.** A white frame at a cut counts as half of one (`W_VIDEO_FLASHING`).
