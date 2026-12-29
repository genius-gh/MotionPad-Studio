// Starts the Godot engine without inline script, because the package policy allows none.
// `mpstudio build` replaces the marker below with the configuration Godot generated for the export.
(function () {
  'use strict'
  var CONFIG = /*GODOT_CONFIG*/null
  var loading = document.getElementById('loading')
  var note = document.getElementById('note')
  var fill = document.getElementById('fill')

  // Godot sizes its canvas from devicePixelRatio. The game is read from a few metres away, so a
  // finer canvas only costs GPU time: cap the ratio before the engine starts.
  var original = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') || Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio')
  if (original && original.get && original.configurable !== false) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: function () {
        var real = original.get.call(window) || 1
        return Math.max(1, Math.min(real, 2, 1080 / Math.max(1, window.innerHeight)))
      },
    })
  }

  // GDScript writes these values (MP.publish) and window.__probe() reports them to `check`. The
  // game calls MotionPad.ready() itself once its first screen is drawn; the loading cover goes
  // away when the first state other than "loading" arrives. `next` is not there while the game
  // loads: from the first list on, 8 seconds without a change say that the game has stopped.
  var state = { state: 'loading', score: 0, captain: -1 }
  var shown = 'loading'
  Object.defineProperty(state, 'state', {
    enumerable: true,
    get: function () { return shown },
    set: function (value) {
      shown = value
      if (value !== 'loading' && loading) { loading.remove(); loading = null }
    },
  })
  Object.defineProperty(window, '__gameState', { value: state })
  Object.defineProperty(window, '__probe', {
    value: function () { return { state: state.state, score: state.score, captain: state.captain < 0 ? null : state.captain, next: state.next } },
  })

  function fail(error) {
    note.textContent = 'The game could not start'
    console.error(error)
  }

  if (typeof Engine !== 'function') return fail(new Error('index.js did not load'))
  // The export is single-threaded: no cross-origin isolation is needed or available.
  var missing = Engine.getMissingFeatures({ threads: false })
  if (missing.length) return fail(new Error('missing browser features: ' + missing.join(', ')))
  var engine = new Engine(CONFIG)
  engine.startGame({
    onProgress: function (current, total) {
      if (total > 0) fill.style.width = Math.round(100 * current / total) + '%'
    },
  }).then(null, fail)
})()
