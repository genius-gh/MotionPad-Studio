extends Node2D
## The scene: owns the Flow (rules) and turns what it says into pictures and sounds. All game
## rules live in scripts/core; this file never decides who is ahead.

const FONT_DIR := "res://fonts/"
const SCREEN := Vector2(1920.0, 1080.0)
const ZOOM_MAX := 1.4

var flow: Flow
var font: Font
## Every font file loaded, kept for the session: a canvas keeps the glyphs it was given until it is
## drawn again, and the glyphs of a freed font show as blocks.
var _fonts := {}
var art: Art
var sound: Sound
var hud: Hud
var camera: Camera2D
var world: Node2D
var track_view: TrackBake
var items_view: ItemsView
var fx: FxView
var karts: Array[KartView] = []
var _bound: RaceSim
var _acc := 0.0
var _clock := 0.0
var _last_state := -1
var _dust_t := 0.0
var _announced := false
var _frames := 0
## What simulated players read, "next" and "shown", as last sent to the page.
var _steps_told := {}
var _final_flag := -1


func _ready() -> void:
	var seated := MP.seated_players()
	var count := 0
	for seat in seated:
		count = maxi(count, seat + 1)
	flow = Flow.new(count, int(Time.get_ticks_usec() & 0xffffff), seated, MP.groups_by_player(), MP.attract())
	_use_language(MP.language())
	MP.language_changed.connect(_use_language)
	flow.host_captain(MP.captain())
	MP.captain_changed.connect(_on_host_captain)
	# The pictures are painted from the Traditional Chinese font's digits; the words use the
	# language's own font.
	art = Art.new()
	art.font = _load_font(Strings.BASE_FONT)
	add_child(art)
	art.build()
	world = Node2D.new()
	add_child(world)
	track_view = TrackBake.new()
	track_view.zoom_max = ZOOM_MAX
	world.add_child(track_view)
	items_view = ItemsView.new()
	items_view.z_index = 5
	items_view.art = art
	art.prepare(items_view)
	world.add_child(items_view)
	fx = FxView.new()
	fx.z_index = 1500
	fx.art = art
	art.prepare(fx)
	world.add_child(fx)
	camera = Camera2D.new()
	camera.position = SCREEN * 0.5
	world.add_child(camera)
	sound = Sound.new()
	add_child(sound)
	var layer := CanvasLayer.new()
	layer.layer = 10
	add_child(layer)
	hud = Hud.new()
	hud.font = font
	hud.flow = flow
	hud.art = art
	art.prepare(hud)
	layer.add_child(hud)
	MP.stepped.connect(_on_stepped)
	MP.released.connect(_on_released)
	MP.host_paused.connect(_on_paused)
	MP.host_resumed.connect(_on_resumed)
	_react_to_state()


func _load_font(file: String) -> Font:
	if not _fonts.has(file):
		var baked := FONT_DIR + file + ".res"
		_fonts[file] = load(baked) if ResourceLoader.exists(baked) else load(FONT_DIR + file + ".ttf")
	return _fonts[file]


## Shows the game in the language a BCP 47 tag names (the host's, else the browser's).
func _use_language(tag: String) -> void:
	var lang := MatMenu.pick_lang(tag)
	Strings.lang = lang
	flow.menu.lang = lang
	var base := _load_font(Strings.BASE_FONT)
	var own: String = Strings.OWN_FONT[lang]
	if own == "":
		font = base
	else:
		font = _load_font(own)
		font.fallbacks = [base]
	if hud != null:
		hud.font = font
		hud.overlay.font = font
		# A paused game draws nothing new on its own, and the host may change its language then.
		hud.queue_redraw()


func _on_host_captain(player: int) -> void:
	flow.host_captain(player)
	# The host changes the captain while the game is paused, when nothing draws the crown again.
	hud.queue_redraw()


func _on_stepped(player: int, key: String, _cell: int, t: float, _strength: float) -> void:
	flow.feed({ "type": "down", "player": player, "key": key, "t": t })


func _on_released(player: int, key: String, _cell: int, t: float) -> void:
	flow.feed({ "type": "up", "player": player, "key": key, "t": t })


# A touch or a click on a menu option, a seat's badge, or (on the title and the warm-up) the page
# itself. The menus are never mat-only; the race is.
func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	var found := hud.hit(hud.get_local_mouse_position())
	match found.get("kind", ""):
		"option", "page":
			flow.pointer(found["id"])
		"seat":
			flow.set_captain(found["seat"])


func _on_paused() -> void:
	hud.paused = true
	hud.queue_redraw()
	# Nothing sends them again before the game goes on.
	_tell_steps()
	get_tree().paused = true


func _on_resumed() -> void:
	hud.paused = false
	get_tree().paused = false
	_acc = 0.0


func _process(delta: float) -> void:
	# The pictures are painted a frame after the start; until then the loading cover stays up.
	if art.texture == null:
		return
	_acc += minf(delta, 0.1)
	var steps := 0
	while _acc >= RaceSim.DT and steps < 5:
		flow.step()
		_acc -= RaceSim.DT
		steps += 1
		_handle(flow.take_events())
	if steps == 5:
		_acc = 0.0
	_clock += delta
	if flow.sim != _bound:
		_bind(flow.sim)
	if flow.state != _last_state:
		_react_to_state()
	_refresh(delta)
	hud.tick(delta)
	var total := 0
	for r in flow.sim.racers:
		total += r.strokes
	MP.publish({ "state": String(Flow.S.keys()[flow.state]).to_lower(), "strokes": total, "track": flow.track_id(),
		"choice": flow.choice, "time": snappedf(flow.sim.time, 0.1), "captain": flow.menu.captain })
	if flow.attract:
		MP.publish({ "score": flow.distance() })
	_tell_steps()
	_frames += 1
	if _frames == 3 and not _announced:
		_announced = true
		MP.ready_to_play()


## The steps that help now and the steps the screen asks for (Flow.next_steps, Hud.prompts). The
## bridge carries plain values only, so a list goes as text, made and sent only when it changes.
func _tell_steps() -> void:
	var nothing: Array[Dictionary] = []
	var lists := { "next": nothing if hud.paused else flow.next_steps(), "shown": hud.prompts() }
	for name in lists:
		if lists[name] != _steps_told.get(name):
			_steps_told[name] = lists[name]
			MP.publish({ name: JSON.stringify(lists[name]) })


func _bind(sim: RaceSim) -> void:
	_bound = sim
	for k in karts:
		k.queue_free()
	karts.clear()
	track_view.setup(sim.track, sim.zones)
	items_view.setup(sim)
	for r in sim.racers:
		var k := KartView.new()
		k.setup(r, sim.track, art)
		world.add_child(k)
		karts.append(k)
	camera.position = SCREEN * 0.5
	camera.zoom = Vector2.ONE


func _react_to_state() -> void:
	var previous := _last_state
	_last_state = flow.state
	MP.set_route("menu" if flow.state in [Flow.S.SELECT, Flow.S.PODIUM] else "game")
	match flow.state:
		Flow.S.TITLE, Flow.S.SELECT, Flow.S.PODIUM:
			sound.music("menu")
		_:
			sound.music(flow.sim.track.id)
	if flow.state == Flow.S.GRID and previous == Flow.S.SELECT:
		sound.play("confirm")
	if flow.state == Flow.S.PODIUM:
		sound.play("fanfare")
		fx.confetti(Vector2(960.0, 120.0), Vector2(900.0, 60.0), 90)
	if flow.state == Flow.S.FINISH:
		fx.confetti(camera.position + Vector2(0, -360.0), Vector2(800.0, 50.0), 60)


func _handle(events: Array[Dictionary]) -> void:
	for e in events:
		var seat: int = e.get("seat", -1)
		var kart: KartView = karts[seat] if seat >= 0 and seat < karts.size() else null
		match e["kind"]:
			"stroke":
				var r := flow.sim.racers[seat]
				sound.play("pedal_l" if e["foot"] == 0 else "pedal_r", 1.0 + 0.012 * float(r.groove))
				if kart != null:
					fx.ring(kart.position, Look.COLORS[r.group], 40.0)
			"lane":
				sound.play("lane")
				if kart != null:
					fx.spark(kart.position, Color.WHITE, 6, 110.0)
			"zip":
				sound.play("zip")
				if kart != null:
					fx.spark(kart.position, Color("ffd23f"), 14, 220.0)
			"puddle":
				sound.play("puddle")
				if kart != null:
					fx.spark(kart.position, Color("b45ae6"), 10, 120.0)
			"bubble":
				sound.play("bubble")
				if kart != null:
					fx.ring(kart.position, Color(0.6, 0.92, 1.0), 70.0)
			"pop":
				sound.play("pop")
				if kart != null:
					fx.spark(kart.position, Color(0.7, 0.95, 1.0), 16, 200.0)
			"lap":
				sound.play("final" if e["final"] else "lap")
				if e["final"] and _final_flag != flow.round_no:
					_final_flag = flow.round_no
					hud.show_banner("final_lap", 1.8)
			"finish":
				sound.play("finish")
				if kart != null:
					fx.spark(kart.position, Color.WHITE, 18, 260.0)
			"count":
				sound.play("count")
			"go":
				sound.play("go")
			"choose":
				sound.play("choose")


func _refresh(delta: float) -> void:
	var sim := flow.sim
	items_view.refresh(_clock)
	_dust_t -= delta
	var show_world := flow.state != Flow.S.SELECT and flow.state != Flow.S.PODIUM
	var racing := flow.state in [Flow.S.RACE, Flow.S.FINISH]
	items_view.visible = show_world
	for k in karts:
		k.visible = show_world
		k.marker.visible = show_world
		k.show_rank = racing
		var screen_y := (k.position.y - camera.position.y) * camera.zoom.y + SCREEN.y * 0.5
		k.marker_below = screen_y < 300.0
		k.refresh(delta, _clock)
		if _dust_t <= 0.0 and k.racer.v > 50.0:
			var back := Vector2.RIGHT.rotated(k.rotation) * -36.0
			var tint := Look.THEMES[sim.track.id]["ground2"] as Color
			fx.dust(k.position + back, tint.lightened(0.2))
	if _dust_t <= 0.0:
		_dust_t = 0.07
	fx.step(delta)
	_aim_camera(delta)


func _aim_camera(delta: float) -> void:
	var want_pos := SCREEN * 0.5
	var want_zoom := 1.0
	if flow.state in [Flow.S.RACE, Flow.S.FINISH, Flow.S.GRID, Flow.S.COUNT] and flow.sim.awake_count() > 0:
		var lo := Vector2(1.0e9, 1.0e9)
		var hi := Vector2(-1.0e9, -1.0e9)
		for k in karts:
			if k.racer.awake and k.racer.s > -300.0:
				lo = lo.min(k.position)
				hi = hi.max(k.position)
		if lo.x < 1.0e8:
			var box := hi - lo
			want_zoom = clampf(minf(SCREEN.x / (box.x + 640.0), SCREEN.y / (box.y + 560.0)), 1.0, ZOOM_MAX)
			want_pos = (lo + hi) * 0.5
	# The screen may be wider (or taller) than 16:9: keep what it shows inside the world, and
	# centre the axis on which even the whole world is narrower than the screen.
	var half := get_viewport_rect().size * 0.5 / want_zoom
	for axis in 2:
		want_pos[axis] = SCREEN[axis] * 0.5 if half[axis] * 2.0 >= SCREEN[axis] else clampf(want_pos[axis], half[axis], SCREEN[axis] - half[axis])
	var blend := 1.0 - exp(-2.2 * delta)
	camera.zoom = camera.zoom.lerp(Vector2(want_zoom, want_zoom), blend)
	camera.position = camera.position.lerp(want_pos, blend)
