// Starts the Godot engine without inline script, because the package policy allows none.
// `mpstudio build` replaces the marker below with the configuration Godot generated for the export.
(function () {
  'use strict'
  var CONFIG = /*GODOT_CONFIG*/null
  var loading = document.getElementById('loading')
  var note = document.getElementById('note')
  var fill = document.getElementById('fill')

  // The loading cover speaks the game's language: the host's (MotionPad.language), else the
  // browser's, read the way the game's menu module reads it (MatMenu.pick_lang).
  var WORDS = {
    'zh-TW': { tag: 'zh-Hant', title: '踏踏小車隊', loading: '載入中', fail: '遊戲無法啟動' },
    'zh-Hans': { tag: 'zh-Hans', title: '踏踏小车队', loading: '加载中', fail: '游戏无法启动' },
    en: { tag: 'en', title: 'Pedal Pals', loading: 'Loading', fail: 'The game could not start' },
    ja: { tag: 'ja', title: 'ふみふみカート隊', loading: '読み込み中', fail: 'ゲームを起動できません' },
  }
  function pickLang(tag) {
    if (typeof tag !== 'string') return 'en'
    var parts = tag.toLowerCase().replace(/_/g, '-').split('-')
    if (parts[0] === 'ja') return 'ja'
    if (parts[0] !== 'zh') return 'en'
    var script = parts.length > 1 && parts[1].length === 4 ? parts[1] : ''
    if (script === 'hant') return 'zh-TW'
    if (script === 'hans') return 'zh-Hans'
    var region = parts[script ? 2 : 1] || ''
    return region === 'tw' || region === 'hk' || region === 'mo' ? 'zh-TW' : 'zh-Hans'
  }
  var mp = window.MotionPad
  var words = WORDS[pickLang((mp && mp.language) || navigator.language)]
  var failed = false
  function showWords() {
    document.documentElement.lang = words.tag
    document.title = words.title
    note.textContent = failed ? words.fail : words.loading
  }
  showWords()
  // Play sends its language with its first message to the page, which can arrive after this ran.
  if (mp && typeof mp.on === 'function') {
    mp.on('languagechange', function (e) {
      words = WORDS[pickLang(e.language)]
      showWords()
    })
  }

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
  // away when the first state other than "loading" arrives.
  // next and shown are lists as JSON text, for the simulated players of `mpstudio playtest --play`.
  var state = { state: 'loading', strokes: 0, track: '', choice: 0, time: 0, next: '[]', shown: '[]' }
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
  // A demonstration is judged by the state and a score, which the game reports only there; while it
  // loads it names no steps at all, or the time would count against it.
  var showsItself = !!window.MotionPad && window.MotionPad.attract === true
  Object.defineProperty(window, '__probe', {
    value: function () {
      var value = { state: state.state, strokes: state.strokes, track: state.track, choice: state.choice, time: state.time, next: state.next, shown: state.shown }
      if (!showsItself) return value
      value.score = state.score || 0
      if (state.state === 'loading') delete value.next
      return value
    },
  })

  function fail(error) {
    failed = true
    note.textContent = words.fail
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
