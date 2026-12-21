extends RefCounted
## Text test for scripts/text.gd: every word is there in the four languages, a word takes the same
## numbers to fill in in every language (a mismatch would stop the game when it is shown), the
## languages game.json declares are the ones the table has, and each language's text fits the
## fonts it is drawn with. Run through res://dev/run_tests.gd.

var t := TestKit.new()
const T := preload("res://scripts/text.gd")
const FORMAT := ["%d", "%s"]


func run() -> TestKit:
	for key in T.WORDS:
		var entry: Dictionary = T.WORDS[key]
		var counts := {}
		for lang in T.LANGS:
			var text := str(entry.get(lang, ""))
			t.check(text != "", "%s has %s" % [key, lang])
			var n := 0
			for f in FORMAT:
				n += text.count(f)
			counts[lang] = n
		t.check(counts.values().min() == counts.values().max(), "%s takes the same numbers in every language %s" % [key, counts])
	var game: Variant = JSON.parse_string(FileAccess.get_file_as_string(ProjectSettings.globalize_path("res://").path_join("../game.json")))
	var declared := []
	for tag in game.get("languages", []):
		declared.append(MatMenu.pick_lang(tag))
	declared.sort()
	var table: Array = T.LANGS.duplicate()
	table.sort()
	t.check(declared == table, "game.json declares the table's languages: %s" % [declared])
	for tag in ["zh-TW", "zh-Hant", "zh-HK", "zh-CN", "zh-Hans-CN", "zh_SG", "ja-JP", "en-US", "fr", ""]:
		t.check(T.LANGS.has(MatMenu.pick_lang(tag)), "%s picks a language the table has" % tag)
	for weight in ["heavy", "bold"]:
		var base: FontFile = load("res://fonts/lavahop-%s.ttf" % weight)
		for lang in T.LANGS:
			var own: String = T.FONT_SETS[lang]
			var front: FontFile = load("res://fonts/lavahop-%s%s.ttf" % [own, weight]) if own != "" else null
			var text := T.characters(lang)
			var missing := ""
			for i in text.length():
				var code := text.unicode_at(i)
				if code <= 32:
					continue
				if not base.has_char(code) and not (front != null and front.has_char(code)):
					missing += text[i]
			t.check(missing == "", "%s %s draws every character (missing: %s)" % [lang, weight, missing])
	return t.finish("text")
