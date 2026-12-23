# Preparing sound files

`export` measures sound but does not process it, so every file must pass `check` before export. The recipes below make such files. They assume ffmpeg is installed; if it is not, say so and ask the person (do not install it yourself).

## Pattern

Stack four low-pass stages with the cutoff well below the ceiling. The right cutoff depends on the sound: a soft thump needs little, white-noise-like or bright sounds need a lower one. Start comfortably under the ceiling and lower it until `check` passes.

Music (AAC in `.m4a`, loudness -16 LUFS, true peak -1.5 dB, 48 kHz):

```
ffmpeg -i in.wav -af "lowpass=f=<cutoff>,lowpass=f=<cutoff>,lowpass=f=<cutoff>,lowpass=f=<cutoff>,loudnorm=I=-16:TP=-1.5" -ar 48000 -c:a aac music.m4a
```

Effect (WAV, peak -3 dBFS, 48 kHz):

```
ffmpeg -i in.wav -af "lowpass=f=<cutoff>,lowpass=f=<cutoff>,lowpass=f=<cutoff>,lowpass=f=<cutoff>,alimiter=limit=0.708" -ar 48000 -ac 1 step.wav
```

`<cutoff>` is the number you pick, in hertz, below the ceiling. A limit of 0.708 is about -3 dBFS.

Tested here: a soft two-tone effect and a short two-tone music loop, each processed this way with a cutoff comfortably below the ceiling, both passed `check` (and the music came out as AAC at 48 kHz). A white-noise test file still failed with the same recipe even at a lower cutoff: noise-like sounds are the hardest case, so choose another sound rather than filtering harder.

## Checks

- Run `check` on the project; each sound file is measured after decoding.
- A mono effect is enough; a stereo effect doubles the size.
- Normalise before the limiter; a limiter after a low-pass can add edges, so listen once.
- Keep sources outside the package folder; ship only the processed files.

## Choosing sounds

Good: wood and cloth thumps, soft bells, marimba, low synth blips, filtered clicks, voice samples with the high end rolled off. Risky: cymbals, shakers, hiss, bright sparkles, fizz, hard square waves, laser zaps, bit-crushed noise.

## Authored music

If the person brings their own songs, process every file, check, and list the files that needed heavy filtering so they can hear the difference. Music licences go in `licenses/third_party.txt` in the package.

## Voice-over

- **Format.** One file per line and language, named by both (`voice/en/ch1-04.m4a`). Mono at 48 kHz: `.m4a` on the web; in Godot WAV, or Ogg or MP3 when there are many, and then the session check decides. Process and check every file like the rest: "s" and "sh" are bright sounds.
- **Loading.** Not all at the start: load a chapter's voices as one group (`assets.groups`) during a stop, and let go of the last chapter's. If a file is late, the text goes on without it.
- **Playing.** One voice at a time. A step that turns the page stops the line, and `pause` holds it. After a language change the next line speaks the new language.
- **Lowering the music.** While a voice speaks, turn the music down to about a third of its level, over about 0.2 seconds, and back up over about half a second (estimates; listen on a TV). Turn the level down; do not filter the music. The end of a line that was cut off must not bring the music back under the next one.
- The words are always on the screen too, and the voice has its own switch. Make sure you may use the voice: a recorded person agreed to it, or the licence of a generated one allows it in a published game (`licenses/third_party.txt`).

## Measuring files before import (Godot, or any file kept outside the package)

Make a scratch folder outside the project with the processed sound files and two tiny files, then run `check` on it:

```html
<!-- index.html -->
<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>sound check</title></head>
<body><script src="stub.js"></script></body></html>
```

```js
// stub.js
window.__probe = () => ({ state: 'stub', score: 0 })
MotionPad.ready()
```

Every `.wav`, `.m4a`, and `.mp3` in that folder is decoded and measured the same way as in a real package. Delete the folder afterwards.
