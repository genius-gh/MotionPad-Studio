extends SceneTree
## Prints, as one JSON line, every character each language can put on screen (Strings.characters,
## which includes the menu module's words). tools/make_font.py reads it to cut the font subsets.
## Loaded by path: run outside the editor, the class list may not know Strings yet.


func _init() -> void:
	var strings: Script = load("res://scripts/strings.gd")
	var out := {}
	for lang in strings.LANGS:
		out[lang] = strings.characters(lang)
	print("CHARS ", JSON.stringify(out))
	quit(0)
