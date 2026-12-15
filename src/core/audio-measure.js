// The game-audio rule (nothing above the ceiling, 60 dB under the baseline), measured on decoded PCM. measureAudio must stay
// self-contained (no imports, no outer names): check.js sends its source text into the headless
// page and runs it there on the decoded samples.

export const AUDIO_PARAMS = Object.freeze({
  sampleRate: 48000,
  fftSize: 8192,
  hop: 4096,
  ceilingHz: 16000,
  // Bin numbers of the 8192-point transform at 48 kHz, inclusive; the sliding window is a number
  // of bins wide and moves one bin at a time.
  baselineLowBin: 18,
  baselineHighBin: 341,
  windowBins: 68,
  limitDb: -60,
  // Used instead of the ratio when the baseline band is silent: mean bin power, normalised so a
  // full-scale sine peaks at 0.25.
  silentAbsolutePower: 1e-12,
})

/**
 * channels: arrays of samples (Float32Array or number[]) at params.sampleRate.
 * Averages the Hann-windowed power spectrum over all frames (channels add in power), takes the
 * mean bin power from baselineLowBin to baselineHighBin as the baseline, slides a windowBins-wide
 * window one bin at a time from ceilingHz to Nyquist and keeps the loudest window.
 * Returns { ok, ratioDb, baseline, worstHz, frames }.
 */
export function measureAudio(channels, params) {
  const N = params.fftSize
  const hop = params.hop
  const bins = N / 2 + 1
  const binHz = params.sampleRate / N
  const length = channels.reduce((m, c) => Math.max(m, c.length), 0)
  // A clip shorter than one frame is windowed over its own length, then zero-padded: a
  // full-length window would cut it off mid-signal and the cut alone would read as high-frequency.
  const span = length > 0 && length < N ? length : N
  const win = new Float64Array(N)
  let winSum = 0
  for (let i = 0; i < span; i++) { win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / span); winSum += win[i] }
  const norm = winSum > 0 ? 1 / (winSum * winSum) : 0

  const levels = Math.log2(N)
  const rev = new Uint32Array(N)
  for (let i = 0; i < N; i++) {
    let r = 0
    for (let b = 0; b < levels; b++) r |= ((i >>> b) & 1) << (levels - 1 - b)
    rev[i] = r
  }
  const cos = new Float64Array(N / 2)
  const sin = new Float64Array(N / 2)
  for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = -Math.sin((2 * Math.PI * i) / N) }
  const re = new Float64Array(N)
  const im = new Float64Array(N)

  const power = new Float64Array(bins)
  let frames = 0
  // Whole frames every hop, plus one ending at the last sample so the tail is always measured.
  const starts = [0]
  if (length > N) {
    for (let s = hop; s + N <= length; s += hop) starts.push(s)
    if (starts.at(-1) + N < length) starts.push(length - N)
  }
  for (const start of starts) {
    for (const ch of channels) {
      for (let i = 0; i < N; i++) {
        const s = start + i < ch.length ? ch[start + i] : 0
        re[rev[i]] = s * win[i]
        im[rev[i]] = 0
      }
      for (let size = 2; size <= N; size *= 2) {
        const half = size / 2
        const step = N / size
        for (let i = 0; i < N; i += size) {
          for (let j = 0; j < half; j++) {
            const k = j * step
            const a = i + j
            const b = a + half
            const tr = re[b] * cos[k] - im[b] * sin[k]
            const ti = re[b] * sin[k] + im[b] * cos[k]
            re[b] = re[a] - tr
            im[b] = im[a] - ti
            re[a] += tr
            im[a] += ti
          }
        }
      }
      for (let k = 0; k < bins; k++) power[k] += (re[k] * re[k] + im[k] * im[k]) * norm
    }
    frames++
  }
  for (let k = 0; k < bins; k++) power[k] /= frames

  const lo = params.baselineLowBin
  const hi = params.baselineHighBin
  let baseline = 0
  for (let k = lo; k <= hi; k++) baseline += power[k]
  baseline /= hi - lo + 1

  const width = params.windowBins
  const first = Math.ceil(params.ceilingHz / binHz)
  let worst = 0
  let worstAt = first
  for (let s = first; s + width <= bins; s++) {
    let sum = 0
    for (let k = s; k < s + width; k++) sum += power[k]
    if (sum / width > worst) { worst = sum / width; worstAt = s }
  }
  const worstHz = (worstAt + width / 2) * binHz
  if (baseline === 0) {
    return { ok: worst < params.silentAbsolutePower, ratioDb: null, baseline, worstHz, frames }
  }
  const ratioDb = worst === 0 ? -Infinity : 10 * Math.log10(worst / baseline)
  return { ok: ratioDb < params.limitDb, ratioDb, baseline, worstHz, frames }
}
