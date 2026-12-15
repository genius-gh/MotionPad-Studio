extends SceneTree
## Fails when a character in the game's scripts is missing from a bundled font: the web build
## has no system fonts to fall back on. tools/build.py runs it before exporting.


func _init() -> void:
	var missing := {}
	for weight in ["heavy", "bold"]:
		var font: FontFile = load("res://fonts/lavahop-%s.ttf" % weight)
		for name in DirAccess.get_files_at("res://scripts"):
			if not name.ends_with(".gd") or name == "menu.gd":
				continue
			var text := FileAccess.get_file_as_string("res://scripts/" + name)
			for i in text.length():
				var code := text.unicode_at(i)
				if code > 32 and code != 127 and not font.has_char(code):
					missing[char(code)] = true
	for weight in ["heavy", "bold"]:
		var menu_font: FontFile = load("res://fonts/lavahop-%s.ttf" % weight)
		for ch in _menu_text():
			if not menu_font.has_char(ch.unicode_at(0)):
				missing[ch] = true
	if missing.is_empty():
		print("glyphs: ok")
		quit(0)
	else:
		printerr("glyphs missing from fonts/lavahop-*.ttf (run tools/make_font.py): ", "".join(missing.keys()))
		quit(1)


## The menu module holds its words in every language it knows; only the languages the game
## declares in game.json can appear on screen, so only those are checked.
func _menu_text() -> String:
	var path := ProjectSettings.globalize_path("res://").path_join("../game.json")
	var game: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	var tags: Array = game.get("languages", ["en"]) if game is Dictionary else ["en"]
	return load("res://scripts/menu.gd").characters(tags)
