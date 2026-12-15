# Sound in Godot packages

The package's sound rules apply to Godot too (`game-audio`): no high-frequency sound, measured. Godot adds these constraints.

1. **Prepared files only.** Import processed files as engine resources: `.wav` for effects, and `.wav`, `.ogg`, or `.mp3` for longer music (Godot does not import `.m4a`). The files are processed and measured before import (`game-audio`); the Ogg limit in `game-audio` is about files served to the browser, not about files inside the `.pck`. Do not synthesize sound at run time: no `AudioStreamGenerator`, no building an `AudioStreamWAV` from arrays, no oscillator nodes. Their content cannot be measured per file, so the whole-session measurement is the only safety net; a kit may add its own checks for this, but do not rely on one.
2. **Leave playback settings alone.** Do not change the default playback type or the web sample-playback settings, and do not rely on a bus effect (a low-pass or limiter on the master bus) to make the sound pass. Fix the files, not the bus.
3. **Import as PCM, at 48 kHz.** A WAV written at another sample rate passes the per-file measurement and fails the session measurement, and Godot's default lossy import (`compress/mode=2`) adds content above the ceiling (`gotchas.md`). Keep `compress/mode=0` and 48 kHz for every WAV.
4. **Measuring before import.** `check` sees the `.pck` as one opaque file, so the per-file measurement does not reach sounds inside it. Measure the processed files in a scratch folder before importing them (`mpstudio skill game-audio processing.md`, "Measuring files before import"); the kit also ships `tools/measure_audio.mjs` for the files in `project/audio/`.
5. **The session is measured too.** Files are measured before they enter the `.pck`. Because the sound inside a `.pck` cannot be read back from the package, `check --session-audio` also records the whole session output in the browser and measures that.

Everything else is ordinary Godot:

```gdscript
# audio_use.gd
extends Node

@export var step: AudioStream
@onready var _player: AudioStreamPlayer = $Step

func play_step() -> void:
	_player.stream = step
	_player.pitch_scale = randf_range(0.97, 1.03)
	_player.play()
```

- Use `max_polyphony` on a player for overlapping effects (`mpstudio skill technique-picker techniques/voice-limit.md`).
- Keep pitch jitter small (`sound-variation`): speeding a sample up raises everything in it.
- The web build starts audio after the first user gesture on some browsers; a mat step counts through the runtime, but if a platform delays audio until a touch, do not make the game depend on the first sound being heard.
- Music is large: use one stream per scene, not many short loops, keep it compressed (`.ogg` or `.mp3` import), and load it while a title screen shows.
