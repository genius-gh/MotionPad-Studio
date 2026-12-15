"""Synthesizes every sound of lava-hop offline, deterministically, into project/audio/.

Usage: python3 tools/make_audio.py   (numpy and scipy)
Each sound ends with a zero-phase elliptic low-pass well below the game-sound ceiling, applied
after any saturation, then is written as mono 16-bit PCM at the working rate (a file at any other rate is
resampled while it plays, and the session measurement then fails). The game
only plays these files; nothing is generated at run time. tools/measure_audio.mjs measures the results
with the core's rule (src/core/audio-measure.js).
"""
import pathlib

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
# The game-sound ceiling of the package rules; every filter below is expressed against it.
CEILING = 16000
# Reference pitch the newer sounds are written against (as ratios of it).
PITCH = 220.0
OUT = pathlib.Path(__file__).resolve().parent.parent / "project" / "audio"
LOWPASS = signal.ellip(10, 0.05, 110, 0.8125 * CEILING, btype="low", fs=SR, output="sos")


def t_axis(seconds):
    return np.arange(int(round(seconds * SR))) / SR


def rng(seed):
    return np.random.default_rng(seed)


def band(x, lo, hi, order=4):
    if lo <= 0:
        sos = signal.butter(order, hi, btype="low", fs=SR, output="sos")
    elif hi >= SR / 2:
        sos = signal.butter(order, lo, btype="high", fs=SR, output="sos")
    else:
        sos = signal.butter(order, [lo, hi], btype="band", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def env_ad(n, attack, decay_tau):
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-np.maximum(t - attack, 0) / decay_tau)


def fade(x, fin=0.004, fout=0.02):
    x = x.copy()
    i, o = int(fin * SR), int(fout * SR)
    if i:
        x[:i] *= np.linspace(0, 1, i)
    if o:
        x[-o:] *= np.linspace(1, 0, o)
    return x


def sweep_sine(f0, f1, seconds, curve=3.0):
    t = t_axis(seconds)
    f = f1 + (f0 - f1) * np.exp(-t * curve)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def pluck(freq, seconds, bright=0.35, tau=0.25):
    t = t_axis(seconds)
    x = np.sin(2 * np.pi * freq * t) + bright * np.sin(2 * np.pi * 4 * freq * t) * np.exp(-t / (tau * 0.25))
    x += 0.2 * np.sin(2 * np.pi * 2 * freq * t) * np.exp(-t / (tau * 0.5))
    return x * env_ad(len(t), 0.002, tau)


def soft_saw(freq, t, harmonics=12):
    x = np.zeros_like(t)
    for k in range(1, harmonics + 1):
        if freq * k > 0.5625 * CEILING:
            break
        x += np.sin(2 * np.pi * freq * k * t) / k
    return x


def finish(x, peak_db=-3.0, loop=False):
    if loop:
        # Zero-phase filtering on a circular buffer keeps the loop seam continuous.
        pad = SR
        x = np.concatenate([x[-pad:], x, x[:pad]])
        x = signal.sosfiltfilt(LOWPASS, x)[pad:-pad]
    else:
        x = signal.sosfiltfilt(LOWPASS, np.concatenate([x, np.zeros(SR // 10)]))
        x = fade(x, 0.0, 0.01)
    peak = np.max(np.abs(x))
    if peak > 0:
        x = x / peak * 10 ** (peak_db / 20)
    return x


def write(name, x):
    OUT.mkdir(parents=True, exist_ok=True)
    data = np.round(np.clip(x, -1, 1) * 32767).astype(np.int16)
    wavfile.write(OUT / f"{name}.wav", SR, data)
    print(f"{name}.wav {len(data) / SR:.2f} s, {SR} Hz")


def place(buf, x, at):
    i = int(round(at * SR))
    n = min(len(x), len(buf) - i)
    if n > 0:
        buf[i:i + n] += x[:n]
    return x[n:]


# --- sound effects -------------------------------------------------------------------------

def warn():
    # Played as a warning starts: two rising chirps in the band phone speakers reproduce well,
    # with a hard attack so they cut through the music, then a short crackle.
    r = rng(11)
    n = int(0.62 * SR)
    x = np.zeros(n)
    for i, (f0, f1) in enumerate(((620, 940), (700, 1060))):
        t = t_axis(0.13)
        f = f0 + (f1 - f0) * (t / 0.13) ** 0.7
        tone = np.zeros_like(t)
        phase = 2 * np.pi * np.cumsum(f) / SR
        for k in range(1, 9):
            tone += np.sin(k * phase) / k ** 1.3
        place(x, tone * env_ad(len(t), 0.0015, 0.07), i * 0.15)
    crackle = np.zeros(n)
    for k in range(45):
        at = 0.08 + r.random() * 0.45
        g = band(r.standard_normal(int(0.012 * SR)), 900, 3800, 2) * env_ad(int(0.012 * SR), 0.0005, 0.003)
        place(crackle, g * np.exp(-(at - 0.08) / 0.25), at)
    x = x / np.max(np.abs(x)) + 0.35 * crackle / np.max(np.abs(crackle))
    return finish(fade(x, 0.0, 0.05), -1.5)


def brink():
    # The last 0.3 s of a warning: three fast bright ticks, the cue to be gone now.
    r = rng(17)
    x = np.zeros(int(0.3 * SR))
    for i in range(3):
        t = t_axis(0.06)
        tone = np.sin(2 * np.pi * 1320 * t) + 0.5 * np.sin(2 * np.pi * 2640 * t) + 0.25 * np.sin(2 * np.pi * 3960 * t)
        click = band(r.standard_normal(len(t)), 1500, 6000, 2) * env_ad(len(t), 0.0003, 0.004)
        place(x, (tone * env_ad(len(t), 0.001, 0.02) + 0.6 * click) * (0.8 + 0.1 * i), i * 0.085)
    return finish(x, -2.0)



def hit():
    r = rng(13)
    t = t_axis(0.7)
    n = len(t)
    body = sweep_sine(160, 48, 0.7, curve=14) * env_ad(n, 0.002, 0.16)
    crunch = band(r.standard_normal(n), 250, 2500, 2) * env_ad(n, 0.001, 0.06)
    x = np.tanh(2.6 * (body + 0.7 * crunch))
    ring = soft_saw(110, t, 8) * env_ad(n, 0.004, 0.25) * 0.25
    x = band(x, 0, 6000, 4) + band(ring, 0, 1800, 2)
    return finish(x, -1.5)


def hop():
    # The take-off of a hop: a short rising bounce with a puff of air under it.
    r = rng(31)
    t = t_axis(0.14)
    n = len(t)
    f = PITCH * 1.6 + PITCH * 1.9 * (1 - np.exp(-t * 28))
    phase = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(phase) * env_ad(n, 0.003, 0.05) + 0.3 * np.sin(2 * phase) * env_ad(n, 0.003, 0.025)
    x += 0.15 * band(r.standard_normal(n), 500, 2500, 2) * env_ad(n, 0.004, 0.02)
    return finish(x, -8.0)


def crumble():
    # A slab giving way: a low thump, then stone rattling down.
    r = rng(32)
    t = t_axis(0.55)
    n = len(t)
    thump = sweep_sine(PITCH * 0.55, PITCH * 0.2, 0.55, curve=11) * env_ad(n, 0.003, 0.14)
    crunch = band(r.standard_normal(n), 160, 2600, 2) * env_ad(n, 0.002, 0.07)
    rattle = np.zeros(n)
    for k in range(26):
        at = 0.03 + r.random() * 0.4
        g = band(r.standard_normal(int(0.009 * SR)), 700, 4200, 2) * env_ad(int(0.009 * SR), 0.0004, 0.0025)
        place(rattle, g * np.exp(-at / 0.2), at)
    x = 0.9 * thump + 0.6 * crunch / np.max(np.abs(crunch)) + 0.5 * rattle / max(np.max(np.abs(rattle)), 1e-6)
    return finish(x, -3.0)


def bump():
    # A hop that goes nowhere (the edge, or lava ahead): a soft, short knock.
    r = rng(33)
    t = t_axis(0.13)
    n = len(t)
    x = sweep_sine(PITCH * 0.7, PITCH * 0.32, 0.13, curve=22) * env_ad(n, 0.002, 0.04)
    x += 0.3 * band(r.standard_normal(n), 200, 900, 2) * env_ad(n, 0.001, 0.012)
    return finish(x, -9.0)


def tick():
    t = t_axis(0.16)
    n = len(t)
    x = np.sin(2 * np.pi * 988 * t) * env_ad(n, 0.002, 0.035) + 0.5 * np.sin(2 * np.pi * 494 * t) * env_ad(n, 0.002, 0.05)
    return finish(x, -9.0)


def bonus():
    t = t_axis(0.22)
    n = len(t)
    a = np.sin(2 * np.pi * 1175 * t) * env_ad(n, 0.002, 0.045)
    b = np.zeros(n)
    place(b, np.sin(2 * np.pi * 1568 * t) * env_ad(n, 0.002, 0.06), 0.06)
    return finish(a + b + 0.4 * np.sin(2 * np.pi * 587 * t) * env_ad(n, 0.002, 0.06), -7.0)


def step():
    r = rng(14)
    t = t_axis(0.12)
    n = len(t)
    x = sweep_sine(220, 90, 0.12, curve=40) * env_ad(n, 0.001, 0.03)
    x += 0.25 * band(r.standard_normal(n), 300, 1800, 2) * env_ad(n, 0.0005, 0.01)
    return finish(x, -8.0)


def count():
    t = t_axis(0.35)
    n = len(t)
    x = pluck(784, 0.35, bright=0.25, tau=0.09) + 0.6 * pluck(392, 0.35, bright=0.1, tau=0.12)
    x += 0.5 * sweep_sine(180, 70, 0.35, curve=25) * env_ad(n, 0.002, 0.05)
    return finish(x, -3.0)


def go():
    r = rng(15)
    t = t_axis(0.9)
    n = len(t)
    x = np.zeros(n)
    for f in (587.33, 880.0, 1174.66):
        x += pluck(f, 0.9, bright=0.3, tau=0.3)
    x += 0.8 * sweep_sine(140, 45, 0.9, curve=10) * env_ad(n, 0.002, 0.2)
    x += 0.3 * band(r.standard_normal(n), 400, 4000, 2) * env_ad(n, 0.02, 0.15)
    return finish(x, -2.0)


def clear():
    x = np.zeros(int(0.7 * SR))
    for i, f in enumerate((587.33, 739.99, 880.0)):
        place(x, pluck(f, 0.5, bright=0.3, tau=0.16), i * 0.075)
    return finish(x, -6.0)



def hold():
    t = t_axis(0.08)
    x = np.sin(2 * np.pi * 659 * t) * env_ad(len(t), 0.002, 0.02)
    return finish(x, -10.0)


# --- music ---------------------------------------------------------------------------------

BPM = 112
BEAT = 60 / BPM
BARS = 8
CHORDS = [  # D minor - Bb - C - A, two bars each, root frequencies
    (73.42, [146.83, 174.61, 220.00]),
    (58.27, [116.54, 146.83, 174.61]),
    (65.41, [130.81, 164.81, 196.00]),
    (55.00, [110.00, 138.59, 164.81]),
]
PENTA = [293.66, 349.23, 392.00, 440.00, 523.25, 587.33]


def taiko(r, size=1.0):
    t = t_axis(0.9)
    n = len(t)
    x = sweep_sine(95 * size, 46 * size, 0.9, curve=12) * env_ad(n, 0.002, 0.28)
    x += 0.35 * band(r.standard_normal(n), 120, 1200, 2) * env_ad(n, 0.0008, 0.02)
    return np.tanh(1.8 * x)


def rim(r):
    n = int(0.08 * SR)
    t = np.arange(n) / SR
    x = band(r.standard_normal(n), 900, 3200, 2) * env_ad(n, 0.0005, 0.012)
    return x + 0.5 * np.sin(2 * np.pi * 420 * t) * env_ad(n, 0.0005, 0.02)


def shaker(r):
    n = int(0.06 * SR)
    return band(r.standard_normal(n), 3000, 7500, 2) * env_ad(n, 0.01, 0.015)


def music():
    r = rng(21)
    length = BARS * 4 * BEAT
    n = int(round(length * SR))
    total = np.zeros(n + 2 * SR)
    drums = np.zeros_like(total)
    bass = np.zeros_like(total)
    pad = np.zeros_like(total)
    arp = np.zeros_like(total)
    perc = np.zeros_like(total)
    kick_steps = [0, 3, 6, 8, 11, 14]
    for bar in range(BARS):
        root, chord = CHORDS[(bar // 2) % 4]
        bar_t = bar * 4 * BEAT
        for s in kick_steps:
            place(drums, taiko(r, 1.0 if s in (0, 8) else 1.25) * (1.0 if s in (0, 8) else 0.6), bar_t + s * BEAT / 4)
        if bar % 2 == 1:
            for s in (13, 14, 15):
                place(drums, taiko(r, 1.4) * 0.45, bar_t + s * BEAT / 4)
        for s in (4, 12):
            place(perc, rim(r) * 0.7, bar_t + s * BEAT / 4)
        for s in range(16):
            place(perc, shaker(r) * (0.35 if s % 2 else 0.18), bar_t + s * BEAT / 4)
        # Bass: pulsing eighths on the root.
        for e in range(8):
            t = t_axis(BEAT / 2)
            tone = soft_saw(root, t, 14) * env_ad(len(t), 0.005, 0.18)
            place(bass, tone * (1.0 if e % 2 == 0 else 0.7), bar_t + e * BEAT / 2)
        # Pad: one sustained chord per bar, detuned pair, slow attack.
        t = t_axis(4 * BEAT + 0.6)
        chord_tone = np.zeros(len(t))
        for f in chord:
            chord_tone += soft_saw(f * 0.997, t, 8) + soft_saw(f * 1.003, t, 8)
        swell = np.clip(t / 0.5, 0, 1) * np.clip((4 * BEAT + 0.6 - t) / 0.6, 0, 1)
        place(pad, chord_tone * swell, bar_t)
        # Arpeggio from the second half of the loop.
        if bar >= 4:
            pattern = [0, 2, 4, 2, 5, 4, 2, 1]
            for s in range(8):
                f = PENTA[pattern[(s + bar) % 8]]
                place(arp, pluck(f, 0.4, bright=0.2, tau=0.12) * (0.8 if s % 2 == 0 else 0.5), bar_t + s * BEAT / 2 + BEAT / 4)
    bass = band(bass, 0, 900, 2)
    pad = band(pad, 0, 1400, 2)
    mix = 0.95 * drums + 0.5 * bass / np.max(np.abs(bass)) + 0.22 * pad / np.max(np.abs(pad)) + 0.16 * arp + 0.3 * perc
    # Wrap the tails past the loop end onto its start so the loop has no seam.
    loop = mix[:n].copy()
    loop[:len(mix) - n] += mix[n:]
    loop = np.tanh(1.2 * loop / np.max(np.abs(loop)))
    return finish(loop, -1.5, loop=True)


SOUNDS = {
    "warn": warn, "brink": brink, "crumble": crumble, "hit": hit, "tick": tick, "bonus": bonus, "step": step,
    "count": count, "go": go, "clear": clear, "hold": hold, "hop": hop, "bump": bump, "music": music,
}

if __name__ == "__main__":
    import sys
    # Optional names: synthesise only those sounds (the rest keep their files byte for byte).
    for name, make in SOUNDS.items():
        if len(sys.argv) < 2 or name in sys.argv[1:]:
            write(name, make())
