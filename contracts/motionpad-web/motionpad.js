/*
 * MotionPad reference runtime: window.MotionPad, apiVersion 1.
 * One classic script with no dependencies. The host injects it before the game's document
 * starts; the same file runs in the Studio preview (keyboard mode) and in a compatible host app
 * (host mode). Mat layouts (who owns which cell) follow the contract proposal, part A.
 */
(function () {
  'use strict'
  var W = typeof window !== 'undefined' ? window : globalThis
  if (W.MotionPad) return

  var perf = W.performance
  var TYPES = ['down', 'up', 'status', 'pause', 'resume', 'languagechange', 'captainchange']
  var STATES = ['needsPermission', 'noPermission', 'off', 'listening', 'muted']
  var SOURCES = ['mat', 'demo', 'keyboard']
  var MENU_REPEAT_MS = 200
  var SYNC_BURST = 5
  var SYNC_BURST_WAIT_MS = 500
  var SYNC_EVERY_MS = 5000
  var MAX_MESSAGE = 4096
  // The same subset of BCP 47 as the manifest's `languages`.
  var LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/
  var STORAGE_KEY = /^[A-Za-z0-9_.-]{1,64}$/
  var STORAGE_VALUE_BYTES = 65536
  // A value's JSON text travels as a string inside the result: a host that escapes every
  // non-ASCII character as \uXXXX writes at most 3 characters per UTF-8 byte.
  var MAX_STORAGE_MESSAGE = 4 * STORAGE_VALUE_BYTES + MAX_MESSAGE
  var STORAGE_TIMEOUT_MS = 10000
  var STORAGE_ERRORS = ['QuotaExceeded', 'InvalidKey', 'InvalidValue', 'Unavailable', 'Failed']

  function now() { return perf.now() }

  // Transport. Android injects __mpHost through addWebMessageListener; iOS has a script message
  // handler of the same name. Neither present: Studio preview or headless playtest.
  var android = W.__mpHost && typeof W.__mpHost.postMessage === 'function' ? W.__mpHost : null
  var handlers = W.webkit && W.webkit.messageHandlers
  var ios = !android && handlers && handlers.__mpHost && typeof handlers.__mpHost.postMessage === 'function' ? handlers.__mpHost : null
  var hosted = !!(android || ios)

  var listeners = { down: [], up: [], status: [], pause: [], resume: [], languagechange: [], captainchange: [] }
  var source = hosted ? 'mat' : 'keyboard'
  var route = 'game'
  var paused = false
  var language = null
  var captain = null
  var configured = false
  var storageOn = false
  var seq = 0
  var readySent = false
  var held = {}
  var lastDown = {}

  // The layout in play. A host edge names a physical cell only; the runtime adds whose it is.
  var layoutId = 'full'
  var playerList = Object.freeze([])
  var cellOwner = {}
  var keyCells = []

  function isInt(v, min, max) {
    return typeof v === 'number' && Math.floor(v) === v && v >= min && v <= max
  }

  // layout: { id, groups: [{ cells: { <position name>: <cell> } }] }; seats: the groups that are
  // taken, in player order (seats[player] is that player's group, which never changes). Returns null for anything malformed.
  function buildLayout(layout, seats) {
    if (!layout || typeof layout !== 'object' || typeof layout.id !== 'string' || layout.id.length < 1 || layout.id.length > 32) return null
    var groups = layout.groups
    if (!Array.isArray(groups) || groups.length < 1 || groups.length > 8) return null
    if (!Array.isArray(seats) || seats.length < 1 || seats.length > groups.length) return null
    var owner = {}
    var taken = {}
    var list = []
    var keys = []
    for (var p = 0; p < seats.length; p++) {
      if (!isInt(seats[p], 0, groups.length - 1) || taken[seats[p]]) return null
      taken[seats[p]] = true
    }
    var seen = {}
    for (var g = 0; g < groups.length; g++) {
      var cells = groups[g] && groups[g].cells
      if (!cells || typeof cells !== 'object' || Array.isArray(cells)) return null
      var names = Object.keys(cells)
      if (names.length < 1 || names.length > 8) return null
      var player = seats.indexOf(g)
      var mine = []
      var byName = {}
      for (var n = 0; n < names.length; n++) {
        var cell = cells[names[n]]
        if (names[n].length > 16 || !isInt(cell, 1, 9) || cell === 5 || seen[cell]) return null
        seen[cell] = true
        if (player >= 0) {
          owner[cell] = { player: player, key: names[n] }
          byName[names[n]] = cell
          mine.push(cell)
        }
      }
      if (player >= 0) {
        list[player] = Object.freeze({ player: player, group: g, cells: Object.freeze(mine) })
        keys[player] = byName
      }
    }
    return { id: layout.id, list: Object.freeze(list), owner: owner, keys: keys }
  }

  // The captain is an index into the player list. A new list that names no captain of its own must
  // not hand the old index to someone else: it is kept only for the same seat of the same layout.
  function useLayout(built) {
    var before = captain === null || built.id !== layoutId ? null : playerList[captain]
    layoutId = built.id
    playerList = built.list
    cellOwner = built.owner
    keyCells = built.keys
    if (before === null || !isLeader(captain) || playerList[captain].group !== before.group) captain = null
  }

  // One player has nobody to lead, so no index is a captain then.
  function isLeader(v) {
    return playerList.length > 1 && isInt(v, 0, playerList.length - 1)
  }

  // null clears the captain; anything that names no player leaves it as it is.
  function readCaptain(value) {
    if (value === null || isLeader(value)) captain = value
  }

  var FULL = { id: 'full', groups: [{ cells: { 1: 1, 2: 2, 3: 3, 4: 4, 6: 6, 7: 7, 8: 8, 9: 9 } }] }
  useLayout(buildLayout(FULL, [0]))
  // A host that knows the layout before the page starts sets __mpBoot ahead of this script, so
  // the game's first line already reads the right MotionPad.layout, MotionPad.players,
  // MotionPad.captain and MotionPad.language. No event for a boot value: no listener can exist yet.
  var boot = W.__mpBoot
  if (boot && typeof boot === 'object') {
    var booted = buildLayout(boot.layout, boot.seats)
    if (booted) useLayout(booted)
    readCaptain(boot.captain)
    if (typeof boot.language === 'string' && LANGUAGE_TAG.test(boot.language)) language = boot.language
  }
  var sensorOn = !hosted && !!boot && typeof boot === 'object' && boot.sensor === true
  // The game shows itself with nobody on the mat (motionpad-attract.js steps): nothing of it is
  // saved, and nothing that a player saved is shown.
  var attract = !!boot && typeof boot === 'object' && boot.attract === true
  // A preview that keeps saved data on this computer names a path of the game's own origin; the
  // runtime posts each storage request there. A host app has its transport and never uses this.
  var storageUrl = hosted || attract || !boot || typeof boot !== 'object' ? null : storagePath(boot.storage)
  if (storageUrl !== null) storageOn = true
  if (attract) {
    blankOut('localStorage')
    blankOut('sessionStorage')
  }

  // The real one is never read here: in some frames merely reading it throws. A browser that does
  // not let it be replaced keeps its own, and the game starts all the same.
  function blankOut(name) {
    try {
      Object.defineProperty(W, name, { value: blankStorage(), enumerable: true, configurable: true })
    } catch (error) { /* as above */ }
  }

  // What a page expects of a Storage, kept in memory: the methods, and every key as a property too.
  function blankStorage() {
    var data = new Map()
    var members = {
      get length() { return data.size },
      key: function (n) {
        var name = Array.from(data.keys())[n >>> 0]
        return name === undefined ? null : name
      },
      getItem: function (key) { return data.has(String(key)) ? data.get(String(key)) : null },
      setItem: function (key, value) { data.set(String(key), String(value)) },
      removeItem: function (key) { data.delete(String(key)) },
      clear: function () { data.clear() },
    }
    return new Proxy(Object.create(members), {
      get: function (target, key) { return key in target ? target[key] : data.get(key) },
      set: function (target, key, value) {
        if (!(key in target)) data.set(key, String(value))
        return true
      },
      has: function (target, key) { return key in target || data.has(key) },
      deleteProperty: function (target, key) { data.delete(key); return true },
      ownKeys: function () { return Array.from(data.keys()) },
      getOwnPropertyDescriptor: function (target, key) {
        return data.has(key) ? { value: data.get(key), writable: true, enumerable: true, configurable: true } : undefined
      },
    })
  }

  function storagePath(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    var path = value.url
    if (typeof path !== 'string' || !/^\/[A-Za-z0-9_-][A-Za-z0-9_.\/-]{0,199}$/.test(path) || /\/\/|\/\.{1,2}(\/|$)/.test(path)) return null
    try {
      var url = new W.URL(path, W.location.href)
      return url.origin === new W.URL(W.location.href).origin ? url.href : null
    } catch (error) {
      return null
    }
  }

  function report(error) {
    if (typeof W.reportError === 'function') W.reportError(error)
    else W.setTimeout(function () { throw error }, 0)
  }

  function send(message) {
    var text = JSON.stringify(message)
    try {
      if (android) android.postMessage(text)
      else if (ios) ios.postMessage(text)
      else if (message.t !== 'sync' && W.console) W.console.debug('[MotionPad → host] ' + text)
    } catch (error) {
      report(error)
    }
  }

  function emit(type, event) {
    var list = listeners[type].slice()
    for (var i = 0; i < list.length; i++) {
      try { list[i](event) } catch (error) { report(error) }
    }
  }

  // A cell nobody owns (a shared cell, or the cells of an empty seat) still reaches the game,
  // with player and key null.
  function edge(kind, cell, strength, t) {
    if (paused) return
    var who = cellOwner[cell]
    var player = who ? who.player : null
    var name = who ? who.key : null
    if (kind === 'down') {
      if (held[cell]) return
      if (route === 'menu' && lastDown[cell] !== undefined && t - lastDown[cell] < MENU_REPEAT_MS) return
      held[cell] = true
      lastDown[cell] = t
      emit('down', Object.freeze({ type: 'down', player: player, key: name, cell: cell, strength: strength, t: t, seq: ++seq }))
    } else {
      if (!held[cell]) return
      held[cell] = false
      emit('up', Object.freeze({ type: 'up', player: player, key: name, cell: cell, t: t, seq: ++seq }))
    }
  }

  function releaseAll() {
    var t = now()
    for (var cell = 1; cell <= 9; cell++) {
      if (held[cell]) {
        var who = cellOwner[cell]
        held[cell] = false
        emit('up', Object.freeze({ type: 'up', player: who ? who.player : null, key: who ? who.key : null, cell: cell, t: t, seq: ++seq }))
      }
    }
  }

  // Clock mapping: offset = now − hostTimeUs/1000, from the sync/clock round trip with the
  // shortest round-trip time since start or the last resume. Keyboard mode has no host clock:
  // hostTimeUs delivered through __mpDeliver is page time already.
  var offset = hosted ? null : 0
  var bestRtt = null
  var syncN = 0
  var pending = {}
  var burstLeft = 0
  var burstN = 0
  var burstTimer = null

  function sendSync() {
    var n = ++syncN
    var t1 = now()
    pending[n] = t1
    delete pending[n - 32]
    send({ t: 'sync', n: n, now: t1 })
    return n
  }

  function burstStep() {
    burstTimer = null
    if (burstLeft <= 0) return
    burstLeft--
    burstN = sendSync()
    burstTimer = W.setTimeout(burstStep, SYNC_BURST_WAIT_MS)
  }

  function startBurst() {
    if (!hosted) return
    bestRtt = null
    pending = {}
    if (burstTimer !== null) W.clearTimeout(burstTimer)
    burstLeft = SYNC_BURST
    burstStep()
  }

  function onClock(n, hostTimeUs) {
    var t1 = pending[n]
    if (t1 === undefined) return
    delete pending[n]
    var t2 = now()
    var rtt = t2 - t1
    if (bestRtt === null || rtt <= bestRtt) {
      bestRtt = rtt
      offset = (t1 + t2) / 2 - hostTimeUs / 1000
    }
    if (n === burstN && burstTimer !== null) {
      W.clearTimeout(burstTimer)
      burstStep()
    }
  }

  // The host's display language, as the host spells it. A config that brings the first value
  // fires the event too: the game may already have read null before the config arrived.
  function setLanguage(value) {
    if (typeof value !== 'string' || !LANGUAGE_TAG.test(value) || value === language) return
    language = value
    emit('languagechange', Object.freeze({ type: 'languagechange', language: value }))
  }

  function captainChanged(before) {
    if (captain !== before) emit('captainchange', Object.freeze({ type: 'captainchange', player: captain }))
  }

  function pageTime(hostTimeUs) {
    return offset === null ? now() : hostTimeUs / 1000 + offset
  }

  function onHostMessage(text) {
    if (typeof text !== 'string' || text.length > MAX_STORAGE_MESSAGE) return
    var m
    try { m = JSON.parse(text) } catch (error) { return }
    if (m === null || typeof m !== 'object' || Array.isArray(m)) return
    if (m.t !== 'storageResult' && text.length > MAX_MESSAGE) return
    switch (m.t) {
      case 'config':
        if (SOURCES.indexOf(m.source) < 0 || typeof m.host !== 'string' || m.host.length > 200) return
        var built = m.layout === undefined ? null : buildLayout(m.layout, m.seats)
        if (m.layout !== undefined && !built) return
        if (built || m.source !== source) releaseAll()
        var led = captain
        if (built) useLayout(built)
        readCaptain(m.captain)
        source = m.source
        // The first config is part of the start: the captain it brings where none was named yet is
        // not a change. One that differs from __mpBoot's is, as the game may have read the old one.
        var starting = !configured && led === null
        configured = true
        if (!starting) captainChanged(led)
        setLanguage(m.language)
        // Only a host with a transport answers a config; keyboard mode has storage only from the preview's boot.
        if (hosted && !attract && typeof m.storage === 'boolean') storageOn = m.storage
        return
      case 'language':
        setLanguage(m.language)
        return
      case 'captain':
        var previous = captain
        readCaptain(m.player)
        captainChanged(previous)
        return
      case 'edge':
        if ((m.kind !== 'down' && m.kind !== 'up') || !isInt(m.cell, 1, 9) ||
            typeof m.strength !== 'number' || !(m.strength >= 0 && m.strength <= 1) ||
            !isInt(m.hostTimeUs, 0, Number.MAX_SAFE_INTEGER)) return
        edge(m.kind, m.cell, m.strength, pageTime(m.hostTimeUs))
        return
      case 'clock':
        if (!isInt(m.n, 1, Number.MAX_SAFE_INTEGER) || !isInt(m.hostTimeUs, 0, Number.MAX_SAFE_INTEGER)) return
        onClock(m.n, m.hostTimeUs)
        return
      case 'status':
        if (STATES.indexOf(m.state) < 0) return
        emit('status', Object.freeze({ type: 'status', state: m.state }))
        return
      case 'pause':
        if (paused) return
        releaseAll()
        paused = true
        emit('pause', Object.freeze({ type: 'pause' }))
        return
      case 'resume':
        if (!paused) return
        paused = false
        startBurst()
        emit('resume', Object.freeze({ type: 'resume' }))
        return
      case 'storageResult':
        onStorageResult(m)
        return
    }
  }

  Object.defineProperty(W, '__mpDeliver', {
    value: function (text) { onHostMessage(text) },
    enumerable: false, writable: false, configurable: false,
  })
  if (android) android.onmessage = function (event) { onHostMessage(event && event.data) }

  // Keyboard mode: Q W E / A S D / Z X C and the numeric keypad are the physical cells; which
  // player a cell belongs to comes from the layout.
  var KEYS = {
    KeyQ: 1, KeyW: 2, KeyE: 3, KeyA: 4, KeyS: 5, KeyD: 6, KeyZ: 7, KeyX: 8, KeyC: 9,
    Numpad7: 1, Numpad8: 2, Numpad9: 3, Numpad4: 4, Numpad5: 5, Numpad6: 6, Numpad1: 7, Numpad2: 8, Numpad3: 9,
  }
  var keysDown = {}
  var cellKeys = {}

  if (!hosted && typeof W.addEventListener === 'function') {
    W.addEventListener('keydown', function (e) {
      var cell = KEYS[e.code]
      if (!cell || e.repeat || e.ctrlKey || e.metaKey || e.altKey || keysDown[e.code]) return
      keysDown[e.code] = true
      cellKeys[cell] = (cellKeys[cell] || 0) + 1
      if (cellKeys[cell] === 1) edge('down', cell, 1, now())
    }, true)
    W.addEventListener('keyup', function (e) {
      var cell = KEYS[e.code]
      if (!cell || !keysDown[e.code]) return
      delete keysDown[e.code]
      cellKeys[cell]--
      if (cellKeys[cell] === 0) edge('up', cell, 0, now())
    }, true)
    W.addEventListener('blur', function () {
      keysDown = {}
      cellKeys = {}
      releaseAll()
    })
  }

  // Preview with a phone as the input source: the preview server relays the phone's steps as
  // server-sent events. Their time is this machine's clock, so no round trip is needed. Never
  // reached inside a host app: a host sets no `sensor` and `hosted` is true there.
  if (sensorOn && typeof W.EventSource === 'function') {
    var origin = typeof perf.timeOrigin === 'number' ? perf.timeOrigin : null
    var dropRemote = function () {
      keysDown = {}
      cellKeys = {}
      releaseAll()
    }
    var remote = new W.EventSource('/__motionpad/sensor')
    remote.onmessage = function (e) {
      var text = e && e.data
      if (typeof text !== 'string' || text.length > MAX_MESSAGE) return
      var m
      try { m = JSON.parse(text) } catch (error) { return }
      if (m === null || typeof m !== 'object' || Array.isArray(m)) return
      if (m.t === 'sensor') {
        if (m.state !== 'connected') dropRemote()
        return
      }
      if (m.t !== 'edge' || (m.kind !== 'down' && m.kind !== 'up') || !isInt(m.cell, 1, 9) ||
          typeof m.strength !== 'number' || !(m.strength >= 0 && m.strength <= 1) ||
          !isInt(m.tUs, 0, Number.MAX_SAFE_INTEGER)) return
      // A step cannot have happened after it arrived; a phone clock that runs ahead is cut here.
      var t = origin === null ? now() : Math.min(now(), m.tUs / 1000 - origin)
      edge(m.kind, m.cell, m.strength, t)
    }
    remote.onerror = dropRemote
  }

  // Assets: paths are package paths, resolved relative to the entry page.
  var PATH = /^[a-z0-9_-][a-z0-9_.\/-]*$/
  var manifestLoad = null
  var groupLoads = {}
  var groupData = {}

  function assetUrl(path) {
    if (typeof path !== 'string' || !PATH.test(path) || /(^|\/)\.{1,2}(\/|$)|\/\//.test(path) || path.slice(-1) === '/') {
      throw new TypeError('MotionPad.assets.url: not a package path: ' + path)
    }
    return new W.URL(path, W.location.href).href
  }

  function fetchManifest() {
    if (!manifestLoad) {
      manifestLoad = W.fetch(assetUrl('manifest.json')).then(function (r) {
        if (!r.ok) throw new Error('MotionPad.assets: manifest.json ' + r.status)
        return r.json()
      })
      manifestLoad.catch(function () { manifestLoad = null })
    }
    return manifestLoad
  }

  function loadGroup(group, onProgress) {
    if (groupLoads[group]) return groupLoads[group]
    var progress = function (value) {
      if (typeof onProgress !== 'function') return
      try { onProgress(value) } catch (error) { report(error) }
    }
    var promise = fetchManifest().then(function (manifest) {
      var groups = manifest && manifest.assets && manifest.assets.groups
      var paths = groups && Object.prototype.hasOwnProperty.call(groups, group) ? groups[group] : null
      if (!Array.isArray(paths)) throw new Error('MotionPad.assets.load: no group ' + group)
      var sizes = {}
      var files = Array.isArray(manifest.files) ? manifest.files : []
      for (var i = 0; i < files.length; i++) sizes[files[i].path] = files[i].size
      var total = 0
      for (var j = 0; j < paths.length; j++) total += sizes[paths[j]] || 0
      var done = 0
      var count = 0
      var data = {}
      progress(0)
      var chain = Promise.resolve()
      paths.forEach(function (path) {
        chain = chain.then(function () {
          return W.fetch(assetUrl(path)).then(function (r) {
            if (!r.ok) throw new Error('MotionPad.assets.load: ' + path + ' ' + r.status)
            return r.arrayBuffer()
          }).then(function (buffer) {
            data[path] = buffer
            done += sizes[path] || 0
            count++
            progress(total > 0 ? done / total : count / paths.length)
          })
        })
      })
      return chain.then(function () {
        groupData[group] = data
        progress(1)
      })
    })
    groupLoads[group] = promise
    promise.catch(function () { if (groupLoads[group] === promise) delete groupLoads[group] })
    return promise
  }

  function releaseGroup(group) {
    delete groupLoads[group]
    delete groupData[group]
  }

  // Saved data, kept by the host per game on this device. Requests are checked here before
  // anything is sent; the host enforces the per-game totals and answers QuotaExceeded.
  var storageN = 0
  var storageWaiting = {}

  function storageError(name, message) {
    var error = new Error('MotionPad.storage: ' + message)
    error.name = name
    return error
  }

  // JSON.stringify drops or nulls what it cannot represent; a value is accepted only if its
  // JSON text reads back as the same data.
  function plainData(value, stack) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
    if (typeof value === 'number') return isFinite(value)
    if (typeof value !== 'object' || stack.indexOf(value) >= 0) return false
    var isArray = Array.isArray(value)
    if (!isArray && Object.prototype.toString.call(value) !== '[object Object]') return false
    if (typeof value.toJSON === 'function') return false
    stack.push(value)
    var names = isArray ? null : Object.keys(value)
    var n = isArray ? value.length : names.length
    for (var i = 0; i < n; i++) {
      if (isArray && !(i in value)) return false
      if (!plainData(isArray ? value[i] : value[names[i]], stack)) return false
    }
    stack.pop()
    return true
  }

  function utf8Bytes(text) {
    var bytes = 0
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i)
      if (c < 0x80) bytes += 1
      else if (c < 0x800) bytes += 2
      else if (c >= 0xd800 && c <= 0xdbff) { bytes += 4; i++ }
      else bytes += 3
    }
    return bytes
  }

  function storageRequest(op, key, value, hasValue) {
    return new Promise(function (resolve, reject) {
      if (key !== undefined && (typeof key !== 'string' || !STORAGE_KEY.test(key))) {
        return reject(storageError('InvalidKey', 'a key is 1-64 of A-Z a-z 0-9 _ . -'))
      }
      var json
      if (hasValue) {
        var ok = false
        try { ok = plainData(value, []) } catch (error) { ok = false }
        json = ok ? JSON.stringify(value) : null
        if (typeof json !== 'string' || utf8Bytes(json) > STORAGE_VALUE_BYTES) {
          return reject(storageError('InvalidValue', 'a value is JSON data of at most 64 KiB'))
        }
      }
      if (!storageOn) return reject(storageError('Unavailable', 'this host keeps no saved data'))
      var id = ++storageN
      var message = { t: 'storage', id: id, op: op }
      if (key !== undefined) message.key = key
      if (hasValue) message.value = json
      storageWaiting[id] = {
        op: op, resolve: resolve, reject: reject,
        timer: W.setTimeout(function () {
          delete storageWaiting[id]
          reject(storageError('Failed', 'no answer from the host'))
        }, STORAGE_TIMEOUT_MS),
      }
      if (storageUrl !== null) postStorage(id, message)
      else send(message)
    })
  }

  // The answer to a posted request is read exactly like a host's storageResult; anything else,
  // a network error or an HTTP error status is Failed.
  function postStorage(id, message) {
    var failed = { t: 'storageResult', id: id, ok: false, error: 'Failed' }
    var request
    try {
      request = W.fetch(storageUrl, {
        method: 'POST', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message),
      })
    } catch (error) {
      request = Promise.reject(error)
    }
    Promise.resolve(request).then(function (r) {
      if (!r || r.ok !== true) return failed
      return r.text().then(function (text) {
        if (typeof text !== 'string' || text.length > MAX_STORAGE_MESSAGE) return failed
        var m = JSON.parse(text)
        if (m === null || typeof m !== 'object' || Array.isArray(m) || m.t !== 'storageResult' || m.id !== id) return failed
        return m
      })
    }).then(null, function () { return failed }).then(onStorageResult)
  }

  function onStorageResult(m) {
    if (!isInt(m.id, 1, Number.MAX_SAFE_INTEGER) || !Object.prototype.hasOwnProperty.call(storageWaiting, m.id)) return
    var waiting = storageWaiting[m.id]
    delete storageWaiting[m.id]
    W.clearTimeout(waiting.timer)
    if (m.ok !== true) {
      var name = STORAGE_ERRORS.indexOf(m.error) >= 0 ? m.error : 'Failed'
      return waiting.reject(storageError(name, 'the host answered ' + name))
    }
    if (waiting.op === 'get') {
      if (m.value === undefined) return waiting.resolve(undefined)
      var value
      try { value = JSON.parse(m.value) } catch (error) { value = undefined }
      if (typeof m.value !== 'string' || value === undefined) return waiting.reject(storageError('Failed', 'the host answered a value that is not JSON text'))
      return waiting.resolve(value)
    }
    if (waiting.op === 'keys') {
      var keys = m.keys
      var valid = Array.isArray(keys)
      for (var i = 0; valid && i < keys.length; i++) valid = typeof keys[i] === 'string' && STORAGE_KEY.test(keys[i])
      if (!valid) return waiting.reject(storageError('Failed', 'the host answered keys that are not a list of keys'))
      return waiting.resolve(keys.slice())
    }
    waiting.resolve(undefined)
  }

  var storage = {
    get: function (key) { return storageRequest('get', key === undefined ? null : key) },
    set: function (key, value) { return storageRequest('set', key === undefined ? null : key, value, true) },
    remove: function (key) { return storageRequest('remove', key === undefined ? null : key) },
    keys: function () { return storageRequest('keys') },
    clear: function () { return storageRequest('clear') },
  }
  Object.defineProperty(storage, 'available', { get: function () { return storageOn }, enumerable: true })
  Object.freeze(storage)

  var api = {
    apiVersion: 1,
    runtimeVersion: '1.5.0',
    attract: attract,
    on: function (type, fn) {
      if (TYPES.indexOf(type) < 0) throw new TypeError('MotionPad.on: unknown event ' + type)
      if (typeof fn !== 'function') throw new TypeError('MotionPad.on: listener is not a function')
      if (listeners[type].indexOf(fn) < 0) listeners[type].push(fn)
    },
    off: function (type, fn) {
      if (TYPES.indexOf(type) < 0) return
      var i = listeners[type].indexOf(fn)
      if (i >= 0) listeners[type].splice(i, 1)
    },
    // isHeld(cell) for a physical cell; isHeld(positionName, player) for a player's own cell.
    isHeld: function (where, player) {
      if (typeof where === 'string') {
        var who = player === undefined ? 0 : player
        if (!isInt(who, 0, keyCells.length - 1)) return false
        var mine = keyCells[who]
        var cell = mine && Object.prototype.hasOwnProperty.call(mine, where) ? mine[where] : undefined
        return cell !== undefined && held[cell] === true
      }
      return isInt(where, 1, 9) && held[where] === true
    },
    now: now,
    setRoute: function (value) {
      if (value !== 'game' && value !== 'menu') throw new TypeError('MotionPad.setRoute: "game" or "menu"')
      route = value
      send({ t: 'route', route: value })
    },
    ready: function () {
      if (readySent) return
      readySent = true
      send({ t: 'ready' })
    },
    exit: function () { send({ t: 'exit' }) },
    assets: Object.freeze({ url: assetUrl, load: loadGroup, release: releaseGroup }),
    storage: storage,
  }
  Object.defineProperty(api, 'source', { get: function () { return source }, enumerable: true })
  Object.defineProperty(api, 'layout', { get: function () { return layoutId }, enumerable: true })
  Object.defineProperty(api, 'players', { get: function () { return playerList }, enumerable: true })
  Object.defineProperty(api, 'captain', { get: function () { return captain }, enumerable: true })
  Object.defineProperty(api, 'language', { get: function () { return language }, enumerable: true })
  Object.freeze(api)
  Object.defineProperty(W, 'MotionPad', { value: api, enumerable: true, writable: false, configurable: false })

  // For motionpad-attract.js, which has to know whether the game still loads or shows a menu. No game reads it.
  if (attract) {
    Object.defineProperty(W, '__mpAttractGame', {
      value: Object.freeze({ get ready() { return readySent }, get route() { return route } }),
      enumerable: false, writable: false, configurable: false,
    })
  }

  // Android gives the host a reply channel only after the page has posted once, so the first
  // sync goes out now rather than waiting for the game.
  if (hosted) {
    startBurst()
    W.setInterval(sendSync, SYNC_EVERY_MS)
  }
})()
