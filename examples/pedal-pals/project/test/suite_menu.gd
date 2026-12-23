extends RefCounted
## The menu screens: the captain, the others' steps, the chord that confirms, the podium menu, the
## "everyone ready" pages, touch. Only the rules (Flow and MatMenu) are tested, no nodes.


func _step(flow: Flow, seconds: float) -> void:
	for i in int(seconds / RaceSim.DT):
		flow.step()


func _down(flow: Flow, player: int, key: String) -> void:
	flow.feed({ "type": "down", "player": player, "key": key, "t": 0.0 })


## Both of a player's tiles at the same moment, then one frame.
func _chord(flow: Flow, player: int) -> void:
	_down(flow, player, "left")
	_down(flow, player, "right")
	flow.step()


func _up(flow: Flow, player: int, key: String) -> void:
	flow.feed({ "type": "up", "player": player, "key": key, "t": 0.0 })


## A flow on the track choice with `captain` leading and the grace over.
func _select(players: int, captain: int) -> Flow:
	var flow := Flow.new(players, 4)
	_down(flow, captain, "left")
	for seat in players:
		if seat != captain:
			_down(flow, seat, "right")
	flow.step()
	_step(flow, Flow.SELECT_GRACE + 0.1)
	return flow


func _kinds(flow: Flow) -> Array[String]:
	var out: Array[String] = []
	for e in flow.take_events():
		out.append(str(e["kind"]))
	return out


func run(h: RefCounted) -> void:
	_title_and_grid(h)
	_select_screen(h)
	_podium_screen(h)
	_hands(h)
	_host_captain(h)
	_texts(h)
	_groups(h)
	_fuzz(h)


## A player's number, colour and shape follow the mat group they stand on; the steps stay with the player.
func _groups(h: RefCounted) -> void:
	var lone := Flow.new(1, 1, [0] as Array[int], [1] as Array[int])
	h.check(lone.sim.racers.size() == 1 and lone.sim.racers[0].group == 1, "a lone player on the second group is one kart wearing group 1")
	h.check(lone.menu.seated() == [0] and lone.menu.marker(0)["number"] == 2 and lone.menu.marker(0)["shape"] == "square", "labelled 2 with the second marker")
	h.check(lone.menu.marker(0)["colour"] == MatMenu.SEAT_FILLS[1], "and the second colour")
	_down(lone, 0, "left")
	h.check(lone.sim.racers[0].awake and lone.sim.racers[0].strokes == 1, "their steps pedal that kart")
	var pair := Flow.new(2, 1, [0, 1] as Array[int], [1, 0] as Array[int])
	h.check(pair.sim.racers[0].group == 1 and pair.sim.racers[1].group == 0, "seats 1,0: the karts follow the groups")
	h.check(pair.menu.marker(0)["number"] == 2 and pair.menu.marker(1)["number"] == 1, "seats 1,0: markers in group order")
	h.check(pair.menu.marker(0)["shape"] == "square" and pair.menu.marker(1)["shape"] == "circle", "seats 1,0: shapes in group order")
	_down(pair, 1, "right")
	h.check(pair.sim.racers[1].awake and not pair.sim.racers[0].awake, "seats 1,0: a step belongs to the player index")
	var old := Flow.new(2, 1)
	h.check(old.menu.marker(1)["number"] == 2 and old.sim.racers[1].group == 1, "no groups from the host: the player index stands in")


func _title_and_grid(h: RefCounted) -> void:
	var flow := Flow.new(3, 1)
	h.check(flow.menu.mode == "ready" and flow.menu.captain == -1, "the title is an everyone-ready page with no captain yet")
	_down(flow, 2, "right")
	h.check(flow.menu.captain == 2, "the first to step leads, whichever seat they are")
	_down(flow, 0, "left")
	h.check(flow.menu.ticks() == [0, 2] and flow.state == Flow.S.TITLE, "each seat's step ticks it; the page waits for the rest")
	_step(flow, 11.0)
	_down(flow, 0, "right")
	h.check(flow.state == Flow.S.TITLE, "a step by someone who is not the captain does not start it after the wait")
	_down(flow, 2, "left")
	h.check(flow.state == Flow.S.SELECT, "after the wait the captain's next step starts with those who ticked")

	var warm := Flow.new(2, 2)
	_down(warm, 0, "left")
	_down(warm, 1, "left")
	_step(warm, Flow.SELECT_GRACE + 0.1)
	_chord(warm, 0)
	h.check(warm.state == Flow.S.GRID and warm.menu.mode == "ready" and warm.menu.ticks().is_empty(), "the grid is an everyone-ready page that starts empty")
	for i in 6:
		_down(warm, 0, "left" if i % 2 == 0 else "right")
		warm.sim.racers[0].last_down_ms = -1.0e6
	h.check(warm.menu.ticks() == [0], "a seat ticks the warm-up once it has the idea (6 strokes), not before")
	_down(warm, 1, "left")
	h.check(warm.menu.ticks() == [0], "one stroke is not enough to tick")

	var touch := Flow.new(2, 3)
	touch.pointer("")
	h.check(touch.state == Flow.S.SELECT, "a touch on the title starts it without anyone stepping")


func _select_screen(h: RefCounted) -> void:
	var flow := Flow.new(4, 5)
	for seat in 4:
		_down(flow, seat, "left")
	_down(flow, 0, "right")
	h.check(flow.state == Flow.S.SELECT and flow.choice == 0, "steps in the first moments of the track choice are ignored")

	flow = _select(4, 1)
	h.check(flow.menu.captain == 1, "the captain from the title is the captain here")
	flow.take_events()
	var before := flow.choice
	for seat in [0, 2, 3]:
		_down(flow, seat, "right")
		_down(flow, seat, "left")
		_down(flow, seat, "right")
	_step(flow, 0.15)
	h.check(flow.choice == before and flow.state == Flow.S.SELECT, "other players' steps, even both tiles at once, never move the cursor or confirm")
	var kinds := _kinds(flow)
	h.check(kinds.count("wave") == 9 and not kinds.has("choose"), "they wave instead (their pill hops), and nothing is chosen")
	h.check(flow.waves.has(2), "and the wave is remembered with its time")
	_step(flow, 6.0)
	h.check(flow.state == Flow.S.SELECT and flow.choice == before, "six quiet seconds do nothing")

	_down(flow, 1, "right")
	_step(flow, 0.15)
	h.check(flow.choice == before + 1, "the captain moves the cursor once the chord window has passed")
	_down(flow, 2, "left")
	_step(flow, 0.05)
	_down(flow, 1, "left")
	_step(flow, 0.15)
	h.check(flow.state == Flow.S.SELECT and flow.choice == before, "another player's step never makes a chord with the captain's")
	_down(flow, 1, "right")
	_step(flow, 0.15)
	_chord(flow, 1)
	h.check(flow.state == Flow.S.GRID and flow.track_id() == TrackData.IDS[before + 1], "the captain's chord confirms the focused track")

	var cap := _select(2, 0)
	_step(cap, Flow.SELECT_MAX)
	h.check(cap.state == Flow.S.GRID, "the overall cap starts the race even if the captain never steps")

	var held := _select(2, 0)
	_down(held, 0, "right")
	_step(held, 5.0)
	h.check(held.state == Flow.S.SELECT and held.choice == 1, "a captain's step and then standing still moves once and never confirms")
	var slow := _select(2, 0)
	_down(slow, 0, "right")
	_step(slow, 0.15)
	_down(slow, 0, "left")
	_step(slow, 0.15)
	h.check(slow.state == Flow.S.SELECT and slow.choice == 0, "the two tiles further apart than the chord window are two moves, not a confirm")
	var fast := _select(2, 0)
	_down(fast, 0, "left")
	_step(fast, 0.05)
	_down(fast, 0, "right")
	fast.step()
	h.check(fast.state == Flow.S.GRID and fast.track_id() == TrackData.IDS[0], "a chord confirms the track focused before the first foot, in either order")
	var same := _select(2, 0)
	_down(same, 0, "right")
	_down(same, 0, "right")
	_step(same, 0.15)
	h.check(same.state == Flow.S.SELECT and same.choice == 2, "one tile twice is two moves, never a confirm")
	var wrapped := _select(2, 0)
	_down(wrapped, 0, "left")
	_step(wrapped, 0.15)
	h.check(wrapped.choice == TrackData.IDS.size() - 1, "left on the first track goes to the last")

	var changed := _select(3, 0)
	changed.set_captain(2)
	_down(changed, 2, "right")
	h.check(changed.choice == 0, "after a hand changes the captain, steps are ignored for a moment")
	_step(changed, 1.6)
	_down(changed, 0, "right")
	h.check(changed.choice == 0, "the previous captain is now just another player")
	_down(changed, 2, "right")
	_step(changed, 0.15)
	h.check(changed.choice == 1 and changed.menu.captain == 2, "the new captain leads")

	var picked := _select(3, 1)
	picked.pointer("frost")
	h.check(picked.state == Flow.S.GRID and picked.track_id() == "frost", "a touch on a track card picks it, from anyone")
	var early := Flow.new(2, 1)
	_down(early, 0, "left")
	_down(early, 1, "left")
	early.pointer("frost")
	h.check(early.state == Flow.S.SELECT, "a touch in the first moments of the choice is ignored too")

	var seated: Array[int] = [0, 2]
	var gap := Flow.new(3, 6, seated)
	_down(gap, 0, "left")
	_down(gap, 2, "left")
	h.check(gap.state == Flow.S.SELECT, "only the seated players are needed to leave the title")
	h.check(gap.menu.seated() == [0, 2], "an empty seat is not a menu seat")


func _podium_screen(h: RefCounted) -> void:
	var flow := Flow.new(3, 8)
	for seat in 3:
		_down(flow, seat, "left")
	flow.last_track = 1
	flow._enter_podium()
	flow.take_events()
	h.check(flow.menu.options() == ["again", "pick"] and flow.menu.focus() == "again", "the podium is a menu: race again, pick another track")
	_chord(flow, 0)
	h.check(flow.menu.focus() == "again" and flow.state == Flow.S.PODIUM, "steps before the prompt are ignored (the feet are still pedalling)")
	_step(flow, Flow.PODIUM_PROMPT + 0.1)
	_down(flow, 2, "right")
	_down(flow, 1, "left")
	_step(flow, 0.15)
	h.check(flow.menu.focus() == "again" and flow.state == Flow.S.PODIUM, "other players' steps only wave")
	_step(flow, 5.0)
	h.check(flow.state == Flow.S.PODIUM, "nothing happens until the captain steps")
	_down(flow, 0, "left")
	_step(flow, 0.15)
	h.check(flow.menu.focus() == "pick", "with two options either foot moves to the other one")
	_down(flow, 0, "right")
	_step(flow, 0.15)
	h.check(flow.menu.focus() == "again", "and back")
	_step(flow, 5.0)
	h.check(flow.state == Flow.S.PODIUM, "standing still on the podium never confirms")
	_chord(flow, 0)
	h.check(flow.state == Flow.S.GRID and flow.track_id() == TrackData.IDS[1] and flow.round_no == 1, "the captain's chord: race the same track again")
	h.check(flow.sim.mode == RaceSim.Mode.GRID, "with a fresh race on the grid")

	var pick := Flow.new(3, 8)
	for seat in 3:
		_down(pick, seat, "left")
	pick.last_track = TrackData.IDS.size() - 1
	pick._enter_podium()
	_step(pick, Flow.PODIUM_PROMPT + 0.1)
	_down(pick, 0, "right")
	_step(pick, 0.15)
	h.check(pick.menu.focus() == "pick", "right moves to the second option")
	_chord(pick, 0)
	h.check(pick.state == Flow.S.SELECT and pick.choice == 0, "pick another track goes to the track choice with the next track under the cursor")

	var touch := Flow.new(2, 8)
	_down(touch, 0, "left")
	_down(touch, 1, "left")
	touch.last_track = 0
	touch._enter_podium()
	touch.pointer("again")
	h.check(touch.state == Flow.S.PODIUM, "a touch before the prompt is ignored")
	_step(touch, Flow.PODIUM_PROMPT + 0.1)
	touch.pointer("pick")
	h.check(touch.state == Flow.S.SELECT, "a touch on an option works for anyone")


func _hands(h: RefCounted) -> void:
	var flow := Flow.new(3, 9)
	_down(flow, 1, "left")
	flow.set_captain(2)
	h.check(flow.menu.captain == 2, "a hand can pick the captain while the menu is a ready page")
	h.check(flow.menu.show_marker(), "the crown shows with two or more people")
	var solo := Flow.new(1, 9)
	_down(solo, 0, "left")
	h.check(solo.menu.captain == 0 and not solo.menu.show_marker(), "one player leads without a crown")


## The captain the host names (MP.captain(), then MP.captain_changed) leads instead of the first to
## step; -1 is nobody, which is also all a runtime without a captain ever gives.
func _host_captain(h: RefCounted) -> void:
	var flow := Flow.new(3, 9, [0, 1, 2] as Array[int], [3, 1, 0] as Array[int])
	flow.host_captain(0)
	h.check(flow.menu.captain == 0 and flow.menu.show_marker(), "the captain the host names leads before anyone steps")
	h.check(flow.captain_number() == 4 and flow.menu.marker(0)["shape"] == "diamond", "drawn with the number and shape of their group")
	for seat in [2, 1, 0]:
		_down(flow, seat, "left")
	h.check(flow.state == Flow.S.SELECT and flow.menu.captain == 0, "the first to step does not take the crown")
	_step(flow, Flow.SELECT_GRACE + 0.1)
	flow.set_captain(1)
	h.check(flow.menu.captain == 0, "a touch on a badge does not change the captain the host named")
	# While the host has the game paused nothing calls step(): the change has to hold without it.
	flow.host_captain(2)
	h.check(flow.menu.captain == 2 and flow.captain_number() == 1, "a change holds at once, without a step of the game")
	_step(flow, 1.6)
	_chord(flow, 0)
	h.check(flow.state == Flow.S.SELECT, "the former captain no longer confirms")
	_chord(flow, 2)
	h.check(flow.state == Flow.S.GRID, "the new one does")
	flow.sim.go()
	flow._goto(Flow.S.RACE)
	_down(flow, 1, "left")
	_step(flow, 1.0)
	var race := flow.sim
	var time := race.time
	flow.host_captain(1)
	h.check(flow.menu.captain == 1 and flow.state == Flow.S.RACE and flow.sim == race and race.time == time, "a change in the middle of the race holds at once and leaves the race as it is")
	flow.last_track = 0
	flow._enter_podium()
	_step(flow, Flow.PODIUM_PROMPT + 0.1)
	_down(flow, 2, "right")
	_step(flow, 0.15)
	h.check(flow.menu.focus() == "again", "on the podium the former captain only waves")
	_down(flow, 1, "right")
	_step(flow, 0.15)
	h.check(flow.menu.focus() == "pick", "and the new one moves the choice")
	flow.host_captain(-1)
	h.check(flow.menu.captain == -1, "the host names nobody: nobody leads")
	_down(flow, 2, "left")
	h.check(flow.menu.captain == 2, "then the first to step does")
	flow.set_captain(0)
	h.check(flow.menu.captain == 0, "and a touch on a badge changes it")

	var quiet := Flow.new(2, 9)
	quiet.host_captain(0)
	for seat in [0, 1]:
		_down(quiet, seat, "left")
	_step(quiet, Flow.SELECT_GRACE + 0.1)
	quiet.menu.tick(21000.0)
	_down(quiet, 1, "left")
	h.check(quiet.hint_line() == "Captain idle - pause to change the captain in the app", "a captain the host named stands still: the bar says to change them in the app")
	quiet.host_captain(-1)
	h.check(quiet.menu.idle_text() == "Captain idle - change it by hand", "nobody named: by hand")

	var plain := Flow.new(2, 9)
	plain.host_captain(-1)
	_down(plain, 1, "left")
	h.check(plain.menu.captain == 1, "no captain from the host: the first to step leads")
	plain.set_captain(0)
	h.check(plain.menu.captain == 0, "no captain from the host: a touch on a badge changes it")
	var lone := Flow.new(1, 9)
	var leads := lone.menu.captain
	lone.host_captain(-1)
	h.check(lone.menu.captain == leads, "no captain from the host: nothing changes for a lone player")


func _texts(h: RefCounted) -> void:
	var flow := _select(2, 0)
	var want := {
		"en": "left = previous · right = next · both together = OK",
		"zh-TW": "左＝上一個 · 右＝下一個 · 兩格一起踩＝確定",
		"zh-Hans": "左＝上一个 · 右＝下一个 · 两格一起踩＝确定",
		"ja": "左＝前の項目 · 右＝次の項目 · 両方同時に踏む＝決定",
	}
	for lang in want:
		flow.menu.lang = lang
		h.check(flow.hint_line() == want[lang], "the %s hint names the real feet: %s" % [lang, flow.hint_line()])
		var row := flow.hint_items()
		var last: Dictionary = row[row.size() - 1]
		var lit := 0
		for t in last["glyph"]["tiles"]:
			lit += 1 if t["lit"] else 0
		h.check(last["key"] == ["left", "right"] and lit == 2, "%s: the confirm entry is drawn as the captain's two tiles, both lit" % lang)
	var title := Flow.new(2, 1)
	h.check(title.hint_line() == "The first player to step runs the menu", "before anyone steps the hint says who runs the menu")
	title.menu.lang = "ja"
	h.check(title.hint_line() == "最初に踏んだ人がメニューを操作します", "and says it in the menu's language")


# Whatever the other seats do, on any menu screen, the captain's menu does not move.
func _fuzz(h: RefCounted) -> void:
	var keys := ["left", "right", "", "front", "1"]
	for seed_value in 8:
		var rng := RandomNumberGenerator.new()
		rng.seed = 40 + seed_value
		var players := rng.randi_range(2, 4)
		var flow := _select(players, 0)
		var moved := false
		for n in 4000:
			var seat := rng.randi_range(1, players - 1)
			flow.feed({ "type": "down" if rng.randf() < 0.6 else "up", "player": seat, "key": keys[rng.randi_range(0, keys.size() - 1)], "t": float(n) })
			if rng.randf() < 0.02:
				flow.pointer("")
			flow.step()
			flow.take_events()
			if flow.state == Flow.S.SELECT and flow.choice != 0:
				moved = true
			if flow.state != Flow.S.SELECT:
				# Only the overall cap may end the choice: anything sooner was a confirm.
				if flow._select_age < Flow.SELECT_MAX:
					moved = true
				break
		h.check(not moved, "fuzz %d: no step of a non-captain moves the cursor or confirms" % seed_value)
