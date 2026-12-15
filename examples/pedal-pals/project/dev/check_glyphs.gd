extends SceneTree
## Fails when a character in the game's scripts is missing from the bundled font: the web build
## has no system fonts to fall back on. The build runs it before exporting (build.prepare).


func _init() -> void:
	var missing := {}
	var font: FontFile = load("res://fonts/pedalpals-black.ttf")
	for dir in ["res://scripts", "res://scripts/core", "res://scripts/view"]:
		for name in DirAccess.get_files_at(dir):
			if not name.ends_with(".gd") or name == "menu.gd":
				continue
			var text := FileAccess.get_file_as_string(dir + "/" + name)
			for i in text.length():
				var code := text.unicode_at(i)
				if code > 32 and code != 127 and not font.has_char(code):
					missing[char(code)] = true
	for ch in _menu_text():
		if not font.has_char(ch.unicode_at(0)):
			missing[ch] = true
	if missing.is_empty():
		print("glyphs: ok")
		quit(0)
	else:
		printerr("glyphs missing from fonts/pedalpals-black.ttf (run tools/make_font.py): ", "".join(missing.keys()))
		quit(1)


## The menu module holds its words in every language it knows; only the languages the game
## declares in game.json can appear on screen, so only those are checked.
func _menu_text() -> String:
	var path := ProjectSettings.globalize_path("res://").path_join("../game.json")
	var game: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	var tags: Array = game.get("languages", ["en"]) if game is Dictionary else ["en"]
	return load("res://scripts/menu.gd").characters(tags)
