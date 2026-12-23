extends SceneTree
## Language test for scripts/game.gd: the real scene, headless, given a new language through
## _on_language (where the host's languagechange ends up) on the title, while paused with a word
## floating up, with a captain message and the word in the middle up, and on the results. On the
## next frame after each change every label on screen is in the new language and drawn by its own
## fonts (the words that float up and the one in the middle are gone), and no font a label was
## shaped with has been freed (Godot then logs 'Parameter "fd" is null'). It ends with the captain
## the host names (MP.captain_changed) reaching the scene while paused. It is a build.tests entry of
## its own because it needs the scene tree and its frames, which the suites in run_tests.gd do not.

const C := preload("res://scripts/config.gd")
const SEAT0 := {"front": 1, "back": 9, "left": 7, "right": 3}


class Errors extends Logger:
	var lines: Array[String] = []
	var lock := Mutex.new()

	func _log_error(function: String, _file: String, _line: int, code: String, rationale: String, _editor_notify: bool, _error_type: int, _script_backtraces: Array[ScriptBacktrace]) -> void:
		lock.lock()
		lines.append("%s: %s %s" % [function, code, rationale])
		lock.unlock()

	func _log_message(_message: String, _error: bool) -> void:
		pass


var t := TestKit.new()
var errors := Errors.new()
var game: Node


func _initialize() -> void:
	OS.add_logger(errors)
	_run()


func _run() -> void:
	game = (load("res://main.tscn") as PackedScene).instantiate()
	root.add_child(game)
	# Headless Godot never draws, so the frames the game's warm-up waits for are sent from here.
	var guard := 0
	while not game.ready_sent and guard < 20:
		RenderingServer.frame_post_draw.emit()
		await process_frame
		guard += 1
	t.check(game.ready_sent, "the game started")

	await _switch("ja")
	await _switch("zh-TW")
	await _switch("ja")
	await _switch("en")

	await _switch("ja")
	game._float_text(LavaText.t("revive"), Vector2(960, 640), Color.WHITE)
	game._on_host_pause()
	await create_timer(1.2).timeout
	t.check(_floating() == 1, "a word that rose just before the pause is still up after 1.2 s: the pause holds it")
	await _switch("zh-TW")
	t.check(game.lbl_pause.text == LavaText.t("paused"), "the pause word follows the language: %s" % game.lbl_pause.text)
	await _switch("en")
	t.check(game.lbl_pause.text == LavaText.t("paused"), "the pause word follows the language: %s" % game.lbl_pause.text)
	game._on_host_resume()
	_ticks(C.TITLE_LOCK_TICKS + 240)

	await _switch("ja")
	game._on_flow_event({"t": "captain", "seat": 0, "changed": true})
	game._show_big(LavaText.t("go"), 300, Color.WHITE)
	await _switch("en")
	t.check(not game.lbl_big.visible, "the word in the middle is gone after a change")
	var captain: String = LavaText.t("captain") % (game.session.looks[0] + 1)
	t.check(game.lbl_captain.text == captain, "the captain message follows the language: %s" % game.lbl_captain.text)

	# The results are filled in Japanese, then shown in English and in Traditional Chinese.
	await _switch("ja")
	_step("front")
	_ticks(30)
	t.check(game.session.phase == LavaSession.Phase.SELECT, "on the difficulty select")
	_step("left")
	_ticks(30)
	_step("front")
	var n := 0
	while game.session.phase != LavaSession.Phase.RESULTS and n < 20000:
		if n % 200 == 0 and game.session.phase == LavaSession.Phase.PLAY:
			_step("front" if (n / 200) % 2 == 0 else "back")
		_ticks(1)
		n += 1
	t.check(game.session.phase == LavaSession.Phase.RESULTS, "on the results")
	await _switch("en")
	var score: Label = game.result_rows[0].score
	t.check(score.text == LavaText.t("points") % game.session.rules.score_of(0), "the results row follows the language: %s" % score.text)
	await _switch("zh-TW")
	t.check(score.text == LavaText.t("points") % game.session.rules.score_of(0), "the results row follows the language: %s" % score.text)

	# A second player joins, then the host names them the captain while it has the game paused.
	_ticks(C.RESULTS_LOCK_TICKS)
	game._on_cell_down(-1, "", 2)
	game._on_cell_up(-1, "", 2)
	t.check(game.session.marker() and game.session.captain() == 0, "two players on the results, player 0 leads")
	game._on_host_pause()
	root.get_node("MP").captain_changed.emit(1)
	await _frames(2)
	t.check(game.session.paused and game.session.captain() == 1, "the captain the host names while paused leads at once")
	t.check(game.result_rows[1].badge.get_meta("crown", false) and not game.result_rows[0].badge.get_meta("crown", false), "and wears the crown on the paused screen")

	t.check(game.lbl_captain.visible, "and is announced")
	root.get_node("MP").captain_changed.emit(-1)
	await _frames(2)
	t.check(game.session.captain() == -1 and not game.lbl_captain.visible, "once the host names nobody, no player is announced as the captain")

	OS.remove_logger(errors)
	game.free()
	await process_frame
	var kit := t.finish("language")
	quit(0 if kit.passed() else 1)


## Changes the language and checks what is on screen on the next frame.
func _switch(tag: String) -> void:
	errors.lines.clear()
	game._on_language(tag)
	await _frames(1)
	var freed := errors.lines.filter(func(line: String): return line.contains("\"fd\" is null"))
	t.check(freed.is_empty(), "%s: no label asks a freed font (%d errors: %s)" % [tag, freed.size(), ", ".join(freed.slice(0, 3))])
	var foreign := _foreign()
	for l in _labels(game):
		var text := l.text
		var font := l.get_theme_font("font")
		var missing := ""
		var stale := ""
		for i in text.length():
			var code := text.unicode_at(i)
			if code <= 32:
				continue
			if not font.has_char(code):
				missing += text[i]
			if foreign.call(code):
				stale += text[i]
		t.check(missing == "", "%s: \"%s\" is drawn by its fonts (missing %s)" % [tag, text, missing])
		t.check(stale == "", "%s: \"%s\" is in the language on screen (%s)" % [tag, text, stale])


## Characters no word of the language has: kana outside Japanese, any CJK in English.
func _foreign() -> Callable:
	match LavaText.lang:
		"en":
			return func(code: int) -> bool: return code >= 0x3000 and code <= 0x9fff or code >= 0xff00 and code <= 0xffef
		"ja":
			return func(_code: int) -> bool: return false
	return func(code: int) -> bool: return code >= 0x3040 and code <= 0x30ff


func _floating() -> int:
	return game.fx_root.get_children().filter(func(n: Node): return n is Label and not n.is_queued_for_deletion()).size()


func _labels(node: Node) -> Array[Label]:
	var out: Array[Label] = []
	for child in node.get_children():
		if child is Label and child.is_visible_in_tree() and child.text != "":
			out.append(child)
		out.append_array(_labels(child))
	return out


func _step(dir: String) -> void:
	game._on_cell_down(0, dir, SEAT0[dir])
	_ticks(4)
	game._on_cell_up(0, dir, SEAT0[dir])


func _ticks(count: int) -> void:
	for i in count:
		game.session.tick()
		game._pump()


func _frames(count: int) -> void:
	for i in count:
		await process_frame
