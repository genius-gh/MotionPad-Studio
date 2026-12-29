// Starts the Godot engine without inline script (the host's CSP allows none), draws the loading
// screen, tells MotionPad the game is ready once the title screen is drawn, and exposes
// window.__probe() for the headless playtest. Styles are set through the CSSOM, which the CSP's
// style-src does not govern.
(function () {
  'use strict'
  var CONFIG = /*GODOT_CONFIG*/null
  var doc = document

  // The game is read from 2-3 m away: past 2 device pixels per CSS pixel, or past the 1080 rows
  // the game is laid out for, a finer canvas only costs GPU time. Godot sizes its canvas from
  // devicePixelRatio, so the cap goes there.
  var dprSource = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') || Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio')
  if (dprSource && dprSource.get && dprSource.configurable !== false) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: function () {
        var real = dprSource.get.call(window) || 1
        return Math.max(1, Math.min(real, 2, 1080 / Math.max(1, window.innerHeight)))
      },
    })
  }

  function css(el, styles) {
    for (var k in styles) el.style[k] = styles[k]
    return el
  }
  function div(parent, styles) {
    var el = css(doc.createElement('div'), styles)
    parent.appendChild(el)
    return el
  }
  // Web Animations on transform and opacity keep running on the compositor while the engine
  // holds the main thread, so the loading screen never looks frozen.
  function animate(el, frames, options) {
    return el.animate ? el.animate(frames, options) : null
  }

  // The loading screen speaks the game's language: the host's (MotionPad.language), else the
  // browser's, read the way the game's menu module reads it (MatMenu.pick_lang).
  var WORDS = {
    'zh-TW': { tag: 'zh-Hant', title: '熔岩跳格', download: '下載中', compile: '編譯中', start: '啟動引擎', warm: '準備中', fail: '無法啟動遊戲', font: '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif' },
    'zh-Hans': { tag: 'zh-Hans', title: '熔岩跳格', download: '下载中', compile: '编译中', start: '启动引擎', warm: '准备中', fail: '无法启动游戏', font: '"PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif' },
    en: { tag: 'en', title: 'Lava Hop', download: 'Downloading', compile: 'Compiling', start: 'Starting the engine', warm: 'Getting ready', fail: 'The game could not start', font: 'system-ui, "Segoe UI", Roboto, sans-serif' },
    ja: { tag: 'ja', title: 'ようがんジャンプ', download: 'ダウンロード中', compile: 'コンパイル中', start: 'エンジンを起動中', warm: '準備中', fail: 'ゲームを起動できません', font: '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif' },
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

  css(doc.documentElement, { height: '100%', background: '#0d0605' })
  css(doc.body, { margin: '0', height: '100%', overflow: 'hidden', background: '#0d0605', touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none' })
  css(doc.getElementById('canvas'), { display: 'block', outline: 'none' })

  var loader = div(doc.body, {
    position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    background: 'radial-gradient(ellipse at 50% 60%, #3a1408 0%, #150806 55%, #0d0605 100%)', zIndex: '1', overflow: 'hidden',
    fontFamily: words.font, color: '#ffe9cf',
  })
  for (var i = 0; i < 14; i++) {
    var ember = div(loader, {
      position: 'absolute', left: (4 + ((i * 37) % 92)) + '%', bottom: '-2vh', width: '1.1vh', height: '1.1vh', borderRadius: '50%',
      background: '#ffb347', boxShadow: '0 0 1.2vh #ff6a1a', opacity: '0',
    })
    animate(ember, [
      { transform: 'translateY(0) scale(1)', opacity: 0 },
      { opacity: 0.9, offset: 0.15 },
      { transform: 'translateY(-' + (55 + (i * 13) % 40) + 'vh) scale(0.4)', opacity: 0 },
    ], { duration: 2600 + (i * 290) % 1700, delay: (i * 410) % 2600, iterations: Infinity, easing: 'ease-out' })
  }
  var title = div(loader, { fontWeight: '900', letterSpacing: '0.08em', color: '#ff9e1f', textShadow: '0 0.06em 0 #8c0f00, 0 0 0.25em #ff5a1a', position: 'relative', whiteSpace: 'nowrap' })
  animate(title, [{ transform: 'translateY(0)' }, { transform: 'translateY(-1.2vh)' }, { transform: 'translateY(0)' }], { duration: 2200, iterations: Infinity, easing: 'ease-in-out' })
  var track = div(loader, { width: 'min(60vw, 900px)', height: 'max(14px, 2.2vh)', marginTop: '6vh', borderRadius: '999px', background: '#2a120b', boxShadow: 'inset 0 0 0 2px #5a2410', overflow: 'hidden', position: 'relative' })
  var bar = div(track, { position: 'absolute', inset: '0', borderRadius: '999px', background: 'linear-gradient(90deg, #ff3d00, #ff9a1f, #ffd35a)', boxShadow: '0 0 18px #ff6a1a', transformOrigin: '0 50%', transform: 'scaleX(0)' })
  var shine = div(track, { position: 'absolute', top: '0', bottom: '0', left: '0', width: '30%', background: 'linear-gradient(90deg, transparent, rgba(255,240,200,0.55), transparent)' })
  animate(shine, [{ transform: 'translateX(-100%)' }, { transform: 'translateX(340%)' }], { duration: 1300, iterations: Infinity, easing: 'ease-in-out' })
  var note = div(loader, { marginTop: '2.5vh', fontSize: 'max(16px, 3.2vh)', opacity: '0.8', letterSpacing: '0.1em' })

  // The bar is split into the phases a phone actually spends time in. Download moves with the
  // bytes; the phases without a progress signal ease toward their end so the bar keeps moving.
  var PHASES = {
    download: { from: 0, to: 0.45 },
    compile: { from: 0.45, to: 0.7, ease: 6000 },
    start: { from: 0.7, to: 0.9, ease: 4000 },
    warm: { from: 0.9, to: 0.99, ease: 1500 },
  }
  var phase = 'download'
  var failed = false
  // A title in full-width characters is set smaller when it has more of them, so it fits the width.
  function showWords() {
    doc.documentElement.lang = words.tag
    doc.title = words.title
    loader.style.fontFamily = words.font
    var units = 0
    for (var i = 0; i < words.title.length; i++) units += words.title.charCodeAt(i) > 0x2e80 ? 1.08 : 0.62
    title.style.fontSize = 'min(14vw, 22vh, ' + (88 / units).toFixed(2) + 'vw)'
    title.textContent = words.title
    note.textContent = failed ? words.fail : words[phase]
  }
  showWords()
  // Play sends its language with its first message to the page, which can arrive after this ran.
  if (mp && typeof mp.on === 'function') {
    mp.on('languagechange', function (e) {
      words = WORDS[pickLang(e.language)]
      if (loader.isConnected) showWords()
    })
  }
  var shownProgress = 0
  var barAnim = null
  window.__lavaPhases = { at: {} }
  function setBar(p, ms) {
    p = Math.max(shownProgress, Math.min(1, p))
    if (barAnim) barAnim.cancel()
    barAnim = animate(bar, [{ transform: 'scaleX(' + shownProgress + ')' }, { transform: 'scaleX(' + p + ')' }], { duration: ms, fill: 'forwards', easing: ms > 400 ? 'cubic-bezier(0.2, 0.7, 0.3, 1)' : 'linear' })
    if (!barAnim) bar.style.transform = 'scaleX(' + p + ')'
    shownProgress = p
  }
  function enter(name) {
    if (!PHASES[name] || PHASES[name].from < PHASES[phase].from) return
    phase = name
    window.__lavaPhases.at[name] = Math.round(performance.now())
    note.textContent = words[name]
    setBar(PHASES[name].from, 150)
    if (PHASES[name].ease) setBar(PHASES[name].from + (PHASES[name].to - PHASES[name].from) * 0.92, PHASES[name].ease)
  }
  window.__lavaPhases.at.download = Math.round(performance.now())

  function fail(error) {
    failed = true
    note.textContent = words.fail
    bar.style.background = '#7a2a1a'
    console.error(error)
  }

  // GDScript writes the game state here through JavaScriptBridge; the first state other than
  // "loading" is written after the title screen has been drawn. For scripted playtests: `danger`
  // lists the cracking slabs as "x,y;x,y", `pos` each player's slab and mode as "x,y:mode", `left`
  // the seconds left in the round, `captain` the seat that runs the menus (-1 until someone steps) and `marker` 1 while the crown shows, `size` the board's width in slabs. `phase` drives the loading screen.
  // In a demonstration `state` also counts the hops ("play/12").
  // `next` and `shown` are lists as JSON text, for the simulated players of `mpstudio playtest --play`.
  var shown = { state: 'loading', score: 0, lives: 0, players: 1, captain: -1, marker: 0, level: 1, size: 0, danger: '', pos: '', left: 0, phase: '', next: '[]', shown: '[]' }
  var readySent = false
  var state = {}
  Object.keys(shown).forEach(function (key) {
    Object.defineProperty(state, key, {
      enumerable: true,
      get: function () { return shown[key] },
      set: function (value) {
        shown[key] = value
        if (key === 'phase') enter(value)
        if (key === 'state' && !readySent && value !== 'loading') {
          readySent = true
          window.__lavaPhases.at.ready = Math.round(performance.now())
          setBar(1, 120)
          var out = animate(loader, [{ opacity: 1 }, { opacity: 0 }], { duration: 380, delay: 120, easing: 'ease-out', fill: 'forwards' })
          if (out) out.onfinish = function () { loader.remove() }
          else loader.remove()
          if (window.MotionPad) window.MotionPad.ready()
        }
      },
    })
  })
  Object.defineProperty(window, '__lavaState', { value: state })
  // While it loads a demonstration names no steps at all, or the time would count against it.
  var showsItself = !!mp && mp.attract === true
  Object.defineProperty(window, '__probe', {
    value: function () { return { state: shown.state, score: shown.score, lives: shown.lives, players: shown.players, captain: shown.captain, marker: shown.marker, level: shown.level, size: shown.size, danger: shown.danger, pos: shown.pos, left: shown.left, next: showsItself && shown.state === 'loading' ? undefined : shown.next, shown: shown.shown } },
  })

  if (typeof Engine !== 'function') return fail(new Error('index.js did not load'))
  var missing = Engine.getMissingFeatures({ threads: false })
  if (missing.length) return fail(new Error('missing browser features: ' + missing.join(', ')))
  var exe = CONFIG.executable
  var pack = CONFIG.mainPack || exe + '.pck'
  var engine = new Engine(Object.assign({}, CONFIG, {
    onProgress: function (current, total) {
      if (phase !== 'download' || !(current > 0 && total > 0)) return
      setBar(PHASES.download.to * Math.min(1, current / total), 120)
      // The wasm compiles while it streams in; once every byte is here only the compile is left.
      if (current >= total) enter('compile')
    },
  }))
  // What Engine.startGame does, in steps, so the loading screen can show each one and paint
  // before the engine's start-up holds the main thread.
  Promise.all([engine.init(exe), engine.preloadFile(pack, pack)]).then(function () {
    enter('start')
    return new Promise(function (resolve) { requestAnimationFrame(function () { requestAnimationFrame(resolve) }) })
  }).then(function () {
    return engine.start({ args: ['--main-pack', pack] })
  }).then(null, fail)
})()
