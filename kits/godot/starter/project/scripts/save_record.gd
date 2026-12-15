class_name SaveRecord
extends RefCounted
## What the game keeps between runs, with no nodes: save.gd moves it to the host or to user://.
## Replace the fields, keep the habits: a version number, defaults for anything missing or
## damaged, and a record that stays small.

const VERSION := 1
const MAX_BEST := 1000000000


static func defaults() -> Dictionary:
	return { "version": VERSION, "best": 0 }


## Anything the game gets back from storage (text, a parsed value, null) becomes a good record. A
## record of an older version is read by its own rules; one from a newer game keeps what this
## version understands.
static func parse(raw: Variant) -> Dictionary:
	var data: Variant = raw
	if raw is String:
		data = JSON.parse_string(raw)
	if not data is Dictionary:
		return defaults()
	var best: Variant = data.get("best", 0)
	if not (best is int or best is float) or is_nan(best) or is_inf(best):
		return defaults()
	return { "version": VERSION, "best": clampi(int(best), 0, MAX_BEST) }


static func pack(record: Dictionary) -> String:
	return JSON.stringify(record)


## The record after a finished round; "improved" tells the menu to say so.
static func after_round(record: Dictionary, score: int) -> Dictionary:
	var next := parse(record)
	next["improved"] = score > int(next["best"])
	if next["improved"]:
		next["best"] = clampi(score, 0, MAX_BEST)
	return next


## Reads user://-style storage; a missing or damaged file gives the defaults.
static func read_file(path: String) -> Dictionary:
	var cfg := ConfigFile.new()
	if cfg.load(path) != OK:
		return defaults()
	return parse(cfg.get_value("save", "record", ""))


static func write_file(path: String, record: Dictionary) -> bool:
	var cfg := ConfigFile.new()
	cfg.set_value("save", "record", pack(record))
	return cfg.save(path) == OK
