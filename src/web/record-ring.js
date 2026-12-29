// What the preview remembers while a person plays: the last seconds of pictures or of sound, in order,
// and never more bytes than were allowed. No DOM, so the worker and the tests use the same.

/**
 * ms: how far back it goes; bytes: the most it holds. An item is { at (ms), size (bytes), ... }. The last
 * one that is older than `ms` stays: a picture is on the screen until the next one comes.
 */
export function createRing({ ms, bytes }) {
  let items = []
  let held = 0
  return {
    add(item) {
      items.push(item)
      held += item.size
      while (items.length > 1 && (held > bytes || items[1].at <= item.at - ms)) held -= items.shift().size
    },
    clear() { items = []; held = 0 },
    get items() { return items },
    get bytes() { return held },
    /** The time of the oldest one, or null. */
    get from() { return items[0]?.at ?? null },
  }
}

export const WAIT_FOR_LAST_MS = 120

/**
 * What a video of `seconds` that ends at `until` (ms) is made of, as encodeVideo (video-encode.js)
 * takes it. pictures: items { at, blob }; sounds: stretches { at, rate, channels }; both by the same clock.
 */
export function cut({ pictures, sounds, until, seconds }) {
  const from = until - seconds * 1000
  const place = (at) => (at - from) / 1000
  return {
    seconds,
    frames: pictures.filter(p => p.at < until).map(({ at, blob }) => ({ at: place(at), picture: blob })),
    sounds: sounds.map(({ at, rate, channels }) => ({ at: place(at), rate, channels })),
  }
}
