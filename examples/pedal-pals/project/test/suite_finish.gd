extends RefCounted
## Finish order, the end of the race, absent players.

const D := preload("res://test/driver.gd")


func _finish_now(sim: RaceSim, seat: int, lead: float) -> void:
	var r := sim.racers[seat]
	r.awake = true
	r.s = sim.track.length * float(sim.laps) - lead
	r.prev_s = r.s
	r.v = 100.0
	r.power = 0.5


func run(h: RefCounted) -> void:
	var sim := D.clear_sim("meadow", 4)
	_finish_now(sim, 2, 30.0)
	_finish_now(sim, 0, 120.0)
	_finish_now(sim, 3, 400.0)
	_finish_now(sim, 1, 800.0)
	for i in 1200:
		sim.racers[0].power = 0.5
		sim.racers[1].power = 0.5
		sim.racers[2].power = 0.5
		sim.racers[3].power = 0.5
		sim.step()
	var order := sim.ranking()
	h.check(str(order) == "[2, 0, 3, 1]", "finish order follows who crossed first (%s)" % str(order))
	h.check(sim.mode == RaceSim.Mode.DONE, "the race is done when everyone awake has finished")
	h.check(sim.racers[2].finish_time < sim.racers[0].finish_time, "finish times agree with the order")
	h.check(sim.racers[2].finish_time <= sim.time, "a finish time is never in the future")
	var before := sim.racers[0].strokes
	sim.feed({ "type": "down", "player": 0, "key": "left", "t": 1.0e6 })
	h.check(sim.racers[0].strokes == before, "no stroke counts after the end")

	var tie := D.clear_sim("meadow", 2)
	_finish_now(tie, 0, 50.0)
	_finish_now(tie, 1, 50.0)
	for i in 120:
		tie.step()
	h.check(str(tie.ranking()) == "[0, 1]", "a dead heat goes to the lower seat, always the same way")

	var sleepy := D.clear_sim("meadow", 4)
	_finish_now(sleepy, 0, 100.0)
	_finish_now(sleepy, 2, 300.0)
	for i in 600:
		sleepy.racers[0].power = 0.5
		sleepy.racers[2].power = 0.5
		sleepy.step()
	h.check(sleepy.mode == RaceSim.Mode.DONE, "seats that never stepped do not hold the race")
	var o := sleepy.ranking()
	h.check(o[0] == 0 and o[1] == 2 and (o[2] == 1 or o[2] == 3), "absent seats are ranked last (%s)" % str(o))
	h.check(not sleepy.racers[1].awake and not sleepy.racers[1].finished, "an absent kart stays where it was")

	var limit := D.clear_sim("meadow", 2)
	_finish_now(limit, 0, 40.0)
	limit.racers[1].awake = true
	limit.racers[1].s = 500.0
	limit.racers[1].power = 0.0
	D.play(limit, [], 40.0)
	h.check(limit.mode == RaceSim.Mode.DONE, "a slow kart does not hold the race for ever")
	h.check(limit.time - limit.first_finish >= RaceSim.WAIT_AFTER_FIRST - 0.1 and limit.time - limit.first_finish < RaceSim.WAIT_AFTER_FIRST + 0.5, "the wait after the first finisher is as long as set")
	h.check(str(limit.ranking()) == "[0, 1]", "the unfinished kart is ranked behind")

	var late := D.clear_sim("meadow", 3)
	_finish_now(late, 0, 100.0)
	for i in 30:
		late.step()
	late.feed({ "type": "down", "player": 2, "key": "right", "t": 9000.0 })
	h.check(late.racers[2].awake and late.racers[2].s < 0.0, "a player who joins late starts from the grid")
	D.play(late, D.pedal(2, 1.0, 30.0, 1.5), 25.0, 1.0)
	h.check(late.racers[2].s > 0.0, "and rolls on from there")

	var grid := RaceSim.new("meadow", 3, 4)
	D.play(grid, D.pedal(0, 0.1, 20.0, 1.8), 20.0)
	h.check(grid.racers[0].s <= RaceSim.GATE_S + 0.001, "the gate holds a kart on the grid before the start")
	grid.go()
	D.play(grid, D.pedal(0, 20.0, 30.0, 1.8), 10.0, 20.0)
	h.check(grid.racers[0].s > 100.0, "after GO the gate is open")
	h.check(grid.racers[0].lap == 0 and grid.time > 9.0, "the race clock starts at GO")
