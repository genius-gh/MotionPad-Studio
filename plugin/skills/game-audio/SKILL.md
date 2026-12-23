---
name: game-audio
description: "Sound rules for floor-mat games and how to make files that pass the check (no high-frequency sound, loudness targets, formats, what to do when a sound file fails). Load before adding, generating, or changing any music or sound effect."
---

# Game audio

Where to go instead: the failure is not about sound: `mpstudio skill playtest-and-check`; importing sound into Godot: `mpstudio skill godot-game`; the sound is ready and the game is to be exported: `mpstudio skill export-game`. Lost, or starting a game: `mpstudio skill motionpad-game`.

The package has a hard rule about sound, and `check` enforces it.

## The rule

- **No high-frequency sound.** Nothing above 16 kHz may be audible in the game. A sound file passes only if everything above that ceiling is at least 60 dB below the level of the main body of the sound. The tool measures this on the decoded audio of every sound file, and `check --session-audio` measures the whole played session.
- The reason, in one phrase: high-frequency sound can interfere with the mat. Say no more than that to the person, and never guess or write down anything about how the mat works.

## Targets

| Item | Target |
|---|---|
| Sample rate | 48 kHz |
| Music (web stacks) | AAC in `.m4a`, loudness -16 LUFS, true peak -1.5 dB |
| Sound effects | WAV, peak -3 dBFS, kept short |
| Ogg | do not serve `.ogg` files to the browser; some phones cannot play it |

`export` does not fix sound. It runs the check, including a second run that measures all sound the game plays, and refuses to write the package if anything fails. Make files that pass early so `check` is green while you build.

## Working method

1. Choose sounds that are dull rather than bright: soft thumps, rounded blips, low and mid tones. Avoid hiss, sparkle, cymbals, sizzle, white-noise bursts, and "retro" square waves with sharp edges unless they are filtered.
2. Prepare each file yourself (`references/processing.md`): low-pass well below the ceiling, normalise, convert to 48 kHz and the right container. If the person has no ffmpeg, say so; do not install it.
3. Put files in the package folder (`public/assets/` for WebGL, the project's `audio/` for Godot) with lowercase names.
4. Run `check`. A failing file is reported by name with how many dB over the limit it is. Lower the low-pass cutoff and try again.
5. Before saying the sound is done, run `check --session-audio` so the whole playthrough is measured, including sounds that are generated at run time.

## Behaviour rules

- No sound-only information: every cue also has a visual.
- Keep volume moderate. Loud effects on a TV plus eight players is a wall of sound. Cap simultaneous sounds (`mpstudio skill technique-picker techniques/voice-limit.md`).
- Sounds that play at once must stay under full scale (1) together. A speaker cannot play more: the browser cuts the rest off, the cut makes high-frequency sound, and `check --session-audio` refuses the game although every file passes. Send all sound through one master gain and turn that down, or put a compressor after it.
- Small pitch variation only (`sound-variation`): raising pitch moves content upward.
- Voices: format, loading and lowering the music under them are in `references/processing.md`, "Voice-over".
- Music is one file per scene, loaded before it starts. Start audio after the first screen is shown.
- Respect `pause`: stop or duck music on pause, resume on resume.

## Stack notes

- WebGL: an `AudioContext` can start `suspended` on a phone, and no one touches the screen on a mat: call `ctx.resume()` before the first sound (again on the first step does no harm). Decode with `fetch` of `MotionPad.assets.url(path)` then `AudioContext.decodeAudioData`. Oscillators and other generated sound are measured only by `--session-audio`; prefer files. See `mpstudio skill webgl-game assets.md`.
- Godot: files are imported into the `.pck` (WAV, Ogg, or MP3 there; the targets still apply to the loudness and the ceiling); prepared files only; no generated audio, no bus effects as a fix, and leave playback settings alone; import WAV as PCM at 48 kHz (another rate passes the per-file measurement and fails the session one, a lossy import adds content above the ceiling: `mpstudio skill godot-game gotchas.md`) (`mpstudio skill godot-game audio-in-godot.md`).

## When a file fails

| Message | Fix |
|---|---|
| high-frequency content N dB vs baseline | lower the low-pass cutoff or pick a duller sound; repeat until `check` passes |
| high-frequency content over the absolute threshold | the file is nearly silent in the main body; normalise it, or trim it |
| cannot decode | wrong container or codec; convert to `.m4a` (AAC) or `.wav` (PCM) |
| session sound N | a sound made at run time: replace it with a file, or filter it. If every sound passes by itself, the mix is too loud: turn the master gain down |
| `.wav` larger than a few hundred kilobytes (warning) | convert that file to `.m4a` |

## What not to do

- Do not edit `check` thresholds or skip the measurement.
- Do not hide a failing file by renaming it or moving it outside the package; the file is still part of the game.
- Do not add sound for the purpose of "testing the mat".

## Not in this skill

- other check failures: `mpstudio skill playtest-and-check`
- Godot import settings beyond sound: `mpstudio skill godot-game`
- exporting: `mpstudio skill export-game`
