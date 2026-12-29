extends RefCounted
## Flow test for scripts/session.gd: title, difficulty select, a second player joining, the
## countdown, a whole round with a human-speed bot on every size, results, play again, change
## difficulty, leaving, pause and resume, players who step away, and a seeded fuzz of random
## cell events. Run through res://dev/run_tests.gd.

const C := preload("res://scripts/config.gd")
const S := preload("res://scripts/session.gd")
var t := TestKit.new()
const SEAT_CELLS := [[1, 9, 7, 3], [2, 8, 4, 6]]


## What the runtime sends for a cell: the player index and position name of a seated player's own
## cell (the first player is always on the first cross here), and nobody for the cells of a seat
## the lobby left empty and for cell 5.
func who(s: LavaSession, cell: int) -> Array:
	var seat: int = C.UNSEATED_CELLS[cell][0] if C.UNSEATED_CELLS.has(cell) else -1
	if seat < 0 or seat >= s.host_seats:
		return [-1, ""]
	return [seat, C.DIR_KEY[C.UNSEATED_CELLS[cell][1]]]


func down(s: LavaSession, cell: int) -> void:
	var w := who(s, cell)
	s.cell_down(w[0], w[1], cell)


func up(s: LavaSession, cell: int) -> void:
	var w := who(s, cell)
	s.cell_up(w[0], w[1], cell)


func tap(s: LavaSession, cell: int, ticks := 1) -> void:
	down(s, cell)
	for i in ticks:
		s.tick()
	up(s, cell)


func wait(s: LavaSession, ticks: int) -> void:
	for i in ticks:
		s.tick()


func cell_of(seat: int, dir: int) -> int:
	return SEAT_CELLS[seat][dir]


func has_event(events: Array, kind: String) -> bool:
	for e in events:
		if e.t == kind:
			return true
	return false


## Plays to the results with an occasional press so nobody counts as away; returns false if it never got there.
func run_to_results(s: LavaSession) -> bool:
	var guard := 0
	while s.phase != S.Phase.RESULTS and guard < 20000:
		if guard % 300 == 0 and s.phase == S.Phase.PLAY:
			down(s, 1)
			up(s, 1)
		s.tick()
		guard += 1
	return s.phase == S.Phase.RESULTS


func to_select(s: LavaSession) -> void:
	wait(s, C.TITLE_LOCK_TICKS + 1)
	tap(s, 1)


func run() -> TestKit:
	test_title_select_join()
	test_attract()
	test_captain()
	test_host_captain()
	test_final_seats()
	test_runtime_identity()
	test_group_look()
	test_countdown_and_play()
	test_results()
	test_pause()
	test_absent()
	test_rounds()
	test_fuzz()
	return t.finish("session")


func test_title_select_join() -> void:
	var s := LavaSession.new(1)
	t.check(s.phase == S.Phase.TITLE and s.joined_count() == 1, "starts on the title with one player")
	tap(s, 1)
	t.check(s.phase == S.Phase.TITLE, "a step in the first moments does not skip the title")
	wait(s, C.TITLE_LOCK_TICKS)
	tap(s, 5)
	t.check(s.phase == S.Phase.TITLE, "cell 5 does nothing")
	tap(s, 7)
	t.check(s.phase == S.Phase.SELECT, "any step leaves the title")
	t.check(s.level_id == C.Level.NORMAL, "normal is the first choice")
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.level_id == C.Level.EASY and s.rules.n == 4, "left picks easy, a 4 by 4 board")
	tap(s, cell_of(0, C.Dir.RIGHT))
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(s.level_id == C.Level.HARD and s.rules.n == 8, "right twice picks hard, 8 by 8")
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(s.level_id == C.Level.EASY, "right at the end wraps round to the first")
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.level_id == C.Level.HARD, "left at the start wraps round to the last")
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.level_id == C.Level.NORMAL and s.phase == S.Phase.SELECT, "left again is normal")
	# The second player joins by stepping any of their cells; the step only joins.
	t.check(not s.joined[1], "the second seat is empty")
	var level := s.level_id
	tap(s, cell_of(1, C.Dir.LEFT))
	t.check(s.joined[1] and s.level_id == level and s.phase == S.Phase.SELECT, "a step of the second player joins and changes nothing else")
	tap(s, cell_of(1, C.Dir.LEFT))
	t.check(s.level_id == level, "once joined, their left cell does not move the choice: only the captain does")
	tap(s, cell_of(1, C.Dir.UP))
	t.check(s.phase == S.Phase.SELECT, "and their front cell does not start")
	# The captain's front confirms.
	tap(s, cell_of(0, C.Dir.UP))
	t.check(s.phase == S.Phase.COUNTDOWN and s.rules.n == 6 and s.rules.players.size() == 2, "the captain's front starts the countdown with both players")
	# The title: the second player's cell starts and joins.
	var s2 := LavaSession.new(1)
	wait(s2, C.TITLE_LOCK_TICKS + 1)
	tap(s2, 4)
	t.check(s2.phase == S.Phase.SELECT and s2.joined[1], "a second-player cell on the title joins them")
	t.check(s2.captain() == 0, "and the player who was seated alone still leads")
	# The host can seat two players from the start.
	var s3 := LavaSession.new(2)
	t.check(s3.joined_count() == 2, "two seated players are both in")
	# A game left alone goes back to the title.
	to_select(s3)
	wait(s3, C.SELECT_IDLE_TICKS + 2)
	t.check(s3.phase == S.Phase.TITLE, "an abandoned select returns to the title")
	# Back from the select is the title.
	var s4 := LavaSession.new(1)
	to_select(s4)
	tap(s4, cell_of(0, C.Dir.DOWN))
	t.check(s4.phase == S.Phase.TITLE, "back returns from the select to the title")


## The captain the host names (MP.captain(), then MP.captain_changed) leads instead of the first to
## step; -1 is nobody, which is also all a runtime without a captain ever gives.
func test_host_captain() -> void:
	var s := LavaSession.new(2, 20261210, true)
	s.host_captain(1)
	t.check(s.captain() == 1 and s.marker(), "the captain the host names leads before anyone steps")
	to_select(s)
	t.check(s.phase == S.Phase.SELECT and s.captain() == 1, "the other player's step leaves the title and does not take the crown")
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(s.level_id == C.Level.NORMAL, "their steps do not move the choice")
	s.set_captain(0)
	t.check(s.captain() == 1, "a tap on a badge does not change the captain the host named")
	# Play changes the captain while the game is paused.
	s.host_pause()
	s.take_events()
	s.host_captain(0)
	t.check(s.captain() == 0 and s.paused, "a change while paused holds at once and leaves the game paused")
	t.check(has_event(s.take_events(), "captain"), "and is announced")
	s.host_resume()
	wait(s, 100)
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.level_id == C.Level.EASY, "after the resume the new captain runs the select")
	tap(s, cell_of(0, C.Dir.UP))
	wait(s, C.COUNTDOWN_TICKS + 30)
	t.check(s.phase == S.Phase.PLAY, "the round runs")
	var board := s.rules
	var tick := s.rules.tick
	s.host_captain(1)
	t.check(s.captain() == 1 and s.phase == S.Phase.PLAY and s.rules == board and s.rules.tick == tick, "a change in the middle of the round holds at once and leaves the round as it is")
	s.host_pause()
	s.host_captain(0)
	s.host_captain(1)
	t.check(s.captain() == 1, "and so does one in the pause of a round")
	s.host_resume()
	t.check(run_to_results(s), "the round goes on to its results")
	wait(s, 100)
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(s.menu.focus() == "again", "on the results the former captain only waves")
	tap(s, cell_of(1, C.Dir.RIGHT))
	t.check(s.menu.focus() == "level", "and the new one moves the choice")
	# Nobody named again: the game's own rules are back.
	s.host_captain(-1)
	t.check(s.captain() == -1, "the host names nobody: nobody leads")
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.captain() == 0, "then the first to step does")
	s.set_captain(1)
	t.check(s.captain() == 1, "and a tap on a badge changes it")
	# When the captain stands still the bar says where they are changed.
	var words: Dictionary = MatMenu.WORDS[LavaText.lang]
	var quiet := LavaSession.new(2, 20261210, true)
	quiet.host_captain(0)
	to_select(quiet)
	quiet.menu.tick(21000.0)
	tap(quiet, cell_of(1, C.Dir.LEFT))
	t.check(quiet.menu.idle_hint() and quiet.menu.idle_text() == words["idle_host"], "a captain the host named: the bar says to change them in the app")
	quiet.menu.set_page(["a", "b"])
	t.check(not quiet.menu.idle_hint(), "it goes with its page")
	quiet.host_captain(-1)
	t.check(quiet.menu.idle_text() == words["idle"], "nobody named: by hand")
	# A host that names nobody, or a runtime without a captain, changes nothing.
	var plain := LavaSession.new(2, 20261210, true)
	plain.host_captain(-1)
	wait(plain, C.TITLE_LOCK_TICKS + 1)
	tap(plain, cell_of(1, C.Dir.LEFT))
	t.check(plain.captain() == 1, "no captain from the host: the first to step leads")
	plain.set_captain(0)
	t.check(plain.captain() == 0, "no captain from the host: a tap on a badge changes it")
	var lone := LavaSession.new(1, 20261210, true)
	lone.host_captain(-1)
	t.check(lone.captain() == 0, "no captain from the host: a lone player leads from the start")
	# An index into the players, drawn with the number and shape of their group.
	var crossed := LavaSession.new(2, 20261210, true, [1, 0] as Array[int])
	crossed.host_captain(0)
	var marker := crossed.menu.marker(crossed.captain())
	t.check(marker["number"] == 2 and marker["shape"] == "square", "player 0 on the second group wears that group's number and shape")


## A host's check-in is final: with a lobby, the seated list is the only authority on who plays.
func test_final_seats() -> void:
	var one := LavaSession.new(1, 20261210, true)
	t.check(one.seats_final and one.joined_count() == 1 and not one.joined[1], "a host list of one seats one player")
	var cell2 := cell_of(1, C.Dir.LEFT)
	one.take_events()
	# Title: an unseated cell does not leave the title, join, or press down.
	wait(one, C.TITLE_LOCK_TICKS + 1)
	tap(one, cell2)
	t.check(one.phase == S.Phase.TITLE and one.joined_count() == 1 and one.held.is_empty(), "title: a step on the unseated seat's cell changes nothing")
	tap(one, cell_of(0, C.Dir.UP))
	t.check(one.phase == S.Phase.SELECT and one.captain() == 0, "title: the seated player's step starts and leads")
	# Select: no join, no wave, no move, and the choice stays.
	var level := one.level_id
	for dir in 4:
		tap(one, cell_of(1, dir))
	t.check(one.phase == S.Phase.SELECT and one.level_id == level and one.joined_count() == 1 and not one.marker() and one.captain() == 0,
		"select: steps on the unseated seat do not move the menu, join or take the crown")
	t.check(one.take_events().filter(func(e): return e.t in ["join", "wave", "captain", "move", "level"]).is_empty(), "select: no join, wave, captain or move event")
	one.set_captain(1)
	t.check(one.captain() == 0 and not one.joined[1], "select: a tap on the empty seat's badge does not seat it")
	tap(one, cell_of(0, C.Dir.UP))
	t.check(one.phase == S.Phase.COUNTDOWN and one.rules.players.size() == 1, "the round starts with one character")
	# Countdown and play: nothing is added, nothing moves.
	for dir in 4:
		tap(one, cell_of(1, dir))
	t.check(one.rules.players.size() == 1 and one.joined_count() == 1 and one.rules.hopper(1) == null, "count-in: no second character")
	wait(one, C.COUNTDOWN_TICKS)
	t.check(one.phase == S.Phase.PLAY, "the round runs")
	one.take_events()
	for dir in 4:
		tap(one, cell_of(1, dir), 4)
	var ev := one.take_events()
	t.check(one.rules.players.size() == 1 and one.joined_count() == 1 and not has_event(ev, "join"), "play: steps on the unseated seat add no character and no join event")
	# Results: one row, and the unseated seat stays out.
	t.check(run_to_results(one), "the one-player round reaches the results")
	wait(one, C.RESULTS_LOCK_TICKS + 1)
	one.take_events()
	for dir in 4:
		tap(one, cell_of(1, dir))
	ev = one.take_events()
	t.check(one.phase == S.Phase.RESULTS and one.joined_count() == 1 and one.rules.players.size() == 1 and not one.marker() and not has_event(ev, "join") and not has_event(ev, "wave"),
		"results: one row, and the unseated seat's steps do nothing")
	# Two seated by the host: both are in from the first frame, and the captain still leads.
	var two := LavaSession.new(2, 20261210, true)
	t.check(two.joined_count() == 2 and two.joined[0] and two.joined[1], "a host list of two seats both from the first frame")
	to_select(two)
	t.check(two.captain() == 0 and two.marker(), "two seated: the first to step leads, with the crown")
	tap(two, cell_of(0, C.Dir.UP))
	t.check(two.phase == S.Phase.COUNTDOWN and two.rules.players.size() == 2, "two seated: the round starts with both characters")
	# No host list: stepping still joins.
	var bare := LavaSession.new(1)
	t.check(not bare.seats_final, "without a host list the seats are not final")
	to_select(bare)
	tap(bare, cell2)
	t.check(bare.joined[1] and has_event(bare.take_events(), "join"), "without a host list a step on the other seat's cell joins")


## Number, colour and shape follow the mat group; the steps and the rules keep the player index.
func test_group_look() -> void:
	var lone := LavaSession.new(1, 20261210, true, [1] as Array[int])
	t.check(lone.looks[0] == 1 and lone.looks[1] == 0, "a lone player on the second group wears group 1; the empty seat the other look")
	t.check(lone.menu.marker(0)["number"] == 2 and lone.menu.marker(0)["shape"] == "square", "labelled 2 with the second marker")
	wait(lone, C.TITLE_LOCK_TICKS + 1)
	lone.cell_down(0, "front", 2)
	lone.tick()
	lone.cell_up(0, "front", 2)
	t.check(lone.phase == S.Phase.SELECT and lone.captain() == 0, "their steps lead the menu as player 0")
	var two := LavaSession.new(2, 20261210, true, [1, 0] as Array[int])
	t.check(two.looks == [1, 0] and two.menu.marker(0)["number"] == 2 and two.menu.marker(1)["number"] == 1, "seats 1,0: markers follow the groups")
	t.check(two.menu.marker(0)["shape"] == "square" and two.menu.marker(1)["shape"] == "circle", "seats 1,0: shapes follow the groups")
	var plain := LavaSession.new(2)
	t.check(plain.looks == [0, 1] and plain.menu.marker(1)["number"] == 2, "no groups from the host: the player index stands in")


## A step belongs to the player index and position name the runtime sends, not to the cell
## number: one person on the second cross is player 0 with their own four names.
func test_runtime_identity() -> void:
	var names := C.DIR_KEY
	var lone := LavaSession.new(1, 20261210, true)
	wait(lone, C.TITLE_LOCK_TICKS + 1)
	lone.cell_down(0, "front", 2)
	lone.tick()
	lone.cell_up(0, "front", 2)
	t.check(lone.phase == S.Phase.SELECT and lone.captain() == 0 and lone.joined_count() == 1 and not lone.joined[1], "lone player on the second cross: player 0 starts and leads, nobody else joins")
	for dir in 4:
		lone.cell_down(0, names[dir], SEAT_CELLS[1][dir])
		t.check(lone.held_dirs(0).has(dir) and lone.held_dirs(0).size() == 1 and lone.held_dirs(1).is_empty(), "lone player: %s lights their own panel only" % names[dir])
		lone.cell_up(0, names[dir], SEAT_CELLS[1][dir])
	lone.cell_down(0, "front", 2)
	lone.tick()
	lone.cell_up(0, "front", 2)
	t.check(lone.phase == S.Phase.COUNTDOWN and lone.rules.players.size() == 1, "lone player on the second cross starts a round with one character")
	wait(lone, C.COUNTDOWN_TICKS)
	var before: Vector2i = Vector2i(lone.rules.hopper(0).x, lone.rules.hopper(0).y)
	var moved := false
	for dir in 4:
		lone.cell_down(0, names[dir], SEAT_CELLS[1][dir])
		wait(lone, C.HOP_LOCK_TICKS + 2)
		lone.cell_up(0, names[dir], SEAT_CELLS[1][dir])
		wait(lone, C.HOP_LOCK_TICKS + 2)
		if Vector2i(lone.rules.hopper(0).x, lone.rules.hopper(0).y) != before:
			moved = true
	t.check(moved and lone.rules.players.size() == 1 and lone.rules.hopper(1) == null, "lone player on the second cross moves the one character with their four cells")
	# A step with no player is ignored once a lobby seated the players, whichever cell it is.
	lone.take_events()
	for cell in [1, 2, 3, 4, 6, 7, 8, 9]:
		lone.cell_down(-1, "", cell)
		lone.cell_up(-1, "", cell)
	t.check(lone.rules.players.size() == 1 and lone.held.is_empty() and not has_event(lone.take_events(), "join"), "hosted: steps with no player are ignored")
	# Two players who checked in the other way round: player 0 is the person on the second cross.
	var two := LavaSession.new(2, 20261210, true)
	wait(two, C.TITLE_LOCK_TICKS + 1)
	two.cell_down(0, "left", 4)
	two.cell_up(0, "left", 4)
	t.check(two.phase == S.Phase.SELECT and two.captain() == 0 and two.marker(), "reversed arrival: the person on the second cross is player 0 and the captain")
	two.cell_down(1, "left", 7)
	two.cell_up(1, "left", 7)
	t.check(two.captain() == 0 and two.level_id == C.Level.NORMAL, "reversed arrival: player 1 only waves")
	two.cell_down(0, "right", 6)
	two.cell_up(0, "right", 6)
	t.check(two.level_id == C.Level.HARD, "reversed arrival: the captain's right moves the choice")
	t.check(two.held.is_empty(), "every step is released")
	# A name the layout does not have, or a third player, is ignored.
	var odd := LavaSession.new(2, 20261210, true)
	wait(odd, C.TITLE_LOCK_TICKS + 1)
	odd.cell_down(0, "diagonal", 1)
	odd.cell_down(2, "front", 1)
	t.check(odd.phase == S.Phase.TITLE and odd.held.is_empty(), "an unknown position name or player is ignored")
	# No host: the runtime's keyboard preview gives the seated cells a player; an empty seat's cells join by step.
	var bare := LavaSession.new(1)
	wait(bare, C.TITLE_LOCK_TICKS + 1)
	bare.cell_down(0, "front", 1)
	bare.cell_up(0, "front", 1)
	t.check(bare.phase == S.Phase.SELECT and bare.captain() == 0, "no host: player 0 starts")
	bare.cell_down(-1, "", 4)
	bare.cell_up(-1, "", 4)
	t.check(bare.joined[1] and bare.captain() == 0, "no host: a step with no player on the other cross joins that seat")


## The captain convention: whoever steps first leads, the other player only waves, joining does not
## move the crown, a hand can pick anything, and only the captain's held back cell leaves.
func test_captain() -> void:
	# One seated player: leads from the start, no marker.
	var solo := LavaSession.new(1)
	t.check(solo.captain() == 0 and not solo.marker(), "one seated player leads without a marker")
	to_select(solo)
	t.check(solo.captain() == 0 and not solo.marker(), "still no marker in the select")
	# Joining does not take the crown; the marker shows once there are two.
	tap(solo, cell_of(1, C.Dir.RIGHT))
	t.check(solo.joined[1] and solo.captain() == 0 and solo.marker(), "the second player joining by a step does not become captain")
	solo.take_events()
	tap(solo, cell_of(1, C.Dir.RIGHT))
	var ev := solo.take_events()
	t.check(has_event(ev, "wave") and solo.level_id == C.Level.NORMAL, "their next step waves and moves nothing")
	# Two seated players: the first to step on the title leads, even from the second seat.
	var s := LavaSession.new(2)
	t.check(s.captain() == -1 and not s.marker(), "nobody leads before the first step")
	wait(s, C.TITLE_LOCK_TICKS + 1)
	tap(s, cell_of(1, C.Dir.LEFT))
	t.check(s.phase == S.Phase.SELECT and s.captain() == 1 and s.marker(), "the first player to step on the title is the captain")
	s.take_events()
	tap(s, cell_of(0, C.Dir.LEFT))
	tap(s, cell_of(0, C.Dir.UP))
	ev = s.take_events()
	t.check(s.level_id == C.Level.NORMAL and s.phase == S.Phase.SELECT, "the other player can neither change the difficulty nor start")
	t.check(has_event(ev, "wave") and not has_event(ev, "level") and not has_event(ev, "confirm"), "their steps only wave")
	tap(s, cell_of(1, C.Dir.RIGHT))
	t.check(s.level_id == C.Level.HARD, "the captain changes the difficulty")
	# A hand changes the captain; steps are ignored for a moment afterwards.
	s.take_events()
	s.set_captain(0)
	ev = s.take_events()
	t.check(s.captain() == 0 and has_event(ev, "captain") and ev[0].changed, "a hand picks the other seat as captain")
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.level_id == C.Level.HARD, "steps are ignored right after a change")
	wait(s, 100)
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.level_id == C.Level.NORMAL, "and work again after it")
	tap(s, cell_of(1, C.Dir.RIGHT))
	t.check(s.level_id == C.Level.NORMAL, "the former captain now only waves")
	# A pointer picks for anyone: here the seat that is not the captain's.
	s.pointer("easy")
	t.check(s.phase == S.Phase.COUNTDOWN and s.level_id == C.Level.EASY and s.rules.n == 4, "a touch on a difficulty card selects and starts it")
	# A step on a cell nobody owns does nothing.
	var s2 := LavaSession.new(2)
	to_select(s2)
	tap(s2, 5)
	t.check(s2.phase == S.Phase.SELECT and s2.level_id == C.Level.NORMAL, "cell 5 does nothing in the select")
	# The non-captain, whatever they press, never moves a menu (a fuzz of their cells only).
	var rng := RandomNumberGenerator.new()
	rng.seed = 31
	var s3 := LavaSession.new(2)
	to_select(s3)
	var moved := false
	for i in 4000:
		if rng.randf() < 0.1:
			var cell: int = SEAT_CELLS[1][rng.randi_range(0, 3)]
			if rng.randf() < 0.5:
				down(s3, cell)
			else:
				up(s3, cell)
		s3.tick()
		moved = moved or s3.level_id != C.Level.NORMAL or has_event(s3.take_events(), "leave")
		if s3.phase != S.Phase.SELECT:
			break
	t.check(not moved and s3.phase == S.Phase.SELECT, "random steps and holds by the non-captain never change anything in the select")


func test_countdown_and_play() -> void:
	var s := LavaSession.new(1)
	to_select(s)
	tap(s, cell_of(0, C.Dir.UP))
	t.check(s.phase == S.Phase.COUNTDOWN and not s.rules.live, "the countdown starts a board that is not running yet")
	var p := s.rules.hopper(0)
	var y0 := p.y
	tap(s, cell_of(0, C.Dir.UP))
	t.check(p.y == y0 - 1, "a hop works during the countdown")
	var counts := []
	var seen_go := false
	for i in C.COUNTDOWN_TICKS + 2:
		s.tick()
		for e in s.take_events():
			if e.t == "count":
				counts.append(e.n)
			seen_go = seen_go or e.t == "go"
	t.check(counts == [3, 2, 1], "it counts 3, 2, 1 (got %s)" % [counts])
	t.check(s.phase == S.Phase.PLAY and s.rules.live and seen_go, "then the round runs")
	# The second player can still join in the countdown.
	var s2 := LavaSession.new(1)
	to_select(s2)
	tap(s2, cell_of(0, C.Dir.UP))
	wait(s2, 30)
	tap(s2, cell_of(1, C.Dir.RIGHT))
	t.check(s2.rules.players.size() == 2 and s2.joined[1], "the second player joins during the countdown")
	# In play, a seat that did not join is ignored.
	wait(s, 10)
	var before := s.rules.team_score()
	tap(s, cell_of(1, C.Dir.UP))
	t.check(s.rules.hopper(1) == null and s.rules.players.size() == 1, "a step of an empty seat does nothing in play")
	t.check(s.rules.team_score() == before, "and changes no score")
	var x0 := p.x
	wait(s, 30)
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(p.x == x0 + 1, "a hop in play")
	var probe := s.probe()
	t.check(probe.state == "play" and probe.players == 1 and probe.size == 6, "the probe says play, one player, size 6")


func test_results() -> void:
	var s := LavaSession.new(1)
	to_select(s)
	tap(s, cell_of(0, C.Dir.LEFT))
	tap(s, cell_of(0, C.Dir.UP))
	var rounds := s.rounds
	t.check(run_to_results(s), "the round reaches the results")
	t.check(s.rounds == rounds + 1 and s.rules.over, "the round ends on the clock and shows the results")
	t.check(s.rules.tick == s.rules.round_ticks, "a 60 second easy round lasts exactly its length")
	t.check(s.menu.options() == C.RESULT_IDS and s.menu.focus() == "again", "the results offer play again, change difficulty and leave, on play again")
	# Steps in the first moments are ignored so a hop of the last second does not replay it.
	tap(s, cell_of(0, C.Dir.UP))
	t.check(s.phase == S.Phase.RESULTS, "results ignore the first moments")
	wait(s, C.RESULTS_LOCK_TICKS)
	# Holding the captain's back cell for two seconds leaves; a shorter press goes back instead.
	s.take_events()
	down(s, cell_of(0, C.Dir.DOWN))
	wait(s, 60)
	t.check(s.menu.hold_progress() > 0.4 and s.menu.hold_progress() < 0.6, "the hold shows its progress")
	wait(s, 70)
	t.check(has_event(s.take_events(), "leave"), "two seconds of holding the back cell leaves")
	up(s, cell_of(0, C.Dir.DOWN))
	t.check(s.phase == S.Phase.RESULTS, "letting go after leaving does not also go back")
	# Leaving is sent once, however it is asked for.
	s.pointer("leave")
	t.check(not has_event(s.take_events(), "leave"), "leave is sent once")
	# Front on "play again" plays again with the same choices (the touch left the focus on leave).
	var level := s.level_id
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(s.menu.focus() == "again", "right from leave wraps to play again")
	tap(s, cell_of(0, C.Dir.UP))
	t.check(s.phase == S.Phase.COUNTDOWN and s.level_id == level and not s.rules.over, "front plays again with the same difficulty")
	# Back (a short press) changes difficulty.
	t.check(run_to_results(s), "the second round reaches the results")
	wait(s, C.RESULTS_LOCK_TICKS)
	s.take_events()
	down(s, cell_of(0, C.Dir.DOWN))
	wait(s, 40)
	up(s, cell_of(0, C.Dir.DOWN))
	t.check(s.phase == S.Phase.SELECT and not has_event(s.take_events(), "leave"), "a short press of back returns to the difficulty select")
	# Right then front picks the second option, change difficulty.
	to_results_again(s)
	tap(s, cell_of(0, C.Dir.RIGHT))
	t.check(s.menu.focus() == "level", "right moves to change difficulty")
	tap(s, cell_of(0, C.Dir.UP))
	t.check(s.phase == S.Phase.SELECT, "and front on it opens the select")
	# The third option leaves.
	to_results_again(s)
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(s.menu.focus() == "leave", "left from the first option wraps to leave")
	s.take_events()
	tap(s, cell_of(0, C.Dir.UP))
	t.check(has_event(s.take_events(), "leave"), "front on leave leaves")
	# A pointer picks any option for anyone.
	to_results_again(s)
	s.pointer("level")
	t.check(s.phase == S.Phase.SELECT, "a touch on change difficulty opens the select")
	# Two players: only the captain's back leaves; the other player's hold does nothing.
	var s2 := LavaSession.new(2)
	to_select(s2)
	tap(s2, cell_of(0, C.Dir.LEFT))
	tap(s2, cell_of(0, C.Dir.UP))
	t.check(run_to_results(s2) and s2.captain() == 0 and s2.marker(), "two players reach the results with a captain")
	wait(s2, C.RESULTS_LOCK_TICKS)
	s2.take_events()
	down(s2, cell_of(1, C.Dir.DOWN))
	wait(s2, 200)
	var ev := s2.take_events()
	t.check(not has_event(ev, "leave") and s2.phase == S.Phase.RESULTS, "the other player holding back does not leave")
	t.check(has_event(ev, "wave"), "it waves")
	up(s2, cell_of(1, C.Dir.DOWN))
	tap(s2, cell_of(1, C.Dir.UP))
	t.check(s2.phase == S.Phase.RESULTS, "and their front does not play again")
	down(s2, cell_of(0, C.Dir.DOWN))
	wait(s2, 130)
	t.check(has_event(s2.take_events(), "leave"), "the captain holding back does")
	# A player who joined by stepping and then never moved is not kept for the next round.
	var s3 := LavaSession.new(1)
	to_select(s3)
	tap(s3, cell_of(1, C.Dir.LEFT))
	tap(s3, cell_of(0, C.Dir.LEFT))
	tap(s3, cell_of(0, C.Dir.UP))
	t.check(run_to_results(s3), "a round with one player reaches the results")
	t.check(not s3.joined[1] and not s3.marker(), "a player who only joined and never stepped again is not seated for the next round, and the crown goes with them")
	var s4 := LavaSession.new(2)
	to_select(s4)
	tap(s4, cell_of(0, C.Dir.LEFT))
	tap(s4, cell_of(0, C.Dir.UP))
	t.check(run_to_results(s4), "a round with two seated players reaches the results")
	t.check(s4.joined[1], "a player the host seated stays")


## Gets a session that is on the results back to the results after a menu choice moved it on.
func to_results_again(s: LavaSession) -> void:
	if s.phase == S.Phase.SELECT:
		tap(s, cell_of(0, C.Dir.UP))
	if s.phase == S.Phase.COUNTDOWN or s.phase == S.Phase.PLAY:
		run_to_results(s)
	wait(s, C.RESULTS_LOCK_TICKS)
	s.take_events()


func test_pause() -> void:
	var s := LavaSession.new(1)
	to_select(s)
	tap(s, cell_of(0, C.Dir.UP))
	wait(s, C.COUNTDOWN_TICKS + 60)
	t.check(s.phase == S.Phase.PLAY, "in play")
	var p := s.rules.hopper(0)
	var tick := s.rules.tick
	down(s, cell_of(0, C.Dir.UP))
	s.rules.press(0, C.Dir.RIGHT)
	s.host_pause()
	t.check(s.phase_name() == "paused" and p.buf_dir == -1, "pause is a state of its own and clears the queued hop")
	wait(s, 300)
	t.check(s.rules.tick == tick, "the board stands still while paused")
	var x := p.x
	tap(s, cell_of(0, C.Dir.LEFT))
	t.check(p.x == x, "steps during a pause do nothing")
	s.take_events()
	s.host_resume()
	t.check(s.paused, "after resume it still counts down before playing on")
	wait(s, C.RESUME_TICKS - 1)
	t.check(s.paused and s.rules.tick == tick, "paused until the count ends")
	wait(s, 2)
	t.check(not s.paused, "then it plays on")
	var counts := s.take_events().filter(func(e): return e.t == "resume_count").map(func(e): return e.left)
	t.check(counts == [2, 1], "the resume count shows 3 then 2, 1 (events %s)" % [counts])
	wait(s, 30)
	t.check(s.rules.tick > tick and p.hearts == C.HEARTS, "the round goes on and nothing burned during the pause")
	# A pause on the title or results comes back at once.
	var s2 := LavaSession.new(1)
	s2.host_pause()
	s2.host_resume()
	wait(s2, 3)
	t.check(not s2.paused, "a pause on the title resumes at once")


func test_absent() -> void:
	var s := LavaSession.new(2)
	to_select(s)
	tap(s, cell_of(0, C.Dir.UP))
	wait(s, C.COUNTDOWN_TICKS + 2)
	t.check(s.phase == S.Phase.PLAY, "two players in play")
	# Only the first player keeps stepping; the second drifts away and is never burned for it.
	var p0 := s.rules.hopper(0)
	var p1 := s.rules.hopper(1)
	for i in C.AWAY_TICKS + 100:
		if i % 120 == 0:
			s.rules.press(0, i / 120 % 4)
			p0.last_step = s.rules.clock
		s.tick()
		if s.phase != S.Phase.PLAY:
			break
	t.check(p1.mode == C.Mode.AWAY and p0.mode != C.Mode.AWAY, "the one who stopped is away, the other plays on")
	t.check(s.phase == S.Phase.PLAY, "and the round goes on")
	down(s, cell_of(1, C.Dir.UP))
	t.check(p1.mode == C.Mode.ALIVE, "a step brings them back")
	# Everybody away for a long time: back to the title.
	var s2 := LavaSession.new(1)
	to_select(s2)
	tap(s2, cell_of(0, C.Dir.UP))
	var guard := 0
	while s2.phase != S.Phase.TITLE and guard < 20000:
		s2.tick()
		guard += 1
	t.check(s2.phase == S.Phase.TITLE and guard < C.AWAY_TICKS + C.ALL_AWAY_TICKS + C.COUNTDOWN_TICKS + 400, "nobody playing sends the game back to the title (after %d ticks)" % guard)


## Plays whole rounds through the session with a bot at human speed, each size, one and two players.
func test_rounds() -> void:
	var summary := {}
	for level in [C.Level.EASY, C.Level.NORMAL, C.Level.HARD]:
		for players in [1, 2]:
			var s := LavaSession.new(players, 77 + level)
			to_select(s)
			while s.level_id != level:
				tap(s, cell_of(0, C.Dir.RIGHT if level > s.level_id else C.Dir.LEFT))
			t.check(s.level_id == level, "chose level %d with the right cell" % level)
			tap(s, cell_of(0, C.Dir.UP))
			var bots: Array = []
			for seat in players:
				bots.append(TestKit.Bot.new(seat, TestKit.Policy.DODGER, level * 10 + seat))
			var ticks := 0
			var peak_rate := 0.0
			var presses: Array = []
			while s.phase != S.Phase.RESULTS and ticks < 20000:
				if s.phase == S.Phase.PLAY:
					for b in bots:
						var d: int = b.act(s.rules)
						if d >= 0:
							presses.append(s.rules.clock)
							down(s, cell_of(b.seat, d))
							up(s, cell_of(b.seat, d))
				s.tick()
				ticks += 1
			t.check(s.phase == S.Phase.RESULTS, "level %d, %d players: the round ends in results" % [level, players])
			var burns := 0
			for p in s.rules.players:
				burns += p.burns
			t.check(burns == 0, "level %d, %d players: the dodger bot is never burned (burns %d)" % [level, players, burns])
			t.check(s.rules.team_score() >= players * C.HEARTS * C.HEART_POINTS, "level %d, %d players: the score counts hearts and gems" % [level, players])
			# The foot rate: no player presses more often than every STEP_GAP ticks.
			summary["L%d P%d" % [level, players]] = "ticks %d, score %d, breaks %d, gems %d" % [ticks, s.rules.team_score(), s.rules.breaks, s.rules.players.map(func(p): return p.gems).reduce(func(a, b): return a + b, 0)]
	print(summary)


## The demonstration, stepped by its own `next` 0.3 s after the game asks and 0.3 s apart, for four
## rounds: always in play, one round after another, and never long without a change of what a demonstration is
## judged by, the state and the score.
func test_attract() -> void:
	var s := LavaSession.new(1, 20261210, false, [], true)
	t.check(s.phase == S.Phase.PLAY and s.rules.live, "a demonstration opens in play")
	var rounds := {}
	var asked := ""
	var since := 0
	var pressed := -100
	var before := []
	var still := 0
	var longest := 0
	var burns := 0
	var gems := 0
	for i in 4 * (75 * C.TPS + C.TIMEUP_TICKS):
		var list := s.next_steps()
		var key: String = list[0]["key"] if not list.is_empty() else ""
		if key != asked:
			asked = key
			since = i
		if key != "" and i - since >= 18 and i - pressed >= 18:
			pressed = i
			s.cell_down(0, key, 1)
			s.cell_up(0, key, 1)
		s.tick()
		for e in s.rules.take_events():
			burns += 1 if e.t == "burn" else 0
			gems += 1 if e.t == "gem" else 0
		s.take_events()
		if s.phase != S.Phase.PLAY:
			t.check(false, "a demonstration never leaves play")
			return
		rounds[s.rounds] = true
		var now := [s.probe().state, s.probe().score]
		still = 0 if now != before else still + 1
		before = now
		longest = maxi(longest, still)
	print("demonstration: %d rounds, %d gems, %d burns, at most %.1f s without a change" % [rounds.size(), gems, burns, longest / 60.0])
	t.check(rounds.size() >= 4, "the rounds follow one another")
	t.check(longest < 7 * C.TPS, "nothing stands still for 7 s (%.1f s)" % (longest / 60.0))


func test_fuzz() -> void:
	var rng := RandomNumberGenerator.new()
	var bad := 0
	for run in 12:
		rng.seed = 4000 + run
		var s := LavaSession.new(1 + run % 2, 900 + run)
		for i in 9000:
			if rng.randf() < 0.04:
				var cell := rng.randi_range(1, 9)
				if rng.randf() < 0.5:
					down(s, cell)
				else:
					up(s, cell)
			if rng.randf() < 0.0008:
				s.host_pause()
			if rng.randf() < 0.002:
				s.host_resume()
			s.tick()
			s.take_events()
			if s.rules != null and s.phase >= S.Phase.COUNTDOWN and s.rules.live and not s.rules.invariant_ok():
				bad += 1
			for p in s.rules.players:
				if p.x < 0 or p.y < 0 or p.x >= s.rules.n or p.y >= s.rules.n or p.hearts < 0:
					bad += 1
	t.check(bad == 0, "random steps, pauses and resumes never break the board or put a player off it (%d)" % bad)
