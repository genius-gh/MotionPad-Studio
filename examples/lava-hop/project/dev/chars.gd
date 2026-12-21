extends SceneTree
## Prints, as one JSON line, every character each language can put on screen (LavaText.characters,
## which includes the menu module's words). tools/make_font.py reads it to cut the font subsets.
## Loaded by path: run outside the editor, the class list may not know LavaText yet.


func _init() -> void:
	var text: Script = load("res://scripts/text.gd")
	var out := {}
	for lang in text.LANGS:
		out[lang] = text.characters(lang)
	print("CHARS ", JSON.stringify(out))
	quit(0)
