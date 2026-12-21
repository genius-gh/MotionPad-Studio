extends RefCounted
## The words on screen: every language game.json declares has every word, with the same numbers
## to fill in; the language picked from a host's tag; the number in "captain is now".


func run(h: RefCounted) -> void:
	_languages(h)
	_words(h)
	_picked(h)
	_captain_number(h)


func _languages(h: RefCounted) -> void:
	var path := ProjectSettings.globalize_path("res://").path_join("../game.json")
	var game: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	h.check(game is Dictionary, "game.json reads")
	var declared := []
	for tag in game.get("languages", []):
		declared.append(MatMenu.pick_lang(tag))
	declared.sort()
	var have := Strings.LANGS.duplicate()
	have.sort()
	h.check(declared == have, "game.json declares the languages Strings has: %s" % [declared])
	for lang in Strings.LANGS:
		h.check(Strings.OWN_FONT.has(lang), "%s has a font set" % lang)


func _words(h: RefCounted) -> void:
	var keys: Array = Strings.WORDS["zh-TW"].keys()
	for lang in Strings.LANGS:
		var table: Dictionary = Strings.WORDS[lang]
		h.check(table.keys().size() == keys.size(), "%s has as many words as the original" % lang)
		for key in keys:
			h.check(table.has(key) and str(table[key]) != "", "%s has a word for %s" % [lang, key])
			if not table.has(key):
				continue
			var want := str(Strings.WORDS["zh-TW"][key]).count("%d")
			h.check(str(table[key]).count("%d") == want, "%s %s fills in %d number(s)" % [lang, key, want])
	h.check(Strings.word("ja", "lap") % [2, 3] == "ラップ 2 / 3", "the lap counter fills in")
	h.check(Strings.word("en", "captain_now") % 2 == "Captain is now player 2", "the captain line fills in")
	h.check(Strings.word("fr", "go") == "GO!", "a language it does not have falls back to English")


func _picked(h: RefCounted) -> void:
	var cases := { "zh-TW": "zh-TW", "zh-Hant-HK": "zh-TW", "zh_TW": "zh-TW", "zh-CN": "zh-Hans",
		"zh-Hans": "zh-Hans", "ja-JP": "ja", "en-US": "en", "fr": "en", "": "en" }
	for tag in cases:
		h.check(MatMenu.pick_lang(tag) == cases[tag], "the tag %s shows %s" % [tag, cases[tag]])
	for lang in Strings.LANGS:
		var chars := Strings.characters(lang)
		for ch in str(Strings.WORDS[lang]["title"]):
			h.check(chars.contains(ch), "%s: the font list holds the title's %s" % [lang, ch])


# The banner when the captain changes names the number the captain wears, not their player index.
func _captain_number(h: RefCounted) -> void:
	var pair := Flow.new(2, 1, [0, 1] as Array[int], [1, 0] as Array[int])
	h.check(pair.captain_number() == 0, "no captain before anyone steps")
	pair.feed({ "type": "down", "player": 0, "key": "left", "t": 0.0 })
	pair.step()
	h.check(pair.menu.captain == 0, "player 0 leads after the first step")
	h.check(pair.captain_number() == 2, "player 0 stands on the second group, so the captain is number 2")
	var plain := Flow.new(2, 1)
	plain.feed({ "type": "down", "player": 1, "key": "right", "t": 0.0 })
	plain.step()
	h.check(plain.captain_number() == 2, "no groups from the host: player 1 is number 2")
