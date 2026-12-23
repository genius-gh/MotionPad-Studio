// Takes the place of the engine's file of this name (the build copies this folder over the engine's
// files). Derived from Godot Engine's godot.audio.position.worklet.js: Copyright (c) 2014-present
// Godot Engine contributors, (c) 2007-2014 Juan Linietsky, Ariel Manzur, MIT licence, whose text is
// in licenses/godot-engine.txt of the built game.
//
// The engine reports how far each playing sound is once per audio block, about 375 messages a
// second for the music alone. WebKit keeps a small record of every message until a full collection,
// and this game goes many minutes without one, so the page keeps growing meanwhile (README, "Memory
// on an iPhone"). Ten reports a second are plenty for get_playback_position(), which this game does
// not call.
const REPORT_S = 0.1

class GodotPositionReportingProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'reset', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]
  }

  constructor(...args) {
    super(...args)
    this.position = 0
    this.reportAt = 0
  }

  process(inputs, _outputs, parameters) {
    if (parameters.reset[0] > 0) this.position = 0
    const input = inputs[0]
    if (input && input.length > 0) {
      this.position += input[0].length
      if (currentTime >= this.reportAt) {
        this.reportAt = currentTime + REPORT_S
        this.port.postMessage({ type: 'position', data: this.position })
      }
    }
    return true
  }
}

registerProcessor('godot-position-reporting-processor', GodotPositionReportingProcessor)
