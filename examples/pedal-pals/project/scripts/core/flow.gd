class_name Flow
extends RefCounted
## The order of the screens: title, track choice, warm-up on the grid, countdown, race, finish,
## podium. It owns the RaceSim of the moment and the MatMenu that runs the menu screens, and
## decides nothing about drawing. step() is called once per RaceSim.DT.
##
## Who steps what: the title and the grid are "everyone ready" pages (every seated player's step
## ticks them, and the karts still roll). The track choice and the podium are choose-one menus run
## by the captain, the one the host names, else the first player to step: one tile moves the focus,
## both tiles together confirm it; the others' steps only wave. The race is play.

enum S { TITLE, SELECT, GRID, COUNT, RACE, FINISH, PODIUM }

const SELECT_MAX := 15.0
const SELECT_GRACE := 1.0
const GRID_MIN := 4.0
const GRID_MAX := 10.0
const GRID_WAIT_LIMIT := 40.0
const GRID_READY_STROKES := 6
## A rider who makes no stroke for this long in the race sees the foot cue again.
const REMIND_AFTER := 3.0
const COUNT_TIME := 3.0
const FINISH_TIME := 3.2
const PODIUM_PROMPT := 2.5
const OPT_AGAIN := "again"
const OPT_PICK := "pick"
const PODIUM_IDLE := 60.0
const NOBODY_LIMIT := 15.0
## The demonstration: its track, a seed that lays the items out the same every time, and how far ahead
## of a kart (in track units) its rider looks for an item: about two seconds, enough for the two steps.
const ATTRACT_TRACK := 2
const ATTRACT_SEED := 1
const ATTRACT_LOOK := 330.0

var state := S.TITLE
var t := 0.0
var players := 4
var seed_base := 1
var round_no := 0
var choice := 0
var clock := 0.0
var menu: MatMenu
var groups: Array[int] = [] ## the mat group of each player; see MP.groups_by_player()
var waves := {} ## seat -> flow clock of its latest wave
var sim: RaceSim
var events: Array[Dictionary] = []
var results: Array[Dictionary] = []
var last_track := -1
var _count_shown := -1
var _select_age := 0.0
var _host_captain := -1
## The game shows itself with nobody on the mat (MotionPad.attract): one race after another, without
## the title, the menus, the warm-up, the countdown and the podium.
var attract := false


## `seated` lists the seat numbers of the people on the mat; empty means seats 0 to player_count - 1.
func _init(player_count: int, seed_value: int, seated: Array[int] = [], player_groups: Array[int] = [], p_attract := false) -> void:
	players = clampi(player_count, 1, 4)
	seed_base = seed_value
	groups = player_groups
	var seats: Array[int] = seated
	if seats.is_empty():
		for i in players:
			seats.append(i)
	menu = MatMenu.new(MatMenu.preset_seats("pairs4", seats, groups), [], "ready")
	menu.groups = groups
	attract = p_attract
	if attract:
		seed_base = ATTRACT_SEED
		_show_race()
	else:
		_enter_title()


func take_events() -> Array[Dictionary]:
	var out := events
	events = []
	return out


func track_id() -> String:
	return sim.track.id if sim != null else TrackData.IDS[choice]


func feed(e: Dictionary) -> void:
	var down: bool = e.get("type", "") == "down"
	var player: int = e.get("player", -1)
	match state:
		S.TITLE:
			sim.feed(e)
			_act(menu.feed(_menu_event(e)))
		S.GRID:
			sim.feed(e)
			# A seat ticks the warm-up once it has pedalled enough to have the idea.
			if not down or (player >= 0 and player < sim.racers.size() and sim.racers[player].strokes >= GRID_READY_STROKES):
				_act(menu.feed(_menu_event(e)))
		S.COUNT, S.RACE, S.FINISH:
			sim.feed(e)
		S.SELECT:
			if not down or _select_age >= SELECT_GRACE:
				_act(menu.feed(_menu_event(e)))
		S.PODIUM:
			if not down or t >= PODIUM_PROMPT:
				_act(menu.feed(_menu_event(e)))


## A touch or click on a menu option, or on the page itself where it is an "everyone ready" page.
func pointer(id: String) -> void:
	match state:
		S.TITLE:
			_act(menu.pointer(id))
		S.GRID:
			if sim.awake_count() > 0:
				_act(menu.pointer(id))
		S.SELECT:
			if _select_age >= SELECT_GRACE:
				_act(menu.pointer(id))
		S.PODIUM:
			if t >= PODIUM_PROMPT:
				_act(menu.pointer(id))


## A hand picked a captain (a touch on that player's badge). A captain the host named is changed in
## the host, or the two would disagree.
func set_captain(seat: int) -> void:
	if _host_captain < 0:
		_act(menu.set_captain(seat))


## The host named a captain (a player index) or nobody (-1). It holds at once, in a race too.
func host_captain(player: int) -> void:
	if player == _host_captain:
		return
	_host_captain = player
	menu.host_named = player >= 0
	_act(menu.set_captain(player))


## The number the captain wears: their mat group's, as on their marker and pill (a player's index
## is not that when someone else holds the first group). 0 before anyone leads.
func captain_number() -> int:
	return menu.group_of(menu.captain) + 1 if menu.captain >= 0 else 0


## The hint bar as one line of words, in the menu's language (menu.lang), written from the
## captain's scheme.
func hint_line() -> String:
	return menu.idle_text() if menu.idle_hint() else menu.hint()


## The hint bar as entries (MatMenu.hint_items), in the menu's language. Each entry carries the
## captain's own tiles with the ones to step lit.
func hint_items() -> Array[Dictionary]:
	if menu.idle_hint():
		var text := menu.idle_text()
		var only: Array[Dictionary] = [{ "key": "", "glyph": {}, "word": text, "text": text }]
		return only
	return menu.hint_items()


## The steps that would help now by the rules, shown on the screen or not, for the simulated players
## of `mpstudio playtest --play` (window.__probe().next): { "player", "key" }, without a key when
## either tile will do. Changing lanes is left out but in a demonstration: of the simulated players
## only the quickest, which is the one that steps there, steps twice on one tile within DOUBLE_MAX.
## The podium names nothing, so that the race's numbers stay.
func next_steps() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	match state:
		S.TITLE:
			for seat in menu.seated():
				if not menu.changed() and not menu.ticks().has(seat):
					out.append({ "player": seat })
		S.SELECT:
			if _select_age < SELECT_GRACE or menu.changed():
				return out
			if menu.captain < 0:
				for seat in menu.seated():
					out.append({ "player": seat })
			else:
				for key in [menu.roles()["prev"], menu.roles()["next"]]:
					out.append({ "player": menu.captain, "key": key })
		S.GRID, S.COUNT, S.RACE:
			for seat in menu.seated():
				var r := sim.racers[seat]
				# On the grid strokes past the warm-up fade before GO; those of the countdown do not.
				var lane := _wanted_lane(r) if attract else r.lane_target
				if not r.finished and lane != r.lane_target:
					# One foot twice, quickly, goes that foot's way: the page's own player steps fast enough for it.
					out.append({ "player": seat, "key": "left" if lane < r.lane_target else "right" })
				elif not r.finished and (state != S.GRID or r.strokes < GRID_READY_STROKES):
					out.append({ "player": seat } if r.last_foot < 0 else { "player": seat, "key": "right" if r.last_foot == 0 else "left" })
	return out


## The lane a rider of the demonstration heads for: that of the next boost or bubble, else one without a
## puddle. The one they are in when nothing is near.
func _wanted_lane(r: Racer) -> int:
	if r.s < 0.0:
		return r.lane_target
	var length := sim.track.length
	var at := fposmod(r.s, length)
	var nearest := ATTRACT_LOOK
	var want := r.lane_target
	for it in sim.items:
		var ahead := fposmod(float(it["s"]) - at, length)
		if ahead < nearest and it["kind"] != ItemLayout.PUDDLE and (it["kind"] != ItemLayout.BUBBLE or sim.clock >= float(it["back_t"])):
			nearest = ahead
			want = it["lane"]
	if nearest < ATTRACT_LOOK:
		return want
	var wet := {}
	for it in sim.items:
		if it["kind"] == ItemLayout.PUDDLE and fposmod(float(it["s"]) - at, length) < ATTRACT_LOOK:
			wet[int(it["lane"])] = true
	if wet.has(want):
		for lane in [1, 0, 2]:
			if not wet.has(lane):
				return lane
	return want


## What a demonstration is judged by beside the state: how far the karts have come, all together. It
## stands still when they do.
func distance() -> int:
	var sum := 0.0
	for r in sim.racers:
		sum += maxf(0.0, r.s)
	return int(sum / 10.0)


func _menu_event(e: Dictionary) -> Dictionary:
	return { "type": e.get("type", ""), "player": e.get("player", -1), "key": str(e.get("key", "")) }


func _act(menu_events: Array[Dictionary]) -> void:
	for e in menu_events:
		match e["type"]:
			"wave":
				waves[e["player"]] = clock
				events.append({ "kind": "wave", "seat": e["player"] })
			"captain":
				events.append({ "kind": "captain", "seat": e["player"], "changed": e["changed"] })
			"move":
				choice = menu.focus_index if state == S.SELECT else choice
				events.append({ "kind": "choose" })
			"confirm":
				if state == S.SELECT:
					choice = TrackData.IDS.find(e["id"])
					_enter_grid()
				elif state == S.PODIUM and e["id"] == OPT_AGAIN:
					choice = last_track
					_enter_grid()
				elif state == S.PODIUM:
					choice = (last_track + 1) % TrackData.IDS.size()
					_enter_select()
				return
			"allReady":
				if state == S.TITLE:
					_enter_select()
					return
				if state == S.GRID and sim.awake_count() > 0 and (t >= GRID_MIN or e["forced"]):
					_goto(S.COUNT)
					return


func step() -> void:
	t += RaceSim.DT
	clock += RaceSim.DT
	_act(menu.tick(RaceSim.DT * 1000.0))
	if sim != null and state != S.SELECT and state != S.PODIUM:
		sim.step()
		for e in sim.take_events():
			events.append(e)
	match state:
		S.TITLE:
			pass
		S.SELECT:
			_select_age += RaceSim.DT
			if _select_age >= SELECT_MAX:
				_enter_grid()
		S.GRID:
			var awake := sim.awake_count()
			var ready := awake > 0
			for r in sim.racers:
				if r.awake and r.strokes < GRID_READY_STROKES:
					ready = false
			if (ready and t >= GRID_MIN) or (awake > 0 and t >= GRID_MAX):
				_goto(S.COUNT)
			elif awake == 0 and t >= GRID_WAIT_LIMIT:
				_enter_title()
		S.COUNT:
			var n := 3 - int(floor(t))
			if n != _count_shown and n >= 1:
				_count_shown = n
				events.append({ "kind": "count", "n": n })
			if t >= COUNT_TIME:
				sim.go()
				for e in sim.take_events():
					events.append(e)
				_goto(S.RACE)
		S.RACE:
			if sim.mode == RaceSim.Mode.DONE:
				_finish_results()
				_goto(S.FINISH)
			elif sim.awake_count() == 0 and sim.time >= NOBODY_LIMIT:
				_enter_title()
		S.FINISH:
			if t >= FINISH_TIME:
				if attract:
					_show_race()
				else:
					_enter_podium()
		S.PODIUM:
			if t >= PODIUM_IDLE:
				_enter_title()


func _goto(next: S) -> void:
	state = next
	t = 0.0


func _enter_title() -> void:
	sim = RaceSim.new("meadow", seed_base, players, true, groups)
	menu.set_page([], "ready")
	_goto(S.TITLE)


func _enter_select() -> void:
	_select_age = 0.0
	menu.set_page(TrackData.IDS.duplicate(), "choose", choice)
	_goto(S.SELECT)


func _enter_podium() -> void:
	menu.set_page([OPT_AGAIN, OPT_PICK], "choose", 0)
	_goto(S.PODIUM)


func _enter_grid() -> void:
	round_no += 1
	last_track = choice
	sim = RaceSim.new(TrackData.IDS[choice], seed_base + round_no * 7919, players, false, groups)
	_count_shown = -1
	menu.set_page([], "ready")
	_goto(S.GRID)


## A race of the demonstration, off at once: every kart is awake already.
func _show_race() -> void:
	choice = ATTRACT_TRACK
	_enter_grid()
	for seat in menu.seated():
		sim.racers[seat].awake = true
	sim.go()
	_goto(S.RACE)


func _finish_results() -> void:
	results = []
	var place := 0
	for seat in sim.ranking():
		var r := sim.racers[seat]
		results.append({ "seat": seat, "group": r.group, "place": place, "time": r.finish_time if r.finished else -1.0,
			"finished": r.finished, "awake": r.awake })
		place += 1
