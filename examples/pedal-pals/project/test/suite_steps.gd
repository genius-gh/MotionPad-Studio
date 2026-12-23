extends RefCounted
## The two lists simulated players read (`mpstudio playtest --play`): Flow.next_steps(), the steps
## that would help, and Hud.prompts(), the steps the screen asks for. Both on every screen, for two
## to four players, with an empty seat, a captain the host names, and while the game is paused.

const D := preload("res://test/driver.gd")
const DT := RaceSim.DT


func _step(flow: Flow, hud: Hud, seconds: float) -> void:
	for i in int(round(seconds / DT)):
		flow.step()
		hud.clock += DT


func _down(flow: Flow, player: int, key: String, t := 0.0) -> void:
	flow.feed({ "type": "down", "player": player, "key": key, "t": t })


func _hud(flow: Flow) -> Hud:
	var hud := Hud.new()
	hud.flow = flow
	return hud


func _any(seats: Array) -> Array:
	return seats.map(func(seat: int) -> Dictionary: return { "player": seat })


func _both(seat: int) -> Array:
	return [{ "player": seat, "key": "left" }, { "player": seat, "key": "right" }]


## True when the simulated players can read the list: seated players only, their own two tiles, and
## no more than two entries for anybody's two feet.
func _readable(flow: Flow, list: Array) -> bool:
	var feet := {}
	for e in list:
		if not flow.menu.seated().has(e["player"]) or e.get("key", "left") not in ["left", "right"] or e.size() > 2:
			return false
		feet[e["player"]] = int(feet.get(e["player"], 0)) + 1
	return feet.values().all(func(n: int) -> bool: return n <= 2)


func run(h: RefCounted) -> void:
	_title(h)
	_select(h)
	_grid_and_race(h)
	_reminder(h)
	_podium(h)
	for players in [2, 3, 4]:
		_play_by(h, players, "next")
		_play_by(h, players, "shown")


func _title(h: RefCounted) -> void:
	var flow := Flow.new(4, 5)
	var hud := _hud(flow)
	h.check(flow.next_steps() == _any([0, 1, 2, 3]) and hud.prompts() == _any([0, 1, 2, 3]), "the title asks every player for a step on any tile, and that is what starts")
	_down(flow, 2, "left")
	h.check(flow.next_steps() == _any([0, 1, 3]) and hud.prompts() == _any([0, 1, 3]), "a player whose card is ticked is asked no more")
	flow.host_captain(0)
	h.check(flow.menu.changed() and flow.next_steps().is_empty(), "right after a change of captain a step ticks nobody")
	hud.paused = true
	h.check(hud.prompts().is_empty(), "the pause covers the title and asks for nothing")
	hud.free()
	var gap := Flow.new(3, 5, [0, 2] as Array[int])
	hud = _hud(gap)
	h.check(gap.next_steps() == _any([0, 2]) and hud.prompts() == _any([0, 2]), "a seat nobody is on is asked for nothing")
	hud.free()


func _select(h: RefCounted) -> void:
	var flow := Flow.new(3, 5)
	var hud := _hud(flow)
	flow.host_captain(1)
	for seat in 3:
		_down(flow, seat, "left", 400.0 * seat)
	flow.step()
	h.check(flow.state == Flow.S.SELECT, "on the track choice")
	h.check(flow.next_steps().is_empty() and hud.prompts() == _both(1), "the hint bar shows the captain the host named both tiles while the first second of steps does nothing")
	_step(flow, hud, Flow.SELECT_GRACE + 0.1)
	h.check(flow.next_steps() == _both(1) and hud.prompts() == _both(1), "then both of the captain's tiles together go on")
	hud.paused = true
	h.check(hud.prompts().is_empty(), "paused, the track choice asks for nothing")
	hud.paused = false
	flow.host_captain(2)
	h.check(flow.next_steps().is_empty(), "right after a change of captain a step does nothing")
	_step(flow, hud, 1.6)
	h.check(flow.next_steps() == _both(2) and hud.prompts() == _both(2), "then it is the new captain's two tiles")
	flow.host_captain(-1)
	h.check(flow.next_steps() == _any([0, 1, 2]) and hud.prompts() == _any([0, 1, 2]), "with no captain the first of them to step leads")
	hud.free()
	# A captain who stands still, and another player who steps: the bar then says to change it by hand.
	var idle := Flow.new(2, 5)
	hud = _hud(idle)
	_down(idle, 0, "left")
	_down(idle, 1, "left", 400.0)
	idle.step()
	idle.menu.tick(21000.0)
	_step(idle, hud, Flow.SELECT_GRACE + 0.1)
	_down(idle, 1, "left", 30000.0)
	h.check(idle.menu.idle_hint() and hud.prompts().is_empty() and idle.next_steps() == _both(0), "the bar that says to change the captain by hand asks for no step")
	idle.menu.set_page(["a", "b"])
	h.check(not idle.menu.idle_hint(), "and goes with its page")
	hud.free()


func _grid_and_race(h: RefCounted) -> void:
	var flow := Flow.new(3, 5)
	var hud := _hud(flow)
	for seat in 3:
		_down(flow, seat, "left", 400.0 * seat)
	flow.step()
	_step(flow, hud, Flow.SELECT_GRACE + 0.1)
	flow.pointer("meadow")
	h.check(flow.state == Flow.S.GRID, "on the grid")
	h.check(flow.next_steps() == _any([0, 1, 2]) and hud.prompts() == _any([0, 1, 2]), "every card says to step to start")
	_down(flow, 0, "left", 10000.0)
	h.check(flow.next_steps()[0] == { "player": 0, "key": "right" }, "after a left foot the right one is a stroke")
	for at in [0.0, 0.7, 1.3]:
		hud.clock = at
		h.check(hud.prompts()[0] == { "player": 0, "key": "right" }, "and the card lights the right one, whatever the clock says (%.1f s)" % at)
	_down(flow, 0, "left", 10600.0)
	h.check(hud.prompts()[0] == { "player": 0, "key": "right" }, "the same foot again is no stroke, and the right one stays lit")
	_down(flow, 0, "right", 11000.0)
	h.check(hud.prompts()[0] == { "player": 0, "key": "left" }, "after the right foot it is the left one")
	for i in Flow.GRID_READY_STROKES - 2:
		_down(flow, 0, "left" if i % 2 == 0 else "right", 11500.0 + 500.0 * i)
	h.check(flow.sim.racers[0].strokes == Flow.GRID_READY_STROKES and flow.next_steps() == _any([1, 2]) and hud.prompts() == _any([1, 2]), "a player who has the idea is asked no more")
	_step(flow, hud, Flow.GRID_MIN + 0.1)
	h.check(flow.state == Flow.S.COUNT, "in the countdown")
	h.check(flow.next_steps() == [{ "player": 0, "key": "left" }, { "player": 1 }, { "player": 2 }], "a stroke in the countdown is speed at GO")
	h.check(hud.prompts() == _any([1, 2]), "but only the players who still sleep are asked for one")
	_step(flow, hud, Flow.COUNT_TIME)
	h.check(flow.state == Flow.S.RACE, "in the race")
	_down(flow, 1, "right", 30000.0)
	h.check(flow.next_steps() == [{ "player": 0, "key": "left" }, { "player": 1, "key": "left" }, { "player": 2 }], "in the race the other foot than the last one helps")
	h.check(hud.prompts() == _any([2]), "the race asks nobody for a step but a player who still sleeps")
	flow.sim.racers[1].finished = true
	h.check(flow.next_steps() == [{ "player": 0, "key": "left" }, { "player": 2 }], "nothing helps a kart that is home")
	hud.paused = true
	h.check(hud.prompts().is_empty(), "paused, the race asks for nothing")
	hud.free()


## The cue that comes back in the race for a player who has made no stroke for a while. Three seats,
## and nobody on the middle one.
func _reminder(h: RefCounted) -> void:
	var flow := Flow.new(3, 5, [0, 2] as Array[int])
	var hud := _hud(flow)
	flow.pointer("")
	_step(flow, hud, Flow.SELECT_GRACE + 0.1)
	flow.pointer("meadow")
	for i in Flow.GRID_READY_STROKES:
		for seat in [0, 2]:
			_down(flow, seat, "left" if i % 2 == 0 else "right", 500.0 * i)
	while flow.state != Flow.S.RACE and flow.clock < 30.0:
		_step(flow, hud, DT)
	h.check(flow.state == Flow.S.RACE and hud.prompts().is_empty(), "players who stood ready through the countdown see no cue at GO")
	_step(flow, hud, 2.9)
	h.check(hud.prompts().is_empty(), "nor for 3 s after it")
	_step(flow, hud, 0.2)
	h.check(hud.prompts() == [{ "player": 0, "key": "left" }, { "player": 2, "key": "left" }], "then each card lights the foot to step next, and the empty seat's none (%s)" % [hud.prompts()])
	_down(flow, 0, "left", 40000.0)
	h.check(hud.prompts() == [{ "player": 2, "key": "left" }], "a stroke puts it out, for that player alone")
	flow.sim.racers[2].slow_t = RaceSim.PUDDLE_TIME
	h.check(hud.prompts() == [{ "player": 2, "key": "left" }], "it stays in a puddle, where a stroke still counts")
	flow.sim.racers[2].finished = true
	h.check(hud.prompts().is_empty(), "a kart that is home gets none")
	for i in 8:
		_step(flow, hud, 0.4)
		_down(flow, 0, "left", 40400.0 + 400.0 * i)
	h.check(hud.prompts() == [{ "player": 0, "key": "right" }], "stamping on one foot is no pedalling: the cue shows the other one")
	hud.paused = true
	h.check(hud.prompts().is_empty(), "paused, it asks for nothing")
	hud.paused = false
	var seen := false
	for i in 8:
		_down(flow, 0, "right" if i % 2 == 0 else "left", 50000.0 + 2900.0 * i)
		for n in int(2.9 / DT):
			_step(flow, hud, DT)
			seen = seen or not hud.prompts().is_empty()
	h.check(flow.state == Flow.S.RACE and not seen, "a player who pedals, however slowly, never sees it")
	_step(flow, hud, 0.3)
	h.check(not hud.prompts().is_empty(), "until they stop")
	flow.sim.mode = RaceSim.Mode.DONE
	flow.step()
	h.check(flow.state == Flow.S.FINISH and hud.prompts().is_empty(), "once the race is over nobody is asked to pedal")
	hud.free()


func _podium(h: RefCounted) -> void:
	var flow := Flow.new(2, 5)
	var hud := _hud(flow)
	_down(flow, 1, "left")
	_down(flow, 0, "left", 400.0)
	flow.step()
	flow.sim.mode = RaceSim.Mode.DONE
	flow.state = Flow.S.RACE
	flow.step()
	h.check(flow.state == Flow.S.FINISH and flow.next_steps().is_empty() and hud.prompts().is_empty(), "the finish asks for nothing")
	_step(flow, hud, Flow.FINISH_TIME + 0.1)
	h.check(flow.state == Flow.S.PODIUM and flow.next_steps().is_empty(), "on the podium nothing more helps the race that is over")
	h.check(hud.prompts() == _both(1), "while the hint bar shows its captain how to go on")
	hud.free()


## A whole game stepped only by one of the lists, half a second between a player's steps. By `next`
## it reaches the podium; by `shown` it reaches the race and creeps on there, a stroke each time the
## cue comes back. Each list is readable all the way and changes with what happens, never with the frames.
func _play_by(h: RefCounted, players: int, which: String) -> void:
	var flow := Flow.new(players, 5)
	var hud := _hud(flow)
	var last := {}
	var told := []
	var changes := 0
	var steps := 0
	var states: Array[int] = [flow.state]
	var readable := true
	for i in int(200.0 / DT):
		var now := float(i) * DT
		var list := flow.next_steps() if which == "next" else hud.prompts()
		readable = readable and _readable(flow, list)
		if list != told:
			told = list
			changes += 1
		var due := {}
		for e in list:
			var seat: int = e["player"]
			if due.has(seat) or now - float(last.get(seat, -1.0)) >= 0.5:
				due[seat] = true
				last[seat] = now
				steps += 1
				_down(flow, seat, e.get("key", "left"), now * 1000.0)
		flow.step()
		hud.clock += DT
		if flow.state != states[-1]:
			states.append(flow.state)
		if flow.state == Flow.S.PODIUM:
			break
	h.check(readable, "%d players by %s: every entry can be read" % [players, which])
	# The race's cue comes and goes, two changes for one step.
	h.check(changes <= steps * (2 if which == "shown" else 1) + states.size() + 2, "%d players by %s: the list changed %d times over %d steps" % [players, which, changes, steps])
	if which == "next":
		h.check(states == [Flow.S.TITLE, Flow.S.SELECT, Flow.S.GRID, Flow.S.COUNT, Flow.S.RACE, Flow.S.FINISH, Flow.S.PODIUM], "%d players: doing what helps goes from the title to the podium (%s)" % [players, states])
		h.check(flow.results.all(func(r: Dictionary) -> bool: return r["finished"]), "%d players: and everybody finishes" % players)
	else:
		h.check(states.slice(0, 5) == [Flow.S.TITLE, Flow.S.SELECT, Flow.S.GRID, Flow.S.COUNT, Flow.S.RACE], "%d players: doing what the screen asks reaches the race (%s)" % [players, states])
	hud.free()
