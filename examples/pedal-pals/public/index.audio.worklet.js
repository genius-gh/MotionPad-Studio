// Takes the place of the engine's file of this name, as index.audio.position.worklet.js does and for
// the same reason: the engine's own answers every audio block with a message. This one adds up what
// it has played and says so every fourth block. It holds only what a single-threaded export without
// a microphone uses. Derived from Godot Engine's godot.audio.worklet.js: Copyright (c) 2014-present
// Godot Engine contributors, (c) 2007-2014 Juan Linietsky, Ariel Manzur, MIT licence, whose text is
// in licenses/godot-engine.txt of the built game.
const BLOCKS_A_MESSAGE = 4

class GodotProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.running = true
    this.ring = null // interleaved samples the engine has mixed and this has not played yet
    this.from = 0
    this.left = 0
    this.played = 0
    this.port.onmessage = ({ data: { cmd, data } }) => {
      if (cmd === 'start_nothreads') {
        this.ring = data[0]
        this.left = this.ring.length
      } else if (cmd === 'chunk') {
        const at = (this.from + this.left) % this.ring.length
        const first = data.subarray(0, this.ring.length - at)
        this.ring.set(first, at)
        this.ring.set(data.subarray(first.length), 0)
        this.left += data.length
      } else if (cmd === 'stop') this.running = false
    }
  }

  process(_inputs, outputs) {
    if (!this.running) return false
    const output = outputs[0]
    if (!this.ring || !output || output.length === 0) return true
    const size = output.length * output[0].length
    if (this.left < size) return true
    for (let i = 0; i < size; i++) output[i % output.length][Math.floor(i / output.length)] = this.ring[(this.from + i) % this.ring.length]
    this.from = (this.from + size) % this.ring.length
    this.left -= size
    this.played += size
    if (this.played >= size * BLOCKS_A_MESSAGE) {
      this.port.postMessage({ cmd: 'read', data: this.played })
      this.played = 0
    }
    return true
  }
}

registerProcessor('godot-processor', GodotProcessor)
