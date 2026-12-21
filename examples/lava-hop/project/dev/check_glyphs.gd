extends SceneTree
## Fails when a character the game can show is missing from the fonts it is drawn with: the web
## build has no system fonts to fall back on. Each language declared in game.json is checked
## against its own font files and the Traditional Chinese ones behind them (LavaText); the other
## scripts' literal text (numbers, signs) against the Traditional Chinese files. The build runs it
## before baking the fonts.


func _init() -> void:
	var missing := {}
	for weight in ["heavy", "bold"]:
		var base: FontFile = load("res://fonts/lavahop-%s.ttf" % weight)
		for name in DirAccess.get_files_at("res://scripts"):
			if not name.ends_with(".gd") or name == "menu.gd" or name == "text.gd":
				continue
			var text := FileAccess.get_file_as_string("res://scripts/" + name)
			for i in text.length():
				var code := text.unicode_at(i)
				if code > 32 and code != 127 and not base.has_char(code):
					missing[char(code)] = true
		for lang in _languages():
			var chain: Array[FontFile] = []
			var own: String = LavaText.FONT_SETS[lang]
			if own != "":
				chain.append(load("res://fonts/lavahop-%s%s.ttf" % [own, weight]))
			chain.append(base)
			var text := LavaText.characters(lang)
			for i in text.length():
				var code := text.unicode_at(i)
				if code <= 32 or code == 127:
					continue
				var found := false
				for f in chain:
					found = found or f.has_char(code)
				if not found:
					missing[char(code)] = true
	if missing.is_empty():
		print("glyphs: ok")
		quit(0)
	else:
		printerr("glyphs missing from fonts/lavahop-*.ttf (run tools/make_font.py): ", "".join(missing.keys()))
		quit(1)


## The LavaText languages of the tags in game.json "languages"; only those can appear on screen.
func _languages() -> Array:
	var path := ProjectSettings.globalize_path("res://").path_join("../game.json")
	var game: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	var tags: Array = game.get("languages", ["en"]) if game is Dictionary else ["en"]
	var out := []
	for tag in tags:
		var lang := MatMenu.pick_lang(tag)
		if not out.has(lang):
			out.append(lang)
	return out
