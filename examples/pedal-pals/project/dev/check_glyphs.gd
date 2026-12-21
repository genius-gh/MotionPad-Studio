extends SceneTree
## Fails when a character the game can show is missing from the fonts it is drawn with: the web
## build has no system fonts to fall back on. Each language declared in game.json is checked
## against its own font file and the Traditional Chinese one behind it (Strings.OWN_FONT); the
## other scripts' literal text (numbers, signs) against the Traditional Chinese file. The build
## runs it before baking the fonts.


func _init() -> void:
	var missing := {}
	var base: FontFile = load("res://fonts/%s.ttf" % Strings.BASE_FONT)
	for dir in ["res://scripts", "res://scripts/core", "res://scripts/view"]:
		for name in DirAccess.get_files_at(dir):
			if not name.ends_with(".gd") or name == "menu.gd" or name == "strings.gd":
				continue
			var text := FileAccess.get_file_as_string(dir + "/" + name)
			for i in text.length():
				var code := text.unicode_at(i)
				if code > 32 and code != 127 and not base.has_char(code):
					missing[char(code)] = true
	for lang in _languages():
		var chain: Array[FontFile] = []
		var own: String = Strings.OWN_FONT[lang]
		if own != "":
			chain.append(load("res://fonts/%s.ttf" % own))
		chain.append(base)
		var text := Strings.characters(lang)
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
		printerr("glyphs missing from fonts/*.ttf (run tools/make_font.py): ", "".join(missing.keys()))
		quit(1)


## The Strings languages of the tags in game.json "languages"; only those can appear on screen.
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
