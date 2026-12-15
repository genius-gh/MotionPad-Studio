"""Makes every sound of the game, offline, into project/audio/ as 16-bit mono WAV at the full working rate.

Usage: python3 tools/make_audio.py        (needs numpy and scipy; ffmpeg is used to measure loudness)

Nothing is made while the game runs: the game only plays these files. Effects peak at -3 dBFS,
music is set to -16 LUFS integrated with a true peak under -1.5 dB. Every voice is low-passed far
under the ceiling the package rule sets (tools/measure_audio.mjs checks the result with the
Studio's own rule). The files stay at the full working rate: a file at half that rate is resampled
by the engine and the browser, which adds its own content near the ceiling. Everything is seeded: the
same script gives the same files.
"""
import pathlib
import re
import subprocess
import wave

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "project" / "audio"
SR = 48000
CEILING = 16000
PEAK_DB = -3.0
MUSIC_LUFS = -16.0
MUSIC_TRUE_PEAK = -1.5


def t_axis(seconds):
    return np.arange(int(seconds * SR)) / SR


def env_perc(n, attack=0.004, decay=0.1):
    t = np.arange(n) / SR
    a = np.minimum(1.0, t / max(attack, 1e-4))
    return a * np.exp(-t / max(decay, 1e-4))


def adsr(n, a=0.01, d=0.05, s=0.7, r=0.08):
    t = np.arange(n) / SR
    e = np.ones(n)
    e = np.where(t < a, t / a, e)
    e = np.where((t >= a) & (t < a + d), 1.0 - (1.0 - s) * (t - a) / d, e)
    e = np.where(t >= a + d, s, e)
    tail = n / SR - r
    e = np.where(t > tail, e * np.clip((n / SR - t) / r, 0, 1), e)
    return e


def lowpass(x, hz, order=4):
    sos = signal.butter(order, hz / (SR / 2), btype="low", output="sos")
    return signal.sosfilt(sos, x)


def highpass(x, hz, order=2):
    sos = signal.butter(order, hz / (SR / 2), btype="high", output="sos")
    return signal.sosfilt(sos, x)


def tone(freq, seconds, shape="sine", env=None, glide_to=None):
    t = t_axis(seconds)
    f = freq if glide_to is None else np.linspace(freq, glide_to, len(t))
    phase = 2 * np.pi * np.cumsum(np.broadcast_to(f, t.shape)) / SR
    if shape == "sine":
        x = np.sin(phase)
    elif shape == "tri":
        x = 2 / np.pi * np.arcsin(np.sin(phase))
    elif shape == "soft":
        x = np.sin(phase) + 0.25 * np.sin(2 * phase) + 0.08 * np.sin(3 * phase)
    else:
        raise ValueError(shape)
    return x * (env if env is not None else 1.0)


def noise(seconds, rng):
    return rng.standard_normal(int(seconds * SR))


def to_peak(x, db=PEAK_DB):
    x = x - np.mean(x)
    return x / max(np.max(np.abs(x)), 1e-9) * 10 ** (db / 20)


def fade_edges(x, ms=4):
    n = int(ms * SR / 1000)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-n:] *= np.linspace(1, 0, n)
    return x


def place(buf, x, at):
    i = int(at * SR)
    j = min(len(buf), i + len(x))
    if j > i:
        buf[i:j] += x[: j - i]


def wrap_place(buf, x, at):
    """Adds x into a looping buffer: what runs past the end continues at the start."""
    i = int(at * SR) % len(buf)
    for k in range(0, len(x), len(buf)):
        part = x[k : k + len(buf)]
        idx = (i + np.arange(len(part))) % len(buf)
        np.add.at(buf, idx, part)


# ---------------------------------------------------------------- effects

def fx_pedal(freq):
    n = int(0.13 * SR)
    x = tone(freq, 0.13, "soft", env_perc(n, 0.003, 0.035))
    x += 0.4 * tone(freq * 2.01, 0.13, "sine", env_perc(n, 0.002, 0.015))
    return lowpass(x, 3500)


def fx_lane(rng):
    n = int(0.26 * SR)
    x = lowpass(highpass(noise(0.26, rng), 300), 1700)
    sweep = np.sin(np.pi * np.linspace(0, 1, n)) ** 2
    return x * sweep


def fx_zip():
    n = int(0.55 * SR)
    t = np.linspace(0, 1, n)
    x = tone(300, 0.55, "tri", None, 1150) * np.sin(np.pi * t) ** 0.7
    x += 0.5 * tone(450, 0.55, "sine", None, 1700) * np.sin(np.pi * t) ** 1.2
    return lowpass(x, 5000)


def fx_puddle():
    n = int(0.42 * SR)
    t = t_axis(0.42)
    wob = 1 + 0.08 * np.sin(2 * np.pi * 14 * t)
    x = tone(520, 0.42, "soft", env_perc(n, 0.005, 0.16), 140) * wob
    return lowpass(x, 3000)


def fx_bubble():
    out = np.zeros(int(0.4 * SR))
    for at, f in ((0.0, 520), (0.11, 780)):
        n = int(0.22 * SR)
        place(out, tone(f, 0.22, "sine", env_perc(n, 0.004, 0.07), f * 1.25), at)
    return lowpass(out, 4000)


def fx_pop(rng):
    n = int(0.2 * SR)
    x = lowpass(noise(0.2, rng), 2500) * env_perc(n, 0.001, 0.025)
    x += 0.9 * tone(420, 0.2, "sine", env_perc(n, 0.002, 0.05), 160)
    return x


def chime(freqs, gap, length=0.45):
    out = np.zeros(int((gap * len(freqs) + length) * SR))
    for i, f in enumerate(freqs):
        n = int(length * SR)
        x = tone(f, length, "soft", env_perc(n, 0.004, 0.18)) + 0.3 * tone(f * 2, length, "sine", env_perc(n, 0.004, 0.08))
        place(out, x, i * gap)
    return lowpass(out, 4500)


def fx_count():
    n = int(0.2 * SR)
    return lowpass(tone(440, 0.2, "soft", adsr(n, 0.005, 0.03, 0.8, 0.06)), 3500)


def fx_go():
    n = int(0.55 * SR)
    x = tone(880, 0.55, "soft", adsr(n, 0.005, 0.05, 0.7, 0.2)) + 0.4 * tone(1320, 0.55, "sine", adsr(n, 0.005, 0.05, 0.5, 0.2))
    return lowpass(x, 5000)


def fx_choose():
    n = int(0.07 * SR)
    return lowpass(tone(620, 0.07, "soft", env_perc(n, 0.002, 0.02)), 3500)


def fx_fanfare():
    notes = [(0.0, 523.25, 0.18), (0.2, 659.25, 0.18), (0.4, 783.99, 0.18), (0.6, 1046.5, 0.7), (0.6, 659.25, 0.7), (0.6, 783.99, 0.7)]
    out = np.zeros(int(1.6 * SR))
    for at, f, d in notes:
        n = int(d * SR)
        place(out, tone(f, d, "soft", adsr(n, 0.01, 0.05, 0.75, 0.1)) * 0.5, at)
    return lowpass(out, 4500)


def fx_thud(rng):
    n = int(0.25 * SR)
    return lowpass(tone(150, 0.25, "sine", env_perc(n, 0.002, 0.07), 70), 800)


def effects():
    rng = np.random.default_rng(7)
    return {
        "pedal_l": fx_pedal(262),
        "pedal_r": fx_pedal(330),
        "lane": fx_lane(rng),
        "zip": fx_zip(),
        "puddle": fx_puddle(),
        "bubble": fx_bubble(),
        "pop": fx_pop(rng),
        "lap": chime([523.25, 659.25], 0.14),
        "final": chime([523.25, 659.25, 783.99], 0.13),
        "finish": chime([523.25, 659.25, 783.99, 1046.5], 0.11, 0.6),
        "count": fx_count(),
        "go": fx_go(),
        "choose": fx_choose(),
        "confirm": chime([587.33, 880.0], 0.08, 0.3),
        "fanfare": fx_fanfare(),
        "thud": fx_thud(rng),
    }


# ---------------------------------------------------------------- music

def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def kick(rng):
    n = int(0.22 * SR)
    return tone(110, 0.22, "sine", env_perc(n, 0.002, 0.07), 48)


def shaker(rng):
    n = int(0.07 * SR)
    return lowpass(highpass(noise(0.07, rng), 3000), 8000) * env_perc(n, 0.002, 0.018)


def song(name, bpm, bars, scale, prog, melody_seed, lead, bass_octave=36, swing=0.0):
    """prog: root offsets (semitones from the key) per bar; scale: semitone steps of the melody."""
    rng = np.random.default_rng(melody_seed)
    beat = 60.0 / bpm
    length = bars * 4 * beat
    buf = np.zeros(int(length * SR))
    key = 60
    for bar in range(bars):
        root = prog[bar % len(prog)]
        at0 = bar * 4 * beat
        # bass: root and fifth, on the beat and the off-beat
        for k, (dt, deg) in enumerate([(0, 0), (1.5, 7), (2, 0), (3.5, 7)]):
            n = int(beat * 0.9 * SR)
            wrap_place(buf, 0.55 * tone(midi(bass_octave + key % 12 + root + deg), beat * 0.9, "tri", adsr(n, 0.01, 0.05, 0.7, 0.1)), at0 + dt * beat)
        # chord pad
        for deg in (0, 4 if name != "dunes" else 3, 7):
            n = int(4 * beat * SR)
            wrap_place(buf, 0.16 * tone(midi(key + root + deg), 4 * beat, "sine", adsr(n, 0.2, 0.1, 0.8, 0.5)), at0)
        # melody: eighth notes, a few rests
        step = 0
        for eighth in range(8):
            if rng.random() < 0.28:
                continue
            deg = scale[rng.integers(0, len(scale))]
            oct_up = 12 if rng.random() < 0.3 else 0
            at = at0 + eighth * beat / 2 + (swing * beat / 2 if eighth % 2 else 0)
            dur = beat * (0.5 if rng.random() < 0.7 else 1.0)
            n = int(dur * SR)
            f = midi(key + 12 + root + deg + oct_up)
            shape, decay = lead
            x = tone(f, dur, shape, env_perc(n, 0.006, decay)) * 0.34
            wrap_place(buf, lowpass(x, 5200), at)
        # percussion
        for b in range(4):
            if b % 2 == 0:
                wrap_place(buf, 0.9 * kick(rng), at0 + b * beat)
            wrap_place(buf, 0.28 * shaker(rng), at0 + (b + 0.5) * beat)
    return buf


def true_peak_db(x):
    up = signal.resample_poly(x, 4, 1)
    return 20 * np.log10(max(np.max(np.abs(up)), 1e-9))


def lufs(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    m = re.search(r"Integrated loudness:\s+I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m.group(1)) if m else None


def write_wav(path, x):
    x = np.clip(x, -1.0, 1.0)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def master_music(x, path):
    """Sets a loop to -16 LUFS: gain from the measured loudness, a soft limiter for the peaks."""
    x = x - np.mean(x)
    x = x / np.max(np.abs(x)) * 0.5
    for _ in range(6):
        write_wav(path, x)
        now = lufs(path)
        gain = 10 ** ((MUSIC_LUFS - now) / 20)
        x = np.tanh(x * gain * 0.9 / 0.9) if gain * np.max(np.abs(x)) > 0.8 else x * gain
        if abs(now - MUSIC_LUFS) < 0.15:
            break
    x = lowpass(x, 0.55 * CEILING, 6)
    while true_peak_db(x) > MUSIC_TRUE_PEAK:
        x = x * 0.97
    write_wav(path, x)
    return lufs(path), true_peak_db(x)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, x in effects().items():
        x = fade_edges(to_peak(x))
        write_wav(OUT / f"{name}.wav", x)
        print(f"{name}.wav  {len(x) / SR:.2f} s")
    songs = {
        "music_menu": song("menu", 92, 8, [0, 2, 4, 7, 9], [0, 9, 5, 7], 3, ("soft", 0.22), swing=0.15),
        "music_meadow": song("meadow", 124, 12, [0, 2, 4, 7, 9], [0, 7, 9, 5], 11, ("tri", 0.16)),
        "music_dunes": song("dunes", 112, 12, [0, 1, 4, 5, 7, 8, 11], [0, 5, 0, 7], 23, ("soft", 0.2)),
        "music_frost": song("frost", 104, 12, [0, 2, 4, 6, 7, 9, 11], [0, 4, 2, 7], 31, ("sine", 0.34)),
    }
    for name, buf in songs.items():
        path = OUT / f"{name}.wav"
        loud, peak = master_music(buf, path)
        print(f"{name}.wav  {len(buf) / SR:.1f} s  {loud:.1f} LUFS  true peak {peak:.1f} dB")


if __name__ == "__main__":
    main()
