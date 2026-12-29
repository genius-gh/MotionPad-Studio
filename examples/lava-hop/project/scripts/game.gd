extends Node2D
## Lava Hop: draws and sounds what the rules (rules.gd) and the flow (session.gd) say. This file
## owns no game rule: it feeds cell events in, steps the session at a fixed 1/60 s, and turns
## the events that come out into motion, particles, text and sound.

const TileScript := preload("res://scripts/tile.gd")
const HeartScript := preload("res://scripts/heart.gd")
const HopperScript := preload("res://scripts/hopper.gd")
const GemScript := preload("res://scripts/gem.gd")
const PadScript := preload("res://scripts/pad_glyph.gd")
const TILE_SHADER := preload("res://shaders/tile.gdshader")
const BACKDROP_SHADER := preload("res://shaders/backdrop.gdshader")
const HintScript := preload("res://scripts/hint_bar.gd")
const TC_HEAVY := preload("res://fonts/lavahop-heavy.res")
const TC_BOLD := preload("res://fonts/lavahop-bold.res")
## The fonts are distance fields of this size (dev/bake_fonts.gd); outlines are given in its pixels.
const FIELD_SIZE := 48.0
const FIELD_OUTLINE_MAX := 8
const SOUNDS := ["warn", "brink", "crumble", "hit", "tick", "bonus", "step", "count", "go", "clear", "hold", "hop", "bump"]

# One type scale for every screen, in logical pixels of the 1920 x 1080 layout.
const F_BIG := 420
const F_HERO := 250
const F_NUM := 150
const F_H1 := 120
const F_H2 := 96
const F_BODY := 64
const F_SMALL := 52
## The widest the title may be before it is set smaller than F_HERO.
const TITLE_MAX_W := 1500.0
## The lowest edge of the score and the time; a word that rises over the board stops below it.
const HUD_BOTTOM := 180.0

const C_TEXT := Color(1.0, 0.95, 0.88)
const C_DIM := Color(1.0, 0.8, 0.62)
const C_GOLD := Color(1.0, 0.84, 0.3)
const C_OUTLINE := Color(0.12, 0.035, 0.02)
const C_GEM := Color(0.45, 0.92, 1.0)
const C_SAFE := Color(0.45, 1.0, 0.6)
const C_HURT := Color(1.0, 0.35, 0.25)
const P_COLORS := [Color(0.93, 0.27, 0.24), Color(1.0, 0.82, 0.16)]
const C_PLATE := Color(0.14, 0.06, 0.04, 0.92)
## The title letters are drawn in C_TITLE_HOT and tinted by TITLE_WARM (C_TITLE_HOT times it is the
## orange they rest at) up to white at the peak of their glow.
const C_TITLE_HOT := Color(1.0, 0.92, 0.55)
const TITLE_WARM := Color(1.0, 0.62 / 0.92, 0.12 / 0.55)
const C_EDGE := Color(0.5, 0.25, 0.12)
const C_EDGE_ON := Color(1.0, 0.8, 0.3)

# The board in design pixels (1920 x 1080): the same footprint for every size.
const BOARD_W := 1120.0
const BOARD_H := 770.0
const BOARD_TOP := 225.0
const PANEL_X := [200.0, 1720.0]
const MUSIC_DB := {"title": -9.0, "select": -10.0, "countdown": -14.0, "play": -15.0, "results": -13.0}
const TICK := 1.0 / 60.0
const BOUNCE_S := 0.4
const PAUSE_FADE_S := 0.25

## Every label and drawn string uses these: the Traditional Chinese files, or a language's own file
## in front of them (LavaText), so changing the language changes every text at once.
var heavy := FontVariation.new()
var bold := FontVariation.new()
## Labels whose text is a fixed word: label -> [LavaText key, format arguments].
var worded := {}
## Every font file loaded, kept for the session: a label shaped with a font asks it for its metrics
## until it is shaped again, and asking a freed one logs 'Parameter "fd" is null'.
var fonts_kept := {}
var session: LavaSession
var acc := 0.0
var stage_off := Vector2.ZERO
var glow_tex: GradientTexture2D
var add_mat: CanvasItemMaterial
var ready_sent := false
## What simulated players read, "next" and "shown", as last sent to the page.
var steps_told := {}

var backdrop: ColorRect
var board: Node2D
var tile_root: Node2D
var calm_tile_mat: ShaderMaterial
var actor_root: Node2D
var fx_world: Node2D
var tiles: Array = []
var hoppers: Array = []
var gem_nodes := {}
var bursts: Array = []
var dusts: Array = []
var fx_next := 0
var hud: CanvasLayer
var hud_root: Control
var top_bar: Control
var panels: Array = []
var fx_root: Control
var overlay: CanvasLayer
var over_root: Control
var flash_rect: ColorRect
var lbl_time: Label
var lbl_score: Label
var lbl_score_cap: Label
var lbl_level: Label
var lbl_banner: Label
var lbl_big: Label
var big_tween: Tween
var title_box: Control
var title_chars: Array = []
var title_glow: Sprite2D
var title_embers: CPUParticles2D
var select_box: Control
var cards: Array = []
var card_tag: Node2D
var hint_box: Control
var hint_bar: Node2D
var hold_bar: ColorRect
var lbl_captain: Label
var buttons: Array = []
var button_tag: Node2D
var bounce := [0.0, 0.0]
var drawn_tag_look := -1
var results_box: Control
var result_rows: Array = []
var lbl_total: Label
var lbl_new: Label
var pause_box: Control
var lbl_pause: Label
var warm_label: Label

var pitch := Vector2(140, 100)
var top_size := Vector2(130, 80)
var thick := 14.0
var unit := 90.0
var shown_rules: LavaRules
var shown_phase := -1
var shake := 0.0
var board_dim := 0.0
var heat := 0.0
var last_sfx := {}
var banner_left := 0.0

var music: AudioStreamPlayer
var sfx := {}
var sfx_db := {}
var fades := {}


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	glow_tex = GradientTexture2D.new()
	glow_tex.width = 128
	glow_tex.height = 128
	glow_tex.fill = GradientTexture2D.FILL_RADIAL
	glow_tex.fill_from = Vector2(0.5, 0.5)
	glow_tex.fill_to = Vector2(0.5, 0.0)
	var g := Gradient.new()
	g.set_color(0, Color(1, 1, 1, 1))
	g.set_color(1, Color(1, 1, 1, 0))
	g.add_point(0.45, Color(1, 1, 1, 0.35))
	glow_tex.gradient = g
	# One additive material for every glow and particle, so they can share draw calls.
	add_mat = CanvasItemMaterial.new()
	add_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD

	LavaText.use(MP.language())
	_use_fonts()
	session = LavaSession.new(MP.seated_players().size(), 20261210, MP.host_seated(), MP.groups_by_player(), MP.attract())
	session.host_captain(MP.captain())
	_build_world()
	_build_hud()
	_build_overlay()
	_build_audio()
	get_viewport().size_changed.connect(_layout)
	_layout()
	MP.cell_down.connect(_on_cell_down)
	MP.cell_up.connect(_on_cell_up)
	MP.host_paused.connect(_on_host_pause)
	MP.host_resumed.connect(_on_host_resume)
	MP.language_changed.connect(_on_language)
	MP.captain_changed.connect(session.host_captain)
	for box in [title_box, select_box, results_box, pause_box, hud_root]:
		box.visible = false
		box.modulate.a = 0.0
	await _warm_up()
	_enter(session.phase)
	await RenderingServer.frame_post_draw
	ready_sent = true
	_publish()


## Everything that would otherwise cost a frame the first time it is used happens here, behind
## the loading screen: every sound registered for playback, every glyph's texture on the GPU.
func _warm_up() -> void:
	MP.publish({"phase": "warm"})
	for p in [music] + sfx.values():
		if not AudioServer.is_stream_registered_as_sample(p.stream):
			AudioServer.register_stream_as_sample(p.stream)
	warm_label = Label.new()
	warm_label.modulate.a = 0.02
	warm_label.text = heavy.get_supported_chars()
	warm_label.add_theme_font_override("font", heavy)
	warm_label.add_theme_font_size_override("font_size", 8)
	over_root.add_child(warm_label)
	var warm2 := warm_label.duplicate() as Label
	warm2.add_theme_font_override("font", bold)
	over_root.add_child(warm2)
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	warm_label.queue_free()
	warm2.queue_free()


# --- language -----------------------------------------------------------------------------

## Points the two fonts at the language's files: its own subset first, the Traditional Chinese one
## behind it for the characters both draw the same (tools/make_font.py).
func _use_fonts() -> void:
	var own: String = LavaText.FONT_SETS[LavaText.lang]
	for pair in [[heavy, TC_HEAVY, "heavy"], [bold, TC_BOLD, "bold"]]:
		var v: FontVariation = pair[0]
		if own == "":
			v.base_font = pair[1]
		else:
			var path := "res://fonts/lavahop-%s%s.res" % [own, pair[2]]
			if not fonts_kept.has(path):
				var f: FontFile = load(path)
				f.fallbacks = [pair[1]]
				fonts_kept[path] = f
			v.base_font = fonts_kept[path]


## A label showing a fixed word, kept so that a change of language can write it again.
func _word(l: Label, key: String, args := []) -> Label:
	worded[l] = [key, args]
	l.text = LavaText.t(key) % args if not args.is_empty() else LavaText.t(key)
	return l


func _dir_names() -> Array:
	return [LavaText.t("front"), LavaText.t("back"), LavaText.t("left"), LavaText.t("right")]


func _on_language(tag: String) -> void:
	var before := LavaText.lang
	LavaText.use(tag)
	if LavaText.lang == before:
		return
	_use_fonts()
	session.menu.lang = LavaText.lang
	for l in worded:
		_word(l, worded[l][0], worded[l][1])
	# The words that float up (which a pause holds where they are) and the one in the middle last
	# about a second: they go rather than stay in the old language, whose characters the new
	# fonts may not have.
	for l in fx_root.get_children():
		l.queue_free()
	if big_tween:
		big_tween.kill()
	lbl_big.visible = false
	_build_title_chars()
	for p in panels:
		p.glyph.set_labels(_dir_names())
	hint_bar.refresh()
	_layout()


# --- building -----------------------------------------------------------------------------

func _build_world() -> void:
	backdrop = ColorRect.new()
	var m := ShaderMaterial.new()
	m.shader = BACKDROP_SHADER
	backdrop.material = m
	backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(backdrop)
	board = Node2D.new()
	board.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(board)
	tile_root = Node2D.new()
	board.add_child(tile_root)
	calm_tile_mat = ShaderMaterial.new()
	calm_tile_mat.shader = TILE_SHADER
	calm_tile_mat.set_shader_parameter("from_position", true)
	for i in 64:
		var tile: Node2D = TileScript.new()
		tile_root.add_child(tile)
		tile.setup(i, TILE_SHADER, bold)
		tile.calm_mat = calm_tile_mat
		tiles.append(tile)
	# Above the slabs' top and mark layers (tile.gd).
	actor_root = Node2D.new()
	actor_root.z_index = 3
	actor_root.y_sort_enabled = true
	board.add_child(actor_root)
	for seat in 2:
		var h: Node2D = HopperScript.new()
		actor_root.add_child(h)
		h.setup(session.looks[seat], heavy)
		h.visible = false
		h.landed.connect(_on_landed.bind(seat))
		hoppers.append(h)
	fx_world = Node2D.new()
	fx_world.z_index = 3
	board.add_child(fx_world)
	for i in 8:
		bursts.append(_particles(true))
		dusts.append(_make_dust())


func _particles(burst: bool) -> CPUParticles2D:
	var p := CPUParticles2D.new()
	p.emitting = false
	p.amount = 34
	p.lifetime = 0.8
	p.one_shot = true
	p.explosiveness = 0.95
	p.emission_shape = CPUParticles2D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = 20.0
	p.direction = Vector2(0, -1)
	p.spread = 70.0
	p.gravity = Vector2(0, 520)
	p.initial_velocity_min = 240.0
	p.initial_velocity_max = 560.0
	p.damping_min = 20.0
	p.damping_max = 60.0
	p.scale_amount_min = 4.0
	p.scale_amount_max = 11.0
	var ramp := Gradient.new()
	ramp.set_color(0, Color(1.0, 0.95, 0.6, 1.0))
	ramp.set_color(1, Color(1.0, 0.2, 0.0, 0.0))
	p.color_ramp = ramp
	p.material = add_mat
	fx_world.add_child(p)
	return p


func _make_dust() -> CPUParticles2D:
	var p := CPUParticles2D.new()
	p.emitting = false
	p.amount = 9
	p.lifetime = 0.42
	p.one_shot = true
	p.explosiveness = 1.0
	p.emission_shape = CPUParticles2D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = 10.0
	p.direction = Vector2(0, -1)
	p.spread = 85.0
	p.gravity = Vector2(0, 60)
	p.initial_velocity_min = 50.0
	p.initial_velocity_max = 130.0
	p.damping_min = 90.0
	p.damping_max = 130.0
	p.scale_amount_min = 4.0
	p.scale_amount_max = 9.0
	var ramp := Gradient.new()
	ramp.set_color(0, Color(0.95, 0.85, 0.72, 0.85))
	ramp.set_color(1, Color(0.7, 0.55, 0.45, 0.0))
	p.color_ramp = ramp
	fx_world.add_child(p)
	return p


func _label(parent: Node, text: String, font: Font, size: int, color := C_TEXT, outline := 0) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	if outline > 0:
		# Distance-field outlines are measured in field pixels, not on screen.
		l.add_theme_constant_override("outline_size", clampi(roundi(outline * FIELD_SIZE / size), 1, FIELD_OUTLINE_MAX))
		l.add_theme_color_override("font_outline_color", C_OUTLINE)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.55))
	l.add_theme_constant_override("shadow_offset_y", maxi(2, size / 22))
	l.add_theme_constant_override("shadow_offset_x", 0)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	return l


func _build_hud() -> void:
	hud = CanvasLayer.new()
	hud.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(hud)
	hud_root = Control.new()
	hud_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(hud_root)
	top_bar = Control.new()
	top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(top_bar)
	lbl_time = _label(top_bar, "75", heavy, 120, C_TEXT, 16)
	lbl_score_cap = _label(top_bar, LavaText.t("score"), bold, 44, C_DIM, 8)
	lbl_score = _label(top_bar, "0", heavy, 100, C_GOLD, 14)
	lbl_level = _label(top_bar, "", heavy, 64, C_TEXT, 10)
	for seat in 2:
		panels.append(_build_panel(seat))
	lbl_banner = _label(hud_root, "", heavy, 52, C_TEXT, 10)
	# Floating text lives on its own layer above the HUD so it survives the HUD fading out.
	var fx := CanvasLayer.new()
	fx.layer = 4
	fx.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(fx)
	fx_root = Control.new()
	fx_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fx.add_child(fx_root)


func _build_panel(seat: int) -> Dictionary:
	var root := Control.new()
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_root.add_child(root)
	var p := {"root": root}
	var badge := Node2D.new()
	root.add_child(badge)
	badge.draw.connect(_draw_badge.bind(badge, session.looks[seat]))
	p.badge = badge
	p.name = _label(root, "%dP" % (session.looks[seat] + 1), heavy, 84, C_TEXT, 12)
	var hearts: Array = []
	for i in 3:
		var h: Node2D = HeartScript.new()
		root.add_child(h)
		hearts.append(h)
	p.hearts = hearts
	var gem: Node2D = GemScript.new()
	gem.u = 160.0
	gem.left_s = 99.0
	root.add_child(gem)
	p.gem = gem
	p.gems = _label(root, "0", heavy, 96, C_GEM, 12)
	var glyph: Node2D = PadScript.new()
	glyph.setup(session.looks[seat], bold)
	glyph.set_labels(_dir_names())
	root.add_child(glyph)
	p.glyph = glyph
	p.status = _label(root, "", bold, 46, C_DIM, 8)
	return p


func _draw_badge(badge: Node2D, group: int) -> void:
	var col: Color = P_COLORS[group]
	var r := 46.0
	if group == 0:
		LavaDisc.draw(badge, Vector2.ZERO, r + 6, Color.WHITE)
		LavaDisc.draw(badge, Vector2.ZERO, r, col.darkened(0.1))
	else:
		LavaDisc.draw_rounded(badge, Rect2(Vector2(-r - 6, -r - 6), Vector2(r + 6, r + 6) * 2.0), 12, Color.WHITE)
		LavaDisc.draw_rounded(badge, Rect2(Vector2(-r, -r), Vector2(r, r) * 2.0), 12, col)
	var ink := Color.WHITE if group == 0 else Color(0.1, 0.03, 0.02)
	var w := heavy.get_string_size(str(group + 1), HORIZONTAL_ALIGNMENT_LEFT, -1, 62).x
	badge.draw_string(heavy, Vector2(-w * 0.5, 22), str(group + 1), HORIZONTAL_ALIGNMENT_LEFT, -1, 62, ink)
	if badge.get_meta("crown", false):
		var at := Vector2(-24, -r - 44)
		badge.draw_colored_polygon(_crown(at + Vector2(-2, -2), 2.2), C_OUTLINE)
		badge.draw_colored_polygon(_crown(at, 2.0), C_GOLD)


func _build_overlay() -> void:
	overlay = CanvasLayer.new()
	overlay.layer = 5
	overlay.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(overlay)
	over_root = Control.new()
	over_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(over_root)
	flash_rect = ColorRect.new()
	flash_rect.color = Color(1.0, 0.08, 0.02, 0.0)
	flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	over_root.add_child(flash_rect)

	title_box = Control.new()
	over_root.add_child(title_box)
	var plate := ColorRect.new()
	plate.name = "Plate"
	plate.color = Color(0.04, 0.012, 0.008, 0.72)
	title_box.add_child(plate)
	title_embers = CPUParticles2D.new()
	title_embers.amount = 40
	title_embers.lifetime = 3.2
	title_embers.preprocess = 3.0
	title_embers.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
	title_embers.direction = Vector2(0, -1)
	title_embers.spread = 12.0
	title_embers.gravity = Vector2(0, -30)
	title_embers.initial_velocity_min = 60.0
	title_embers.initial_velocity_max = 150.0
	title_embers.scale_amount_min = 3.0
	title_embers.scale_amount_max = 9.0
	var ramp := Gradient.new()
	ramp.set_color(0, Color(1.0, 0.8, 0.35, 0.0))
	ramp.add_point(0.15, Color(1.0, 0.7, 0.3, 0.9))
	ramp.set_color(ramp.get_point_count() - 1, Color(1.0, 0.2, 0.0, 0.0))
	title_embers.color_ramp = ramp
	title_embers.material = add_mat
	title_box.add_child(title_embers)
	title_glow = Sprite2D.new()
	title_glow.texture = glow_tex
	title_glow.material = add_mat
	title_glow.modulate = Color(1.0, 0.35, 0.05, 0.5)
	title_box.add_child(title_glow)
	_build_title_chars()
	_word(_label(title_box, "", heavy, F_H2, C_TEXT, 14), "start").name = "Sub"
	_word(_label(title_box, "", bold, F_SMALL, C_DIM, 8), "intro").name = "Hint"

	select_box = Control.new()
	over_root.add_child(select_box)
	var splate := ColorRect.new()
	splate.name = "Plate"
	splate.color = Color(0.04, 0.012, 0.008, 0.55)
	select_box.add_child(splate)
	_word(_label(select_box, "", heavy, F_H1, C_GOLD, 14), "choose").name = "Head"
	for i in 3:
		cards.append(_build_card(i))
	card_tag = Node2D.new()
	card_tag.draw.connect(_draw_tag.bind(card_tag))
	select_box.add_child(card_tag)

	lbl_big = _label(over_root, "", heavy, F_BIG, C_TEXT, 36)

	results_box = Control.new()
	over_root.add_child(results_box)
	var rplate := ColorRect.new()
	rplate.name = "Plate"
	rplate.color = Color(0.04, 0.012, 0.008, 0.8)
	results_box.add_child(rplate)
	_word(_label(results_box, "", heavy, F_H1, C_GOLD, 14), "results").name = "Head"
	_word(_label(results_box, "", bold, F_BODY, C_DIM, 10), "total").name = "TotalCap"
	lbl_total = _label(results_box, "0", heavy, 220, C_TEXT, 26)
	lbl_new = _word(_label(results_box, "", heavy, 84, C_GOLD, 12), "new_best")
	for seat in 2:
		result_rows.append(_build_result_row(seat))
	for key in ["again", "level", "leave"]:
		buttons.append(_build_button(key))
	button_tag = Node2D.new()
	button_tag.draw.connect(_draw_tag.bind(button_tag))
	results_box.add_child(button_tag)

	hint_box = Control.new()
	hint_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	over_root.add_child(hint_box)
	var band := ColorRect.new()
	band.name = "Band"
	band.color = Color(0.03, 0.01, 0.008, 0.9)
	band.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hint_box.add_child(band)
	hold_bar = ColorRect.new()
	hold_bar.color = C_HURT
	hold_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hint_box.add_child(hold_bar)
	hint_bar = HintScript.new()
	hint_bar.setup(heavy)
	hint_box.add_child(hint_bar)
	lbl_captain = _label(over_root, "", heavy, 60, C_GOLD, 12)
	lbl_captain.visible = false

	pause_box = Control.new()
	over_root.add_child(pause_box)
	var pplate := ColorRect.new()
	pplate.name = "Plate"
	pplate.color = Color(0.02, 0.008, 0.006, 0.7)
	pause_box.add_child(pplate)
	lbl_pause = _label(pause_box, LavaText.t("paused"), heavy, 180, C_TEXT, 22)


## The title as one label per character, so each can bob on its own. A long title (some languages
## spell it with more characters) is set smaller to keep inside the screen.
func _build_title_chars() -> void:
	for l in title_chars:
		l.queue_free()
	title_chars.clear()
	var title := LavaText.t("title")
	var widths := 0.0
	for i in title.length():
		var l := _label(title_box, title[i], heavy, F_HERO, C_TITLE_HOT, 26)
		l.self_modulate = TITLE_WARM
		l.add_theme_color_override("font_shadow_color", Color(0.55, 0.06, 0.0))
		l.add_theme_constant_override("shadow_offset_y", 14)
		title_chars.append(l)
		widths += _title_advance(l)
	if widths > TITLE_MAX_W:
		var size := int(F_HERO * TITLE_MAX_W / widths)
		for l in title_chars:
			l.add_theme_font_size_override("font_size", size)
			l.add_theme_constant_override("outline_size", clampi(roundi(26 * FIELD_SIZE / size), 1, FIELD_OUTLINE_MAX))


## Chinese and Japanese characters sit a little closer than their boxes; Latin letters do not.
func _title_advance(l: Label) -> float:
	var tight := 0.92 if l.text.unicode_at(0) > 0x2E80 else 1.0
	return l.get_combined_minimum_size().x * tight


func _build_card(i: int) -> Control:
	var lv := LavaConfig.level(i)
	var card := Control.new()
	select_box.add_child(card)
	_add_panels(card, 36, 8, C_PLATE)
	var preview := Node2D.new()
	preview.name = "Preview"
	card.add_child(preview)
	preview.draw.connect(_draw_preview.bind(preview, int(lv.size)))
	_word(_label(card, "", heavy, 110, C_TEXT, 14), lv.name).name = "Name"
	_word(_label(card, "", bold, 56, C_DIM, 8), "level_info", [lv.size, lv.size, lv.seconds]).name = "Info"
	_word(_label(card, "", bold, 50, C_GOLD, 8), lv.name + "_note").name = "Note"
	return card


func _build_button(key: String) -> Control:
	var b := Control.new()
	results_box.add_child(b)
	_add_panels(b, 32, 7, Color(0.28, 0.11, 0.06, 0.95))
	_word(_label(b, "", heavy, 72, C_TEXT, 12), key).name = "Word"
	return b


## A card's or an option's frame as three panels that never change: "Panel" at rest, "Focus" when
## chosen and "Glow", a white border over Focus whose fading in and out is the pulse. Changing a
## StyleBoxFlat redraws its panel, and a rounded panel is a polygon rebuilt on every redraw.
func _add_panels(item: Control, radius: int, border: int, chosen_bg: Color) -> void:
	for spec in [["Panel", C_PLATE, C_EDGE, true], ["Focus", chosen_bg, C_EDGE_ON, true], ["Glow", Color.TRANSPARENT, Color.WHITE, false]]:
		var panel := Panel.new()
		panel.name = spec[0]
		panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var sb := StyleBoxFlat.new()
		sb.set_corner_radius_all(radius)
		sb.set_border_width_all(border)
		sb.bg_color = spec[1]
		sb.border_color = spec[2]
		sb.draw_center = spec[3]
		panel.add_theme_stylebox_override("panel", sb)
		panel.visible = spec[0] == "Panel"
		item.add_child(panel)


func _focus(item: Control, on: bool, st: float) -> void:
	item.get_node("Panel").visible = not on
	item.get_node("Focus").visible = on
	var glow: Panel = item.get_node("Glow")
	glow.visible = on
	if on:
		glow.modulate.a = 0.25 + 0.25 * sin(st * 6.0)


## The crown and seat number of whoever leads the menu, in their colour, on the focused option.
func _draw_tag(tag: Node2D) -> void:
	var group: int = session.looks[maxi(session.captain(), 0)]
	var col: Color = P_COLORS[group]
	var ink := Color.WHITE if group == 0 else Color(0.1, 0.03, 0.02)
	LavaDisc.draw_rounded(tag, Rect2(Vector2.ZERO, Vector2(140, 52)), 26, Color.WHITE)
	LavaDisc.draw_rounded(tag, Rect2(Vector2(3, 3), Vector2(134, 46)), 23, col)
	tag.draw_colored_polygon(_crown(Vector2(18, 13), 1.7), ink)
	tag.draw_string(heavy, Vector2(76, 39), str(group + 1), HORIZONTAL_ALIGNMENT_LEFT, -1, 40, ink)


func _crown(at: Vector2, k: float) -> PackedVector2Array:
	var points := PackedVector2Array()
	for pt in [Vector2(2, 14), Vector2(1, 3), Vector2(7, 8), Vector2(12, 1), Vector2(17, 8), Vector2(23, 3), Vector2(22, 14)]:
		points.append(at + pt * k)
	return points


func _draw_preview(node: Node2D, n: int) -> void:
	var area := Vector2(290, 230)
	var cell := Vector2(area.x / n, area.y / n)
	for y in n:
		for x in n:
			var hot := (x * 7 + y * 3 + n) % 9 == 0
			var colour := Color(0.95, 0.4, 0.1) if hot else Color(0.42, 0.35, 0.3).lerp(Color(0.5, 0.42, 0.36), float((x + y) % 2))
			LavaDisc.draw_rounded(node, Rect2(Vector2(x, y) * cell - area * 0.5 + cell * 0.06, cell * 0.88), minf(cell.x, cell.y) * 0.2, colour)


func _build_result_row(seat: int) -> Dictionary:
	var row := Control.new()
	results_box.add_child(row)
	var r := {"root": row}
	var badge := Node2D.new()
	row.add_child(badge)
	badge.draw.connect(_draw_badge.bind(badge, session.looks[seat]))
	r.badge = badge
	var gem: Node2D = GemScript.new()
	gem.u = 130.0
	gem.left_s = 99.0
	row.add_child(gem)
	r.gem = gem
	r.gems = _label(row, "×0", heavy, 76, C_GEM, 10)
	var heart: Node2D = HeartScript.new()
	heart.size = 56.0
	row.add_child(heart)
	r.heart = heart
	r.hearts = _label(row, "×0", heavy, 76, C_HURT, 10)
	r.score = _label(row, "0", heavy, 92, C_TEXT, 12)
	return r


func _build_audio() -> void:
	music = AudioStreamPlayer.new()
	music.stream = load("res://audio/music.wav")
	music.volume_db = -60.0
	music.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(music)
	# Levels leave headroom for music plus three effects at once: a clipped mix would add the
	# high-frequency content the sound rule forbids.
	var levels := {"warn": -3.0, "brink": -5.0, "crumble": -6.0, "hit": -5.0, "tick": -8.0, "bonus": -8.0, "step": -12.0, "count": -7.0, "go": -7.0, "clear": -6.0, "hold": -7.0, "hop": -9.0, "bump": -10.0}
	for name in SOUNDS:
		var p := AudioStreamPlayer.new()
		p.stream = load("res://audio/%s.wav" % name)
		p.max_polyphony = 3
		p.volume_db = levels[name]
		sfx_db[name] = levels[name]
		p.process_mode = Node.PROCESS_MODE_ALWAYS
		add_child(p)
		sfx[name] = p


func _sfx(name: String, db_offset := 0.0, min_gap_ms := 0) -> void:
	if session.paused:
		return
	if min_gap_ms > 0:
		var now := Time.get_ticks_msec()
		if now - int(last_sfx.get(name, -100000)) < min_gap_ms:
			return
		last_sfx[name] = now
	var p: AudioStreamPlayer = sfx[name]
	p.volume_db = sfx_db[name] + db_offset
	p.play()


func _music_to(db: float, seconds: float) -> void:
	if not music.playing:
		music.play()
	var tw: Tween = fades.get(music)
	if tw:
		tw.kill()
	tw = create_tween()
	tw.tween_property(music, "volume_db", db, seconds).set_trans(Tween.TRANS_SINE)
	fades[music] = tw


# --- layout -------------------------------------------------------------------------------

func _layout() -> void:
	var vp := get_viewport_rect().size
	stage_off = (vp - Vector2(1920, 1080)) * 0.5
	backdrop.size = vp
	backdrop.position = Vector2.ZERO
	var m: ShaderMaterial = backdrop.material
	m.set_shader_parameter("size", vp)
	for box in [board, hud_root, fx_root]:
		box.position = stage_off
	flash_rect.size = vp
	flash_rect.position = Vector2.ZERO
	for box in [title_box, select_box, results_box, pause_box]:
		box.position = stage_off
		box.size = Vector2(1920, 1080)
		box.pivot_offset = Vector2(960, 540)
		if box.has_node("Plate"):
			var plate: ColorRect = box.get_node("Plate")
			plate.position = -stage_off
			plate.size = vp
	hud_root.size = Vector2(1920, 1080)
	var plate_t: ColorRect = title_box.get_node("Plate")
	plate_t.size = Vector2(vp.x, 560)
	plate_t.position = Vector2(-stage_off.x, 170)

	hint_box.position = stage_off
	hint_box.size = Vector2(1920, 1080)
	var band: ColorRect = hint_box.get_node("Band")
	band.position = Vector2(-stage_off.x, 946)
	band.size = Vector2(vp.x, vp.y - stage_off.y - 946 + 4)
	_place(lbl_captain, Vector2(960, 900), 1400)
	_layout_hud()
	_layout_title()
	_layout_select()
	_layout_results()
	_place(lbl_big, Vector2(960, 470), 1920)
	_place(lbl_pause, Vector2(960, 540), 1920)
	lbl_big.position += stage_off
	if shown_rules != null:
		_layout_board(shown_rules.n)


func _layout_hud() -> void:
	_place(lbl_time, Vector2(960, 76), 360)
	_place(lbl_score_cap, Vector2(560, 36), 220)
	_place(lbl_score, Vector2(560, 112), 300)
	_place(lbl_level, Vector2(1360, 76), 420)
	_place(lbl_banner, Vector2(960, 1042), 1700)
	for seat in 2:
		var p: Dictionary = panels[seat]
		var cx: float = PANEL_X[seat]
		p.badge.position = Vector2(cx - 90, 150)
		_place(p.name, Vector2(cx + 70, 150), 160)
		for i in 3:
			var h: Node2D = p.hearts[i]
			h.size = 62.0
			h.position = Vector2(cx + (i - 1) * 96, 270)
			h.queue_redraw()
		p.gem.position = Vector2(cx - 92, 440)
		_place(p.gems, Vector2(cx + 52, 410), 190)
		p.glyph.side = 250.0
		p.glyph.position = Vector2(cx - 125, 505)
		p.glyph.queue_redraw()
		_place(p.status, Vector2(cx, 832), 380)


func _layout_title() -> void:
	var widths := 0.0
	for l in title_chars:
		widths += _title_advance(l)
	var x := 960.0 - widths * 0.5
	for l in title_chars:
		var w: float = _title_advance(l)
		_place(l, Vector2(x + w * 0.5, 350), w * 1.2)
		l.set_meta("home", l.position)
		x += w
	title_glow.position = Vector2(960, 370)
	title_glow.scale = Vector2(widths * 1.5, F_HERO * 2.2) / float(glow_tex.get_width())
	title_embers.position = Vector2(960, 860)
	title_embers.emission_rect_extents = Vector2(960 + absf(stage_off.x), 8)
	_place(title_box.get_node("Sub"), Vector2(960, 590), 1900)
	_place(title_box.get_node("Hint"), Vector2(960, 710), 1800)


func _layout_select() -> void:
	_place(select_box.get_node("Head"), Vector2(960, 128), 1000)
	for i in 3:
		var card: Control = cards[i]
		var c := Vector2(960 + (i - 1) * 430, 522)
		card.position = c
		card.size = Vector2.ZERO
		for name in ["Panel", "Focus", "Glow"]:
			var panel: Panel = card.get_node(name)
			panel.position = Vector2(-200, -290)
			panel.size = Vector2(400, 600)
		card.get_node("Preview").position = Vector2(0, -95)
		_place(card.get_node("Name"), Vector2(0, 95), 380)
		_place(card.get_node("Info"), Vector2(0, 185), 380)
		_place(card.get_node("Note"), Vector2(0, 250), 380)
		card.pivot_offset = Vector2.ZERO


func _layout_results() -> void:
	_place(results_box.get_node("Head"), Vector2(960, 110), 1000)
	_place(results_box.get_node("TotalCap"), Vector2(960, 205), 400)
	_place(lbl_total, Vector2(960, 335), 800)
	_place(lbl_new, Vector2(1440, 320), 400)
	for seat in 2:
		var r: Dictionary = result_rows[seat]
		r.badge.position = Vector2(500, 0)
		r.gem.position = Vector2(640, 24)
		_place(r.gems, Vector2(760, -4), 200)
		r.heart.position = Vector2(930, -4)
		_place(r.hearts, Vector2(1030, -4), 160)
		_place(r.score, Vector2(1290, -4), 300)
	for i in 3:
		var b: Control = buttons[i]
		b.size = Vector2.ZERO
		b.position = Vector2(960 + (i - 1) * 444 - 210, 750)
		for name in ["Panel", "Focus", "Glow"]:
			var panel: Panel = b.get_node(name)
			panel.position = Vector2.ZERO
			panel.size = Vector2(420, 158)
		_place(b.get_node("Word"), Vector2(210, 79), 390)


func _place(l: Control, center: Vector2, width: float) -> void:
	l.set_meta("center", center)
	l.set_meta("width", width)
	var need := l.get_combined_minimum_size()
	l.size = Vector2(maxf(width, need.x), need.y)
	l.position = center - l.size * 0.5
	l.pivot_offset = l.size * 0.5
	# Text wider than its column shrinks instead of running into its neighbour.
	var fit := minf(1.0, width * 0.96 / maxf(need.x, 1.0))
	l.set_meta("fit", fit)
	l.scale = Vector2.ONE * fit


## Sets a label's text and re-fits it, only when the text is new: re-fitting every frame lays the
## label out again every frame.
func _set_text(l: Label, text: String) -> void:
	if l.text != text:
		l.text = text
		_place_keep(l)


## Re-fits a label whose text changed, around its current centre.
func _place_keep(l: Control) -> void:
	_place(l, l.get_meta("center", l.position + l.size * 0.5), l.get_meta("width", l.size.x))


## Sizes the slab pool, the characters and the gems for an n x n board.
func _layout_board(n: int) -> void:
	pitch = Vector2(BOARD_W / n, BOARD_H / n)
	var gap := pitch.x * 0.07
	thick = pitch.y * 0.15
	top_size = Vector2(pitch.x - gap, pitch.y - gap * 0.8 - thick)
	unit = clampf(pitch.y * 0.92, 60.0, 150.0)
	var origin := Vector2(960.0 - BOARD_W * 0.5, BOARD_TOP)
	for i in 64:
		var tile: Node2D = tiles[i]
		# A slab off this board size stays hidden and does no work each frame.
		tile.process_mode = Node.PROCESS_MODE_DISABLED if i >= n * n else Node.PROCESS_MODE_INHERIT
		if i >= n * n:
			tile.visible = false
			continue
		tile.visible = true
		tile.position = _slab_pos(i, n, origin)
		tile.set_geometry(top_size, thick, ((i % n) + (i / n)) % 2)
	# Where cell (0, 0)'s top is drawn and the step to the next cell: see _slab_pos and tile.gd.
	calm_tile_mat.set_shader_parameter("grid_origin", stage_off + origin + Vector2(pitch.x * 0.5 - top_size.x * 0.5, pitch.y * 0.04))
	calm_tile_mat.set_shader_parameter("grid_pitch", pitch)
	calm_tile_mat.set_shader_parameter("grid_n", float(n))
	calm_tile_mat.set_shader_parameter("aspect", top_size.x / top_size.y)
	for h in hoppers:
		h.u = unit
		h.ring_rx = minf(pitch.x * 0.34, unit * 0.62)
	for k in gem_nodes:
		gem_nodes[k].u = unit
	var m: ShaderMaterial = backdrop.material
	m.set_shader_parameter("board", Vector4(960.0 + stage_off.x, BOARD_TOP + BOARD_H * 0.5 + stage_off.y - 6.0, BOARD_W * 0.5 + 26.0, BOARD_H * 0.5 + 20.0))
	m.set_shader_parameter("corner", 44.0)


func _slab_pos(i: int, n: int, origin := Vector2(960.0 - BOARD_W * 0.5, BOARD_TOP)) -> Vector2:
	var x := i % n
	var y := i / n
	return origin + Vector2((x + 0.5) * pitch.x, y * pitch.y + pitch.y * 0.04 + top_size.y * 0.5)


func _ground_pos(i: int, n: int) -> Vector2:
	return _slab_pos(i, n) + Vector2(0, top_size.y * 0.14)


# --- flow ---------------------------------------------------------------------------------

func _show(box: Control, on: bool, seconds := 0.3) -> void:
	var tw: Tween = fades.get(box)
	if tw:
		tw.kill()
	if on and box.visible and box.modulate.a >= 1.0:
		return
	if not on and not box.visible:
		return
	tw = create_tween().set_parallel(true)
	if on:
		box.visible = true
		tw.tween_property(box, "modulate:a", 1.0, seconds).set_trans(Tween.TRANS_SINE)
	else:
		tw.tween_property(box, "modulate:a", 0.0, seconds * 0.7).set_trans(Tween.TRANS_SINE)
		tw.chain().tween_callback(func(): box.visible = false)
	fades[box] = tw


func _enter(p: int) -> void:
	shown_phase = p
	var name: String = LavaSession.PHASE_NAMES[p]
	_show(title_box, p == LavaSession.Phase.TITLE, 0.45)
	_show(select_box, p == LavaSession.Phase.SELECT, 0.35)
	_show(results_box, p == LavaSession.Phase.RESULTS, 0.4)
	_show(hud_root, p != LavaSession.Phase.TITLE)
	lbl_big.visible = false
	_music_to(MUSIC_DB[name], 1.6)
	MP.set_route("menu" if p == LavaSession.Phase.TITLE or p == LavaSession.Phase.SELECT or p == LavaSession.Phase.RESULTS else "game")
	_adopt_rules()
	banner_left = 0.0
	match p:
		LavaSession.Phase.COUNTDOWN:
			banner_left = 99.0
		LavaSession.Phase.PLAY:
			banner_left = 0.0 if session.attract else 7.0
		LavaSession.Phase.RESULTS:
			_fill_results()
	_publish()


## Called when the session hands over a new board: sizes the pool and puts the characters down.
func _adopt_rules() -> void:
	var r := session.rules
	if r == shown_rules:
		return
	shown_rules = r
	_layout_board(r.n)
	for tile in tiles:
		tile.reset()
	for k in gem_nodes:
		gem_nodes[k].queue_free()
	gem_nodes.clear()
	for panel in panels:
		for heart in panel.hearts:
			heart.restore()
	for seat in 2:
		var h: Node2D = hoppers[seat]
		var p := r.hopper(seat)
		h.visible = p != null
		if p != null:
			h.snap(_ground_pos(p.cell(r.n), r.n))
			h.mode = p.mode
			h.look = Vector2(0, 1)


func _on_cell_down(player: int, key: String, cell: int) -> void:
	session.cell_down(player, key, cell)
	_pump()


func _on_cell_up(player: int, key: String, cell: int) -> void:
	session.cell_up(player, key, cell)
	_pump()


## Menus can always be touched: a click or tap on a difficulty card or a results option picks it
## for anyone, and one on a seat badge makes that seat the captain.
func _input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	var phase := session.phase
	if session.paused or not ready_sent or (phase != LavaSession.Phase.SELECT and phase != LavaSession.Phase.RESULTS):
		return
	var at: Vector2 = event.position - stage_off
	for seat in 2:
		if session.joined[seat] and session.marker() and _badge_rect(seat, phase).has_point(at):
			session.set_captain(seat)
			_pump()
			return
	for i in 3:
		if _option_rect(i, phase).has_point(at):
			session.pointer(LavaConfig.LEVEL_IDS[i] if phase == LavaSession.Phase.SELECT else LavaConfig.RESULT_IDS[i])
			_pump()
			return


func _option_rect(i: int, phase: int) -> Rect2:
	if phase == LavaSession.Phase.SELECT:
		return Rect2(cards[i].position + Vector2(-200, -290), Vector2(400, 600))
	return Rect2(buttons[i].position, Vector2(420, 158))


func _badge_rect(seat: int, phase: int) -> Rect2:
	var c: Vector2 = panels[seat].badge.position
	if phase == LavaSession.Phase.RESULTS:
		c = result_rows[seat].root.position + result_rows[seat].badge.position
	return Rect2(c - Vector2(60, 60), Vector2(120, 120))


func _on_host_pause() -> void:
	if session.paused:
		return
	session.host_pause()
	get_tree().paused = true
	_fade_audio_out()
	pause_box.visible = true
	pause_box.modulate.a = 1.0
	_word(lbl_pause, "paused")
	_place_keep(lbl_pause)
	_publish()


## Stopping the music and the playing effects mid-wave is a click, which the whole-session sound
## check measures, so they ramp down first and are stopped once silent.
func _fade_audio_out() -> void:
	var old: Tween = fades.get(music)
	if old:
		old.kill()
	var tw := create_tween().set_parallel(true)
	var voices: Array = [music]
	for p in sfx.values():
		if p.playing:
			voices.append(p)
	# Linear in amplitude, so every frame's step in gain is as small as it can be.
	for voice in voices:
		var from_db: float = voice.volume_db
		tw.tween_method(func(k: float): voice.volume_db = from_db + linear_to_db(k), 1.0, 0.001, PAUSE_FADE_S)
	tw.chain().tween_callback(_silence)
	fades[music] = tw


func _silence() -> void:
	if not session.paused:
		return
	music.stream_paused = true
	for p in sfx.values():
		p.stop()


func _on_host_resume() -> void:
	if not session.paused:
		return
	music.stream_paused = false
	var target: float = MUSIC_DB[LavaSession.PHASE_NAMES[session.phase]]
	var old: Tween = fades.get(music)
	if old:
		old.kill()
	var tw := create_tween()
	tw.tween_method(func(k: float): music.volume_db = target + linear_to_db(k), 0.001, 1.0, PAUSE_FADE_S)
	fades[music] = tw
	session.host_resume()
	if session.resume_left > 1:
		worded.erase(lbl_pause)
		lbl_pause.text = "3"
		_place_keep(lbl_pause)
		sfx.count.volume_db = sfx_db.count
		sfx.count.play()


func _on_resumed() -> void:
	get_tree().paused = false
	_show(pause_box, false, 0.25)
	_publish()


func _process(delta: float) -> void:
	if not ready_sent:
		return
	acc += minf(delta, 0.1)
	while acc >= TICK:
		acc -= TICK
		session.tick()
		_pump()
	if shown_rules != session.rules:
		_adopt_rules()
	_update_view(delta)
	_publish()


## Takes every event the rules and the flow have produced and turns it into something to see and hear.
func _pump() -> void:
	for e in session.take_events():
		_on_flow_event(e)
	var r := session.rules
	if r != shown_rules:
		_adopt_rules()
	for e in r.take_events():
		_on_rule_event(e, r)


func _on_flow_event(e: Dictionary) -> void:
	match e.t:
		"phase":
			_enter(e.phase)
		"start", "confirm":
			_sfx("go", -4.0)
		"level":
			_sfx("tick", 2.0)
			_pop_cards()
		"join":
			_sfx("bonus", 2.0)
			_float_text(LavaText.t("joined"), Vector2(PANEL_X[e.seat], 740), P_COLORS[session.looks[e.seat]], 84, -70.0, 14, false)
		"count":
			_show_big(str(e.n), F_BIG, C_TEXT)
			_sfx("count")
		"go":
			_show_big(LavaText.t("go"), 300, C_GOLD)
			_sfx("go")
		"timeup":
			_show_big(LavaText.t("time_up"), 220, C_GOLD)
			_sfx("clear")
		"hold":
			_sfx("hold")
		"wave":
			bounce[e.seat] = BOUNCE_S
			_sfx("hop", -8.0, 120)
		"captain":
			if e.changed:
				_word(lbl_captain, "captain", [session.looks[e.seat] + 1])
				_place_keep(lbl_captain)
		"leave":
			MP.exit_game()
		"resume_count":
			worded.erase(lbl_pause)
			lbl_pause.text = str(e.left)
			_place_keep(lbl_pause)
			sfx.count.play()
		"resumed":
			_on_resumed()


func _show_big(text: String, size: int, color: Color) -> void:
	lbl_big.visible = true
	lbl_big.text = text
	lbl_big.add_theme_font_size_override("font_size", size)
	lbl_big.add_theme_color_override("font_color", color)
	_place(lbl_big, Vector2(960, 470), 1900)
	lbl_big.position += stage_off
	var fit: float = lbl_big.get_meta("fit", 1.0)
	lbl_big.scale = Vector2.ONE * 1.5 * fit
	lbl_big.modulate.a = 1.0
	var tw := lbl_big.create_tween()
	big_tween = tw
	tw.tween_property(lbl_big, "scale", Vector2.ONE * fit, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_interval(0.5)
	tw.tween_property(lbl_big, "modulate:a", 0.0, 0.3)
	tw.tween_callback(func(): lbl_big.visible = false)


func _on_rule_event(e: Dictionary, r: LavaRules) -> void:
	match e.t:
		"hop":
			var h: Node2D = hoppers[e.seat]
			h.hop_to(_hopper_target(e.seat, e.to, r))
			_sfx("hop", 0.0, 40)
		"blocked":
			var h: Node2D = hoppers[e.seat]
			h.bump(Vector2(LavaConfig.DX[e.dir], LavaConfig.DY[e.dir]))
			_sfx("bump", 0.0, 60)
		"crack":
			if e.lead:
				_sfx("warn")
		"brink":
			_sfx("brink", 0.0, 120)
		"break":
			tiles[e.cell].fall()
			_burst(_slab_pos(e.cell, r.n) + Vector2(0, top_size.y * 0.1), 0.7)
			_sfx("crumble", 0.0, 70)
			shake = maxf(shake, 5.0)
		"return":
			tiles[e.cell].rise()
		"burn":
			var h: Node2D = hoppers[e.seat]
			h.burn()
			_burst(_ground_pos(e.cell, r.n), 1.4)
			_sfx("hit")
			shake = maxf(shake, 14.0)
			var other := r.hopper(1 - e.seat)
			var side := -1.0 if e.seat == 0 else 1.0
			var near := 0.0
			if other != null and absi(other.x - e.cell % r.n) <= 1 and absi(other.y - e.cell / r.n) <= 1:
				# The other player is close: write the loss on the burned player's own side, and keep it low.
				side = signf(float(e.cell % r.n - other.x)) if other.x != e.cell % r.n else side
				near = 1.0
			_float_text("-1", _ground_pos(e.cell, r.n) + stage_off + Vector2(side * pitch.x * (0.52 + near * 0.15), -unit * (1.0 - 0.45 * near)), C_HURT, 110, -110.0 + 50.0 * near, 22)
			var panel: Dictionary = panels[e.seat]
			if e.hearts >= 0 and e.hearts < 3:
				panel.hearts[e.hearts].lose()
			flash_rect.color = Color(P_COLORS[session.looks[e.seat]], 0.0)
			flash_rect.color.a = 0.12
		"respawn", "wake", "bounce":
			var p := r.hopper(e.seat)
			hoppers[e.seat].place(_hopper_target(e.seat, p.cell(r.n), r))
			_sfx("count", -3.0)
		"ghost":
			var p := r.hopper(e.seat)
			hoppers[e.seat].place(_hopper_target(e.seat, p.cell(r.n), r))
			_float_text(LavaText.t("ghost"), _ground_pos(p.cell(r.n), r.n) + stage_off + Vector2(0, -unit * 1.4), Color(0.8, 0.9, 1.0), 72, -60.0, 14)
		"revive":
			var p := r.hopper(e.seat)
			hoppers[e.seat].place(_hopper_target(e.seat, p.cell(r.n), r))
			panels[e.seat].hearts[0].restore()
			_sfx("clear", -3.0)
			_float_text(LavaText.t("revive"), _ground_pos(p.cell(r.n), r.n) + stage_off + Vector2(0, -unit * 1.4), C_SAFE, 80, -70.0, 14)
		"gem_new":
			var g: Node2D = GemScript.new()
			g.u = unit
			g.position = _slab_pos(e.cell, r.n) + Vector2(0, top_size.y * 0.1)
			actor_root.add_child(g)
			gem_nodes[e.cell] = g
		"gem":
			var g: Node2D = gem_nodes.get(e.cell)
			if g:
				g.queue_free()
				gem_nodes.erase(e.cell)
			var points := LavaConfig.GHOST_GEM_POINTS if e.ghost else LavaConfig.GEM_POINTS
			_float_text("+%d" % points, _ground_pos(e.cell, r.n) + stage_off + Vector2(0, -unit * 1.5), C_GEM, 84, -80.0, 14)
			_sfx("bonus")
			_bump(panels[e.seat].gems)
		"gem_gone":
			var g: Node2D = gem_nodes.get(e.cell)
			if g:
				g.queue_free()
				gem_nodes.erase(e.cell)


## Where a character stands on a slab, moved aside when the other player shares it.
func _hopper_target(seat: int, cell: int, r: LavaRules) -> Vector2:
	var at := _ground_pos(cell, r.n)
	var other := r.hopper(1 - seat)
	if other != null and other.cell(r.n) == cell and other.mode != LavaConfig.Mode.FALLING:
		at.x += (-1.0 if seat == 0 else 1.0) * pitch.x * 0.2
	return at


func _on_landed(at: Vector2, _seat: int) -> void:
	_dust(at)
	_sfx("step", 0.0, 50)


func _burst(at: Vector2, scale_k: float) -> void:
	var p: CPUParticles2D = bursts[fx_next % bursts.size()]
	fx_next += 1
	p.position = at
	p.scale = Vector2.ONE * scale_k
	p.restart()
	p.emitting = true


func _dust(at: Vector2) -> void:
	var p: CPUParticles2D = dusts[fx_next % dusts.size()]
	fx_next += 1
	p.position = at + Vector2(0, -4)
	p.restart()
	p.emitting = true


func _pop_cards() -> void:
	pass


# --- per frame ----------------------------------------------------------------------------

func _update_view(delta: float) -> void:
	var r := session.rules
	var phase := session.phase
	var n := r.n
	var dim_target := 0.0
	match phase:
		LavaSession.Phase.TITLE:
			dim_target = 0.4
		LavaSession.Phase.SELECT:
			dim_target = 0.7
		LavaSession.Phase.RESULTS:
			dim_target = 0.8
	board_dim = move_toward(board_dim, dim_target, delta * 1.5)
	if calm_tile_mat.get_shader_parameter("dim") != board_dim:
		calm_tile_mat.set_shader_parameter("dim", board_dim)
	var bad := 0
	for i in n * n:
		var tile: Node2D = tiles[i]
		tile.set_dim(board_dim)
		var st: int = r.state[i]
		if st == 1 or st == 2:
			bad += 1
		tile.sync(st, r.timer[i], r.total[i])
	heat = move_toward(heat, minf(1.0, float(bad) / maxf(1.0, n * n * 0.3)), delta * 0.8)
	for seat in 2:
		var h: Node2D = hoppers[seat]
		var p := r.hopper(seat)
		h.visible = p != null and phase != LavaSession.Phase.TITLE and phase != LavaSession.Phase.SELECT and phase != LavaSession.Phase.RESULTS
		if p == null:
			continue
		h.mode = p.mode
		var aside: bool = p.y == 0 or r.state[(p.y - 1) * n + p.x] == LavaConfig.Slab.CRACK
		if h.badge_aside != aside:
			h.badge_aside = aside
			h.queue_redraw()
		h.protected = p.invuln > 0 and p.mode == LavaConfig.Mode.ALIVE and r.live
		if h._hop >= 1.0 and h._spawn <= 0.0:
			h.position = h.position.lerp(_hopper_target(seat, p.cell(n), r), minf(1.0, delta * 14.0))
	for cell in gem_nodes:
		gem_nodes[cell].visible = phase != LavaSession.Phase.RESULTS and phase != LavaSession.Phase.TITLE and phase != LavaSession.Phase.SELECT
		var k := r.gem_at(cell)
		if k >= 0:
			gem_nodes[cell].left_s = float(r.gems[k].left) / 60.0
	_update_hud(r, phase)
	_update_overlays(delta, phase)
	shake = move_toward(shake, 0.0, delta * 40.0)
	var off := Vector2(randf_range(-shake, shake), randf_range(-shake, shake)) if shake > 0.1 else Vector2.ZERO
	board.position = stage_off + off
	flash_rect.color.a = move_toward(flash_rect.color.a, 0.0, delta * 0.5)
	var m: ShaderMaterial = backdrop.material
	var back_dim := 0.3 if phase == LavaSession.Phase.TITLE else 0.0
	if m.get_shader_parameter("heat") != heat:
		m.set_shader_parameter("heat", heat)
	if m.get_shader_parameter("dim") != back_dim:
		m.set_shader_parameter("dim", back_dim)


func _update_hud(r: LavaRules, phase: int) -> void:
	var playing := phase == LavaSession.Phase.COUNTDOWN or phase == LavaSession.Phase.PLAY
	top_bar.visible = playing
	var left := maxi(0, (r.round_ticks - r.tick + 59) / 60) if r.live else int(r.level.seconds)
	var t_txt := str(left)
	if lbl_time.text != t_txt:
		lbl_time.text = t_txt
		_place_keep(lbl_time)
		if left <= 10 and left > 0 and playing and r.live:
			_bump(lbl_time)
			_sfx("tick", -3.0)
	var t_col := C_HURT if left <= 10 and r.live else C_TEXT
	if lbl_time.get_meta("colour", C_TEXT) != t_col:
		lbl_time.set_meta("colour", t_col)
		lbl_time.add_theme_color_override("font_color", t_col)
	_set_text(lbl_score, str(r.team_score() if r.live else 0))
	_set_text(lbl_score_cap, LavaText.t("team_score" if session.joined_count() > 1 else "score"))
	_set_text(lbl_level, "%s %d×%d" % [LavaText.t(r.level.name), r.n, r.n])
	for seat in 2:
		var panel: Dictionary = panels[seat]
		var joined: bool = session.joined[seat]
		var p := r.hopper(seat)
		var root: Control = panel.root
		root.visible = phase != LavaSession.Phase.TITLE and (joined or (phase != LavaSession.Phase.PLAY and not session.seats_final))
		root.modulate.a = 1.0 if joined else 0.55 + 0.35 * sin(Time.get_ticks_msec() * 0.005)
		var show_stats: bool = joined and playing and p != null
		for i in 3:
			var heart: Node2D = panel.hearts[i]
			heart.visible = show_stats
			if p != null and heart.full != (i < p.hearts) and r.live:
				if i < p.hearts:
					heart.restore()
		panel.gem.visible = show_stats
		panel.gems.visible = show_stats
		if p != null:
			var txt := "×%d" % (p.gems + p.ghost_gems)
			if panel.gems.text != txt:
				panel.gems.text = txt
				_place_keep(panel.gems)
		var status := ""
		if not joined:
			if phase != LavaSession.Phase.RESULTS:
				status = LavaText.t("join_here") % (session.looks[seat] + 1)
		elif p != null and r.live and phase == LavaSession.Phase.PLAY:
			match p.mode:
				LavaConfig.Mode.GHOST:
					status = LavaText.t("ghost_left") % ceili(float(p.timer) / 60.0)
				LavaConfig.Mode.AWAY:
					status = LavaText.t("asleep")
				LavaConfig.Mode.FALLING:
					status = LavaText.t("falling")
		elif joined and (phase == LavaSession.Phase.SELECT or phase == LavaSession.Phase.COUNTDOWN):
			status = LavaText.t("ready")
		if panel.status.text != status:
			panel.status.text = status
			_place_keep(panel.status)
		var is_menu := phase == LavaSession.Phase.SELECT or phase == LavaSession.Phase.RESULTS
		panel.glyph.set_state(session.held_dirs(seat), 0.0 if joined else 0.45, session.menu.hold_progress() if is_menu and session.captain() == seat else 0.0)
		var crowned: bool = is_menu and session.marker() and session.captain() == seat
		if panel.badge.get_meta("crown", false) != crowned:
			panel.badge.set_meta("crown", crowned)
			panel.badge.queue_redraw()
		panel.badge.position.y = 150.0 - _hop_height(seat)
	if banner_left > 0.0:
		banner_left -= get_process_delta_time()
		var tx := LavaText.t("teach_count" if phase == LavaSession.Phase.COUNTDOWN else "teach_play")
		if lbl_banner.text != tx:
			lbl_banner.text = tx
			_place_keep(lbl_banner)
		lbl_banner.visible = playing
		lbl_banner.modulate.a = clampf(banner_left, 0.0, 1.0)
	else:
		lbl_banner.visible = false


func _update_overlays(delta: float, phase: int) -> void:
	var st := session.phase_ticks / 60.0
	if phase == LavaSession.Phase.TITLE:
		var sub: Label = title_box.get_node("Sub")
		sub.modulate.a = 0.8 + 0.2 * sin(st * 3.2)
		for i in title_chars.size():
			var l: Label = title_chars[i]
			var home: Vector2 = l.get_meta("home", l.position)
			var ph := st * 2.1 - i * 0.55
			l.position = home + Vector2(0, -14.0 * sin(ph))
			l.rotation = 0.035 * sin(ph * 0.5 + i)
			# The glow runs through self_modulate: a theme colour set every frame lays the label out again.
			var hot := pow(0.5 + 0.5 * sin(st * 1.7 - i * 0.9), 6.0)
			l.self_modulate = TITLE_WARM.lerp(Color.WHITE, hot)
		title_glow.modulate.a = 0.4 + 0.15 * sin(st * 1.3)
	if phase == LavaSession.Phase.SELECT:
		for i in 3:
			var card: Control = cards[i]
			var sel := i == session.level_id
			var target := 1.06 if sel else 0.92
			var s := lerpf(card.scale.x, target, minf(1.0, delta * 12.0))
			card.scale = Vector2(s, s)
			card.modulate.a = lerpf(card.modulate.a, 1.0 if sel else 0.55, minf(1.0, delta * 12.0))
			_focus(card, sel, st)
	if phase == LavaSession.Phase.RESULTS:
		lbl_new.rotation = 0.04 * sin(st * 4.0)
		var armed := session.phase_ticks >= LavaConfig.RESULTS_LOCK_TICKS
		for i in 3:
			var b: Control = buttons[i]
			var sel: bool = i == session.menu.focus_index
			_focus(b, sel, st)
			b.modulate.a = (1.0 if sel else 0.7) * (1.0 if armed else 0.45)
		button_tag.position = buttons[session.menu.focus_index].position + Vector2(12, -36)
		button_tag.visible = session.marker()
		for seat in 2:
			var r: Dictionary = result_rows[seat]
			var crowned: bool = session.marker() and session.captain() == seat
			if r.badge.get_meta("crown", false) != crowned:
				r.badge.set_meta("crown", crowned)
				r.badge.queue_redraw()
			r.badge.position.y = -_hop_height(seat)
	if phase == LavaSession.Phase.SELECT:
		card_tag.visible = session.marker()
		var focused: Control = cards[session.menu.focus_index]
		card_tag.position = focused.position + Vector2(-190, -282) * focused.scale.x
	if phase == LavaSession.Phase.SELECT or phase == LavaSession.Phase.RESULTS:
		_update_hint()
	var on_menu := phase == LavaSession.Phase.SELECT or phase == LavaSession.Phase.RESULTS
	hint_box.visible = on_menu and not session.paused
	lbl_captain.visible = on_menu and session.menu.changed() and session.captain() >= 0
	var tag_look: int = session.looks[maxi(session.captain(), 0)]
	if tag_look != drawn_tag_look:
		drawn_tag_look = tag_look
		card_tag.queue_redraw()
		button_tag.queue_redraw()
	for seat in 2:
		bounce[seat] = maxf(0.0, bounce[seat] - delta)


func _hop_height(seat: int) -> float:
	var k: float = bounce[seat] / BOUNCE_S
	return 30.0 * sin(PI * (1.0 - k)) if k > 0.0 else 0.0


## The fixed hint bar: the module writes the entries from the captain's own scheme, in the language
## on screen; each shows the captain's tiles with the one to step lit, in the captain's colour.
func _update_hint() -> void:
	var m := session.menu
	hint_bar.show_items(_hint_items(), P_COLORS[session.looks[maxi(session.captain(), 0)]], Vector2(960, 1013))
	var k := m.hold_progress()
	hold_bar.visible = k > 0.0
	hold_bar.position = Vector2(-stage_off.x, 946)
	hold_bar.size = Vector2((get_viewport_rect().size.x) * k, 8)


func _hint_items() -> Array[Dictionary]:
	var m := session.menu
	if not m.idle_hint():
		return m.hint_items()
	var only: Array[Dictionary] = [{"key": "", "glyph": {}, "word": m.idle_text(), "text": m.idle_text()}]
	return only


## The steps the screen asks for now, from the state it is drawn from, for the simulated players of
## `mpstudio playtest --play` (window.__probe().shown): { player, key }, without a key when the screen
## names no tile. In play that is a slab cracking under a character: its marks say to leave and not
## where to. The gems and the way to them are the player's to see, and an empty seat's invitation to
## join is for somebody who does not play yet.
func _prompts() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if session.paused:
		return out
	match session.phase:
		LavaSession.Phase.TITLE:
			for seat in 2:
				if session.joined[seat]:
					out.append({"player": seat})
		LavaSession.Phase.SELECT, LavaSession.Phase.RESULTS:
			if session.menu.idle_hint():
				return out
			if session.captain() < 0:
				for seat in 2:
					if session.joined[seat]:
						out.append({"player": seat})
				return out
			for item in _hint_items():
				if item["key"] == session.menu.roles()["confirm"]:
					out.append({"player": session.captain(), "key": item["key"]})
		LavaSession.Phase.PLAY:
			var r := session.rules
			for p in r.players:
				var leave: bool = p.mode == LavaConfig.Mode.ALIVE and r.state[p.cell(r.n)] == LavaConfig.Slab.CRACK
				if not r.over and (leave or p.mode == LavaConfig.Mode.AWAY):
					out.append({"player": p.seat})
	return out


func _fill_results() -> void:
	var r := session.rules
	lbl_total.text = str(r.team_score())
	_place_keep(lbl_total)
	lbl_new.visible = session.new_best and r.team_score() > 0
	var shown := 0
	var rows := session.joined_count()
	for seat in 2:
		var row: Dictionary = result_rows[seat]
		var p := r.hopper(seat)
		row.root.visible = p != null
		if p == null:
			continue
		row.root.position = Vector2(0, 525 + shown * 126)
		shown += 1
		row.gems.text = "×%d" % (p.gems + p.ghost_gems)
		row.hearts.text = "×%d" % maxi(p.hearts, 0)
		_word(row.score, "points", [r.score_of(seat)])
		for l in [row.gems, row.hearts, row.score]:
			_place_keep(l)
	if rows == 1:
		for seat in 2:
			if result_rows[seat].root.visible:
				result_rows[seat].root.position.y = 585


func _bump(l: Control) -> void:
	var fit: float = l.get_meta("fit", 1.0)
	l.scale = Vector2.ONE * 1.18 * fit
	var tw := l.create_tween()
	tw.tween_property(l, "scale", Vector2.ONE * fit, 0.25).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)


## Floating text that rises by `rise` (negative is up) and fades. Wherever it starts, its whole
## path stays inside the screen with a margin, so nothing near an edge is cut off.
func _float_text(text: String, at: Vector2, color: Color, size := 72, rise := -90.0, outline := 12, add_stage := true) -> void:
	var l := _label(fx_root, text, heavy, size, color, outline)
	l.size = l.get_combined_minimum_size()
	var vp := Vector2(1920, 1080)
	var margin := vp.y * 0.03
	var half := l.size * 0.5
	var pos := at - (stage_off if add_stage else Vector2.ZERO)
	var top := minf(pos.y, pos.y + rise) - half.y
	var bottom := maxf(pos.y, pos.y + rise) + half.y
	var top_margin := HUD_BOTTOM if add_stage else margin
	if top < top_margin:
		pos.y += top_margin - top
	elif bottom > vp.y - margin:
		pos.y -= bottom - (vp.y - margin)
	pos.x = clampf(pos.x, margin + half.x, vp.x - margin - half.x)
	l.position = pos - half
	l.pivot_offset = half
	l.scale = Vector2.ONE * 0.6
	var tw := l.create_tween()
	tw.set_parallel(true)
	tw.tween_property(l, "scale", Vector2.ONE, 0.22).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(l, "position:y", l.position.y + rise, 0.9).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	tw.tween_property(l, "modulate:a", 0.0, 0.5).set_delay(0.45)
	tw.chain().tween_callback(l.queue_free)


func _publish() -> void:
	if not ready_sent:
		return
	var v := session.probe()
	MP.publish(v)
	# The bridge carries plain values only, so a list goes as text, made and sent only when it changes.
	var lists := {"next": session.next_steps(), "shown": _prompts()}
	for name in lists:
		if lists[name] != steps_told.get(name):
			steps_told[name] = lists[name]
			MP.publish({name: JSON.stringify(lists[name])})
