extends SceneTree
## Scene test, run headless after the rules (game.json build.tests): the real scene is given a new
## language the way the host's languagechange reaches it (MP.language_changed), on the title, on
## the track choice and in the race, while playing and while the host has paused the game. On the
## next frame every word the HUD lists is in the new language and drawn by its fonts, and every
## font the words were drawn with before is still loaded: the canvas keeps the glyphs it was given
## until it is drawn again, and the glyphs of a freed font show as blocks. A test of its own
## because it needs the scene tree, its autoloads and its frames, which the suites in run.gd do not.

const D := preload("res://test/driver.gd")


class Errors extends Logger:
	var lines: Array[String] = []
	var lock := Mutex.new()

	func _log_error(function: String, _file: String, _line: int, code: String, rationale: String, _editor_notify: bool, _error_type: int, _script_backtraces: Array[ScriptBacktrace]) -> void:
		lock.lock()
		lines.append("%s: %s %s" % [function, code, rationale])
		lock.unlock()

	func _log_message(_message: String, _error: bool) -> void:
		pass


var checks := 0
var failures := 0
var errors := Errors.new()
var game: Node
## The MP autoload: its name is not known to a script that runs before the autoloads exist.
var mp: Node
var clock := 0.0
## Every font the HUD's words were drawn with, held weakly so that the test keeps none alive.
var drawn_with: Array[WeakRef] = []


func _initialize() -> void:
	OS.add_logger(errors)
	# A step that waits for something that never comes would keep Godot, and the build, running.
	create_timer(120.0).timeout.connect(func() -> void:
		print("FAIL the scene test did not finish in 120 s")
		quit(1))
	_run()


func _check(ok: bool, what: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		print("FAIL ", what)


func _run() -> void:
	game = (load("res://main.tscn") as PackedScene).instantiate()
	root.add_child(game)
	# The root joins the tree after _initialize, and the scene's _ready runs then.
	await _frames(1)
	mp = root.get_node("MP")
	# Headless Godot has no pixels to read the painted pictures back from; a blank texture stands in
	# so that the scene runs. Nothing here looks at pixels.
	game.art.texture = ImageTexture.create_from_image(Image.create(8, 8, false, Image.FORMAT_RGBA8))
	await _frames(2)
	_check(game.flow.state == Flow.S.TITLE, "the game opens on the title")

	await _switch("ja")
	await _switch("zh-Hans")
	await _switch("zh-TW")

	for seat in 4:
		_play([D.ev(clock + 0.05, seat, "left"), D.ev(clock + 0.15, seat, "left", "up")], 0.3)
	_play([], Flow.SELECT_GRACE + 0.2)
	_check(game.flow.state == Flow.S.SELECT, "every seat stepping goes on to the track choice")
	await _switch("ja")
	await _pause()
	await _switch("zh-TW")
	await _switch("zh-Hans")
	await _switch("en")
	await _resume()
	await _switch("ja")

	_play([D.ev(clock + 0.05, 0, "right"), D.ev(clock + 0.1, 0, "left")], 0.3)
	_check(game.flow.state == Flow.S.GRID, "the captain's chord confirms the track")
	var pedal: Array = []
	for seat in 4:
		pedal.append(D.pedal(seat, clock + 0.1, clock + 20.0, 1.6))
	var script := D.merged(pedal)
	_play(script, 12.0)
	_check(game.flow.state == Flow.S.RACE, "the warm-up and the countdown lead to the race")
	await _pause()
	await _switch("zh-TW")
	await _switch("en")
	await _switch("ja")
	await _resume()
	await _switch("zh-Hans")

	OS.remove_logger(errors)
	game.free()
	await process_frame
	print("pedal-pals language scene: %d checks, %d failed" % [checks, failures])
	quit(1 if failures > 0 else 0)


## Steps the rules `seconds` on, feeding `script`, then lets the scene catch up the way a frame does.
func _play(script: Array, seconds: float) -> void:
	var typed: Array[Dictionary] = []
	typed.assign(script)
	D.play(game.flow, typed, seconds, clock)
	clock += seconds
	game._process(0.0)


func _pause() -> void:
	mp.host_paused.emit()
	await _frames(2)
	_check(game.get_tree().paused, "the host's pause stops the game")


func _resume() -> void:
	mp.host_resumed.emit()
	await _frames(2)


## Changes the language and checks the words the HUD lists on the next frames.
func _switch(tag: String) -> void:
	var overlay: Overlay = game.hud.overlay
	_remember(overlay.font)
	errors.lines.clear()
	mp.language_changed.emit(tag)
	await _frames(2)
	var lang := MatMenu.pick_lang(tag)
	var where := "%s, %s%s" % [lang, Flow.S.keys()[game.flow.state].to_lower(), " (paused)" if game.get_tree().paused else ""]
	_check(Strings.lang == lang, "%s: the game shows the language" % where)
	var words: Array = overlay._texts + overlay._veil_texts
	_check(not words.is_empty(), "%s: the HUD lists words" % where)
	if game.get_tree().paused:
		var veil: Array = overlay._veil_texts
		_check(veil.size() == 1 and veil[0][0] == Strings.t("paused"), "%s: the pause says %s (%s)" % [where, Strings.t("paused"), veil])
	for w in words:
		var text: String = w[0]
		var missing := ""
		for i in text.length():
			var code := text.unicode_at(i)
			if code > 32 and not overlay.font.has_char(code):
				missing += text[i]
		_check(missing == "", "%s: \"%s\" is drawn by the language's fonts (missing %s)" % [where, text, missing])
		var stale := _other_word(text, lang)
		_check(stale == "", "%s: \"%s\" is in the language on screen (holds \"%s\")" % [where, text, stale])
	for ref in drawn_with:
		_check(ref.get_ref() != null, "%s: a font the words were drawn with before is still loaded" % where)
	_check(errors.lines.is_empty(), "%s: no errors (%s)" % [where, ", ".join(errors.lines.slice(0, 3))])
	_remember(overlay.font)


func _remember(font: Font) -> void:
	if font == null:
		return
	for ref in drawn_with:
		if ref.get_ref() == font:
			return
	drawn_with.append(weakref(font))


## A word of another language, not shared with `lang`, that `text` holds; "" when there is none.
func _other_word(text: String, lang: String) -> String:
	for other in Strings.LANGS:
		if other == lang:
			continue
		for key in Strings.WORDS[other]:
			var word: String = Strings.WORDS[other][key]
			if word.contains("%") or word.length() < 2 or word == Strings.word(lang, key):
				continue
			if text.contains(word):
				return word
	return ""


func _frames(count: int) -> void:
	for i in count:
		await process_frame
