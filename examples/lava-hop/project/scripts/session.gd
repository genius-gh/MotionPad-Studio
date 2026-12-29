class_name LavaSession
extends RefCounted
## The flow around the board: title, difficulty select, countdown, the round, results. It takes
## cell events and a 1/60 s tick and holds no nodes, so dev/test_session.gd can play whole
## sessions headless. Pause, resume and players who step away are handled here too.
## The difficulty select and the results are menus run by a MatMenu: the captain (the one the host
## names, else the first seated player to step) moves, confirms and goes back with their feet; the
## other player's steps only wave. Anyone can also pick an option by pointer. Title, countdown and
## play are not menus.

enum Phase { TITLE, SELECT, COUNTDOWN, PLAY, RESULTS }
const PHASE_NAMES := ["title", "select", "countdown", "play", "results"]

var phase := Phase.TITLE
var phase_ticks := 0
var level_id := LavaConfig.Level.NORMAL
## How many players the host seated (1 or 2).
var host_seats := 1
## True when a host with a lobby supplied the seated list: the lobby's check-in is then the only
## authority on who plays, so nobody joins by stepping and a step on an unseated cell is ignored
## outright (no join, no wave, nothing drawn for that seat). Without a host (the bare page, the
## keyboard preview) there is no lobby, so the other seat can still join by stepping.
var seats_final := false
## The game shows itself with nobody on the mat (MotionPad.attract): one round after another, without
## the title, the menus, the countdown and the results.
var attract := false
var joined := [true, false]
var joined_by_step := [false, false]
## The board in use: a self-playing demo behind title and select, the round from the countdown on.
var rules: LavaRules
var seed_value := 20261210
var rounds := 0
var held := {}
var paused := false
var resume_left := 0
var menu: MatMenu
## The group each seat looks like, indexed by seat; an empty seat takes the look nobody stands on.
var looks: Array[int] = [0, 1]
var events: Array = []
var best := 0
var new_best := false

var _idle := 0
var _all_away := 0
var _timeup := -1
var _leave_sent := false
var _host_captain := -1


## `p_groups` is the mat group of each seated player (MP.groups_by_player()); the number, colour and
## shape of a player follow it, while the player index keeps deciding steps and rules.
func _init(p_host_seats := 1, p_seed := 20261210, p_seats_final := false, p_groups: Array[int] = [], p_attract := false) -> void:
	host_seats = clampi(p_host_seats, 1, 2)
	var first := p_groups[0] if p_groups.size() > 0 else 0
	var second: int = p_groups[1] if p_groups.size() > 1 else (1 - first if first < 2 else 1)
	looks = [first, second]
	seats_final = p_seats_final
	seed_value = p_seed
	joined[1] = host_seats >= 2
	menu = MatMenu.new(MatMenu.preset_seats("cross2", _joined_seats(), looks), [], "choose", -1, {}, {}, LavaText.lang)
	menu.groups = looks
	attract = p_attract
	if attract:
		_show_round()
	else:
		_goto(Phase.TITLE)


func take_events() -> Array:
	var e := events
	events = []
	return e


func joined_count() -> int:
	return (1 if joined[0] else 0) + (1 if joined[1] else 0)


func _joined_seats() -> Array[int]:
	var out: Array[int] = []
	for seat in 2:
		if joined[seat]:
			out.append(seat)
	return out


## Who runs the menus, or -1 while nobody has stepped yet.
func captain() -> int:
	return menu.captain


## True when the crown is shown: two seated players and someone leading.
func marker() -> bool:
	return menu.show_marker()


func phase_name() -> String:
	return "paused" if paused else PHASE_NAMES[phase]


func _goto(p: int) -> void:
	phase = p
	phase_ticks = 0
	_idle = 0
	_all_away = 0
	_timeup = -1
	_leave_sent = false
	match p:
		Phase.TITLE:
			menu.set_page([])
			_demo()
		Phase.SELECT:
			menu.set_page(LavaConfig.LEVEL_IDS, "choose", level_id)
			_demo()
		Phase.COUNTDOWN:
			menu.set_page([])
			rules = LavaRules.new(level_id, seed_value + rounds * 7919)
			for seat in 2:
				if joined[seat]:
					rules.add_player(seat)
		Phase.PLAY:
			rules.start()
		Phase.RESULTS:
			rounds += 1
			if joined_by_step[1] and rules.hopper(1) != null and rules.hopper(1).presses == 0:
				joined[1] = false
				joined_by_step[1] = false
				menu.set_seat(1, [])
			menu.set_page(LavaConfig.RESULT_IDS, "choose", 0)
			var score := rules.team_score()
			new_best = score > best
			best = maxi(best, score)
	events.append({"t": "phase", "phase": p})


## A round of the demonstration, under pressure from its first second.
func _show_round() -> void:
	level_id = LavaConfig.ATTRACT_LEVEL
	rules = LavaRules.new(level_id, LavaConfig.ATTRACT_SEED + rounds * 7919, LavaConfig.ATTRACT_RAMP)
	for seat in _joined_seats():
		rules.add_player(seat)
	_goto(Phase.PLAY)
	# As in the middle of a round: the first gem and the first crack come at once.
	rules.gem_timer = 1
	rules.next_plan = LavaConfig.TPS


func _demo() -> void:
	rules = LavaRules.new(level_id, seed_value + 1 + rounds, 0.35)
	rules.start()


func _join(seat: int) -> void:
	if joined[seat] or seats_final:
		return
	joined[seat] = true
	joined_by_step[seat] = true
	menu.set_seat(seat, MatMenu.CROSS_NAMES)
	if rules != null and phase == Phase.COUNTDOWN:
		rules.add_player(seat)
	events.append({"t": "join", "seat": seat})


# --- input --------------------------------------------------------------------------------

## The seat (player index) and Dir a step belongs to, or [] when it belongs to nobody. The
## runtime's player and position name decide; only a step with no player is looked up by cell, and
## only while no lobby seated the players.
func _who(player: int, key: String, cell: int) -> Array:
	if player >= 0:
		var dir := LavaConfig.DIR_KEY.find(key)
		if player > 1 or dir < 0:
			return []
		return [player, dir]
	if seats_final:
		return []
	return LavaConfig.UNSEATED_CELLS.get(cell, [])


## Which actions of a seat a foot is on now: Dir -> true.
func held_dirs(seat: int) -> Dictionary:
	var out := {}
	for dir in 4:
		if held.has(seat * 4 + dir):
			out[dir] = true
	return out


func cell_down(player: int, key: String, cell: int) -> void:
	var who := _who(player, key, cell)
	if paused or who.is_empty():
		return
	var seat: int = who[0]
	var dir: int = who[1]
	if seats_final and not joined[seat]:
		return
	held[seat * 4 + dir] = true
	_idle = 0
	match phase:
		Phase.TITLE:
			if phase_ticks >= LavaConfig.TITLE_LOCK_TICKS:
				if not joined[seat]:
					_join(seat)
				elif menu.captain < 0:
					_run_menu(menu.feed(_step("down", seat, dir)))
				events.append({"t": "start"})
				_goto(Phase.SELECT)
		Phase.SELECT:
			if not joined[seat]:
				_join(seat)
				return
			_menu_step(seat, dir)
		Phase.COUNTDOWN:
			if joined[seat]:
				rules.press(seat, dir)
			else:
				_join(seat)
		Phase.PLAY:
			if joined[seat]:
				rules.press(seat, dir)
		Phase.RESULTS:
			if phase_ticks < LavaConfig.RESULTS_LOCK_TICKS:
				return
			if not joined[seat]:
				_join(seat)
				return
			_menu_step(seat, dir)


func cell_up(player: int, key: String, cell: int) -> void:
	var who := _who(player, key, cell)
	if who.is_empty():
		return
	var seat: int = who[0]
	var dir: int = who[1]
	held.erase(seat * 4 + dir)
	if seats_final and not joined[seat]:
		return
	if (phase == Phase.SELECT or phase == Phase.RESULTS) and not paused:
		_run_menu(menu.feed(_step("up", seat, dir)))


## A touch or click on a difficulty card or a results option, from anyone.
func pointer(id: String) -> void:
	if paused or (phase != Phase.SELECT and phase != Phase.RESULTS):
		return
	_idle = 0
	_run_menu(menu.pointer(id))


## A hand picked who leads (a tap on a seat badge). A captain the host named is changed in the host,
## or the two would disagree.
func set_captain(seat: int) -> void:
	if not paused and joined[seat] and _host_captain < 0:
		_run_menu(menu.set_captain(seat))


## The host named a captain (a player index) or nobody (-1). It holds at once: the player app
## changes the captain while the game is paused.
func host_captain(player: int) -> void:
	if player == _host_captain:
		return
	_host_captain = player
	menu.host_named = player >= 0
	_run_menu(menu.set_captain(player))


func _step(kind: String, seat: int, dir: int) -> Dictionary:
	return {"type": kind, "player": seat, "key": LavaConfig.DIR_KEY[dir]}


func _menu_step(seat: int, dir: int) -> void:
	if seat == menu.captain and dir == LavaConfig.Dir.DOWN:
		events.append({"t": "hold"})
	_run_menu(menu.feed(_step("down", seat, dir)))


func _run_menu(out: Array[Dictionary]) -> void:
	for e in out:
		match e.type:
			"move":
				if phase == Phase.SELECT:
					level_id = LavaConfig.LEVEL_IDS.find(e.focus)
					_demo()
					events.append({"t": "level", "level": level_id})
				else:
					events.append({"t": "move"})
			"confirm":
				if phase == Phase.SELECT:
					level_id = LavaConfig.LEVEL_IDS.find(e.id)
					events.append({"t": "confirm"})
					_goto(Phase.COUNTDOWN)
				elif phase == Phase.RESULTS:
					match e.id:
						"again":
							events.append({"t": "confirm"})
							_goto(Phase.COUNTDOWN)
						"level":
							events.append({"t": "confirm"})
							_goto(Phase.SELECT)
						"leave":
							_leave()
			"back":
				if phase == Phase.SELECT:
					_goto(Phase.TITLE)
				elif phase == Phase.RESULTS:
					_goto(Phase.SELECT)
			"leave":
				_leave()
			"wave":
				events.append({"t": "wave", "seat": e.player})
			"captain":
				events.append({"t": "captain", "seat": e.player, "changed": e.changed})


func _leave() -> void:
	if not _leave_sent:
		_leave_sent = true
		events.append({"t": "leave"})


# --- time ---------------------------------------------------------------------------------

func host_pause() -> void:
	paused = true
	resume_left = 0
	held.clear()
	if rules != null:
		rules.clear_buffers()


func host_resume() -> void:
	if paused:
		resume_left = LavaConfig.RESUME_TICKS
		if phase == Phase.TITLE or phase == Phase.SELECT or phase == Phase.RESULTS:
			resume_left = 1


func tick() -> void:
	if paused:
		if resume_left > 0:
			resume_left -= 1
			if resume_left == 0:
				paused = false
				events.append({"t": "resumed"})
			elif resume_left % LavaConfig.TPS == 0:
				events.append({"t": "resume_count", "left": resume_left / LavaConfig.TPS})
		return
	phase_ticks += 1
	_run_menu(menu.tick(1000.0 / LavaConfig.TPS))
	match phase:
		Phase.TITLE:
			rules.step()
		Phase.SELECT:
			rules.step()
			_idle += 1
			if _idle > LavaConfig.SELECT_IDLE_TICKS:
				_goto(Phase.TITLE)
		Phase.COUNTDOWN:
			rules.step()
			if phase_ticks % LavaConfig.TPS == 1 and phase_ticks <= LavaConfig.COUNTDOWN_TICKS:
				events.append({"t": "count", "n": 3 - phase_ticks / LavaConfig.TPS})
			if phase_ticks >= LavaConfig.COUNTDOWN_TICKS:
				events.append({"t": "go"})
				_goto(Phase.PLAY)
		Phase.PLAY:
			rules.step()
			if rules.over:
				if _timeup < 0:
					_timeup = 0
					events.append({"t": "timeup"})
				_timeup += 1
				if _timeup >= LavaConfig.TIMEUP_TICKS:
					if attract:
						rounds += 1
						_show_round()
					else:
						_goto(Phase.RESULTS)
			elif rules.all_away():
				_all_away += 1
				if _all_away >= LavaConfig.ALL_AWAY_TICKS:
					events.append({"t": "idle_exit"})
					_goto(Phase.TITLE)
			else:
				_all_away = 0


## The steps that would help now by the rules, shown on the screen or not, for the simulated players
## of `mpstudio playtest --play` (window.__probe().next): { player, key }, without a key when any tile
## of that player will do. The results name nothing, so that the round's numbers stay.
func next_steps() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if paused:
		return out
	match phase:
		Phase.TITLE:
			if phase_ticks >= LavaConfig.TITLE_LOCK_TICKS:
				for seat in _joined_seats():
					out.append({"player": seat})
		Phase.SELECT:
			if menu.changed():
				return out
			if menu.captain >= 0:
				out.append({"player": menu.captain, "key": menu.roles()["confirm"]})
			else:
				for seat in _joined_seats():
					out.append({"player": seat})
		Phase.PLAY:
			if rules.over:
				return out
			for p in rules.players:
				if p.mode == LavaConfig.Mode.AWAY:
					out.append({"player": p.seat})
				elif p.mode != LavaConfig.Mode.FALLING:
					var dir := rules.path_dir(p) if attract else rules.helpful_dir(p)
					if dir >= 0:
						out.append({"player": p.seat, "key": LavaConfig.DIR_KEY[dir]})
	return out


func probe() -> Dictionary:
	var danger := PackedStringArray()
	var pos := PackedStringArray()
	var hearts := 0
	if rules != null and phase >= Phase.COUNTDOWN:
		for c in rules.active:
			if rules.state[c] == LavaConfig.Slab.CRACK:
				danger.append("%d,%d" % [c % rules.n, c / rules.n])
		for p in rules.players:
			pos.append("%d,%d:%d" % [p.x, p.y, p.mode])
			hearts += p.hearts
	# Both gems can lie where the hopper cannot get for longer than a demonstration may stand still:
	# there its hops count as going on, too.
	var hops := 0
	if attract:
		for p in rules.players:
			hops += p.hops
	return {
		"state": "%s/%d" % [phase_name(), hops] if attract else phase_name(),
		"score": rules.team_score() if rules != null and phase >= Phase.COUNTDOWN else 0,
		"lives": hearts,
		"players": joined_count(),
		"captain": menu.captain,
		"marker": 1 if menu.show_marker() else 0,
		"level": level_id,
		"size": rules.n if rules != null else 0,
		"danger": ";".join(danger),
		"pos": ";".join(pos),
		"left": (rules.round_ticks - rules.tick) / LavaConfig.TPS if rules != null and rules.live else 0,
	}
