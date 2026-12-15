// The music loop's timing, shared by the synthesiser (tools/synth.mjs) and the player.
// The file holds one bar before and one bar after the loop, rendered from the same bars, so the
// loop window is exactly one period wherever the decoder puts the start of the file.
export const BPM = 100
export const BEATS_PER_BAR = 4
export const LOOP_BARS = 20
export const BAR_SEC = (60 / BPM) * BEATS_PER_BAR
export const MUSIC_LOOP = Object.freeze({ start: BAR_SEC, end: BAR_SEC * (LOOP_BARS + 1) })
export const MUSIC_FILE_SEC = BAR_SEC * (LOOP_BARS + 2)
