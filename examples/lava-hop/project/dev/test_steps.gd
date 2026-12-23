extends SceneTree
## Test of the two lists simulated players read (`mpstudio playtest --play`): "next", the steps that
## would help (LavaSession.next_steps), and "shown", the steps the screen asks for (game.gd
## _prompts), as the scene sends them to the page. The real scene, headless, on every screen, for one
## and two players, with a captain the host names, an empty seat, and while the game is paused. The
## title's words, which `shown` reports, must be readable at every moment. A build.tests entry of its
## own because it needs the scene tree, which the suites in run_tests.gd do not.

const C := preload("res://scripts/config.gd")

var t := TestKit.new()
var game: Node


func _initialize() -> void:
	# A step that waits for something that never comes would keep Godot, and the build, running.
	create_timer(120.0).timeout.connect(func() -> void:
		print("FAIL steps: did not finish in 120 s")
		quit(1))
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
	# The frames would run the clock on their own between the ticks counted here.
	game.set_process(false)
	_title_words()
	_menus_alone()
	_menus_for_two()
	_captain_changes()
	_play()
	for players in [1, 2]:
		_play_by(players, "next")
		_play_by(players, "shown")
	game.free()
	await process_frame
	var kit := t.finish("steps")
	quit(0 if kit.passed() else 1)


## A session as the host seats it, on the title and past its first moments.
func _start(players: int, final := true) -> void:
	game.session = LavaSession.new(players, 20261210, final)
	_ticks(C.TITLE_LOCK_TICKS)


func _ticks(count: int) -> void:
	for i in count:
		game.session.tick()
		game._pump()
	game._update_view(0.0)
	game._publish()


func _tap(seat: int, key: String) -> void:
	game._on_cell_down(seat, key, 1)
	game._on_cell_up(seat, key, 1)
	_ticks(1)


func _next() -> Array:
	return game.steps_told["next"]


func _shown() -> Array:
	return game.steps_told["shown"]


## The words that ask for the step breathe, and can be read across a room at any moment of it.
func _title_words() -> void:
	game.session = LavaSession.new(1, 20261210, false)
	var words: Label = game.title_box.get_node("Sub")
	var faintest := 1.0
	var brightest := 0.0
	var brightest_at: Array[int] = []
	var before := [0.0, 0.0]
	for i in 240:
		_ticks(1)
		var a := words.modulate.a
		faintest = minf(faintest, a)
		brightest = maxf(brightest, a)
		if before[1] > before[0] and before[1] >= a:
			brightest_at.append(i)
		before = [before[1], a]
	t.check(faintest >= 0.6 and faintest < 0.61, "title: the words never fade below 60 percent (%.2f)" % faintest)
	t.check(brightest > 0.99, "title: and come back to full (%.2f)" % brightest)
	t.check(brightest_at.size() == 2 and absi(brightest_at[1] - brightest_at[0] - 118) <= 1, "title: every 2 seconds or so (at ticks %s)" % [brightest_at])


func _menus_alone() -> void:
	game.session = LavaSession.new(1, 20261210, false)
	_ticks(1)
	t.check(_next().is_empty() and _shown() == [{"player": 0}], "title: it asks for a step at once, which the first moments do not take")
	_ticks(C.TITLE_LOCK_TICKS)
	t.check(_next() == [{"player": 0}] and _shown() == [{"player": 0}], "title, one player: any step starts, and nothing is said to the empty seat")
	game._on_host_pause()
	t.check(_next().is_empty() and _shown().is_empty(), "title, paused: nothing")
	game._on_host_resume()
	_ticks(2)
	_tap(0, "left")
	t.check(game.session.phase == LavaSession.Phase.SELECT and _next() == [{"player": 0, "key": "front"}] and _shown() == [{"player": 0, "key": "front"}], "difficulty: front goes on, and the hint bar says so")
	t.check(game.panels[1].root.visible, "the empty seat's panel asks somebody else to join")
	game._on_host_pause()
	t.check(_next().is_empty() and _shown().is_empty(), "difficulty, paused: nothing")
	game._on_host_resume()
	_ticks(2)
	_tap(0, "front")
	t.check(game.session.phase == LavaSession.Phase.COUNTDOWN and _next().is_empty() and _shown().is_empty(), "count-in: nothing helps yet and nothing is asked for")


func _menus_for_two() -> void:
	_start(2)
	t.check(_next() == [{"player": 0}, {"player": 1}] and _shown() == [{"player": 0}, {"player": 1}], "title, two players: a step of either starts")
	_tap(1, "left")
	t.check(_next() == [{"player": 1, "key": "front"}] and _shown() == [{"player": 1, "key": "front"}], "difficulty: only the player who leads is asked")
	game.session.menu.tick(21000.0)
	_tap(0, "left")
	t.check(game.session.menu.idle_hint() and _shown().is_empty() and _next() == [{"player": 1, "key": "front"}], "the bar that says to change the captain by hand asks for no step")


func _captain_changes() -> void:
	_start(2)
	game.session.host_captain(1)
	_tap(0, "left")
	t.check(_shown() == [{"player": 1, "key": "front"}], "difficulty: the captain the host names is asked, not the one who stepped")
	game.session.host_captain(0)
	_ticks(1)
	t.check(_next().is_empty() and _shown() == [{"player": 0, "key": "front"}], "right after a change the bar shows the new captain, whose steps do nothing for a moment")
	_ticks(100)
	t.check(_next() == [{"player": 0, "key": "front"}], "then they do")
	game.session.host_captain(-1)
	_ticks(1)
	t.check(_next() == [{"player": 0}, {"player": 1}] and _shown() == [{"player": 0}, {"player": 1}], "with no captain either of them can take the lead")


func _play() -> void:
	_start(2)
	_tap(0, "left")
	_tap(0, "front")
	_ticks(C.COUNTDOWN_TICKS + 1)
	var r: LavaRules = game.session.rules
	t.check(game.session.phase == LavaSession.Phase.PLAY, "the round runs")
	r.next_plan = 1 << 30
	r.gem_timer = 1 << 30
	_ticks(1)
	t.check(_next().is_empty() and _shown().is_empty(), "play: on slabs that stay and with no gem there is nothing to do")
	var a := r.hopper(0)
	var b := r.hopper(1)
	a.x = 1
	a.y = 1
	b.x = 4
	b.y = 4
	r.gems.append({"cell": 1 * r.n + 3, "left": 1 << 20})
	_ticks(1)
	t.check(_next()[0] == {"player": 0, "key": "right"} and _shown().is_empty(), "play: a hop towards the gem helps, and the screen leaves the way to the player")
	r.state[1 * r.n + 2] = C.Slab.GONE
	_ticks(1)
	t.check(not _next().has({"player": 0, "key": "right"}), "play: never a hop into the lava")
	_crack(r, 1 * r.n + 1)
	_ticks(1)
	t.check(_shown() == [{"player": 0}], "play: a slab that cracks under a player asks for a step, whichever way")
	var way: int = C.DIR_KEY.find(_next()[0]["key"])
	t.check(r.is_safe((a.y + C.DY[way]) * r.n + a.x + C.DX[way]), "and the step that helps lands on a slab that stays")
	a.mode = C.Mode.GHOST
	a.timer = 1 << 20
	_ticks(1)
	t.check(_shown().is_empty(), "a ghost has nothing to fear from it")
	a.mode = C.Mode.FALLING
	_ticks(1)
	t.check(_shown().is_empty() and not _next().any(func(e: Dictionary) -> bool: return e["player"] == 0), "in the lava no step does anything")
	b.mode = C.Mode.AWAY
	_ticks(1)
	t.check(_next().has({"player": 1}) and _shown() == [{"player": 1}], "a player asleep is asked to step to come back, on any tile")
	game._on_host_pause()
	t.check(_next().is_empty() and _shown().is_empty(), "play, paused: nothing")
	game._on_host_resume()
	_ticks(60)
	t.check(game.session.paused and _next().is_empty() and _shown().is_empty(), "nor while it counts to go on")


func _crack(r: LavaRules, cell: int) -> void:
	r.state[cell] = C.Slab.CRACK
	r.timer[cell] = 1000
	r.total[cell] = 1000
	r.active.append(cell)


## A round stepped only by one of the lists, half a second between a player's steps, on to the
## results. Every entry can be read, and the lists change with what happens, not with the frames.
func _play_by(players: int, which: String) -> void:
	_start(players)
	var last := {}
	var told: Array = []
	var changes := 0
	var readable := true
	var ticks := 0
	var moves := 0
	while game.session.phase != LavaSession.Phase.RESULTS and ticks < 7000:
		var list: Array = game.steps_told[which]
		readable = readable and list.size() <= players and list.all(func(e: Dictionary) -> bool: return e["player"] < players and e.get("key", "front") in C.DIR_KEY)
		if list != told:
			told = list
			changes += 1
		for e in list:
			if ticks - int(last.get(e["player"], -30)) >= 30:
				last[e["player"]] = ticks
				moves += 1
				game._on_cell_down(e["player"], e.get("key", C.DIR_KEY[moves % 4]), 1)
				game._on_cell_up(e["player"], e.get("key", C.DIR_KEY[moves % 4]), 1)
		game.session.tick()
		game._pump()
		game._publish()
		ticks += 1
	var r: LavaRules = game.session.rules
	var gems := 0
	var burns := 0
	for p in r.players:
		gems += p.gems + p.ghost_gems
		burns += p.burns
	print("%d players by %s: %d gems, %d burns, %d steps, %d changes of the list in %d ticks" % [players, which, gems, burns, moves, changes, ticks])
	t.check(readable, "%d players by %s: every entry can be read" % [players, which])
	t.check(game.session.phase == LavaSession.Phase.RESULTS, "%d players by %s: the round comes to its results" % [players, which])
	t.check(changes < ticks / 8, "%d players by %s: the list changes with what happens (%d times in %d ticks)" % [players, which, changes, ticks])
	if which == "next":
		t.check(burns == 0 and gems >= 10 * players, "%d players: doing what helps keeps every heart and gathers gems (%d burns, %d gems)" % [players, burns, gems])
		_ticks(C.RESULTS_LOCK_TICKS + 1)
		t.check(_next().is_empty() and _shown() == [{"player": 0, "key": "front"}], "results: nothing helps the round that is over, and the hint bar says how to play again")
		game._on_host_pause()
		t.check(_shown().is_empty(), "results, paused: nothing")
		game._on_host_resume()
		_ticks(2)
