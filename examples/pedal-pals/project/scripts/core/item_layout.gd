class_name ItemLayout
extends RefCounted
## Where the items and the soft-sand patches of a track are. Seeded, so a track looks the same
## every time it is raced with the same seed, and a replay finds every item where it was.

const ZIP := "zip"
const PUDDLE := "puddle"
const BUBBLE := "bubble"

## Per-track weights of the row types, and the surface it drives on.
const FLAVOUR := {
	"meadow": { "zip": 3, "puddle": 3, "bubble": 2, "sand": 0, "response": 3.2, "coast": 1.3 },
	"dunes": { "zip": 3, "puddle": 2, "bubble": 2, "sand": 3, "response": 3.0, "coast": 1.7 },
	"frost": { "zip": 4, "puddle": 2, "bubble": 2, "sand": 0, "response": 1.7, "coast": 0.55 },
}
const FIRST_ROW := 520.0
const LAST_GAP := 300.0
const ROW_MIN := 300.0
const ROW_MAX := 470.0


## Returns { "items": Array[Dictionary], "zones": Array[Dictionary] }.
static func generate(track: TrackData, seed_value: int) -> Dictionary:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var flavour: Dictionary = FLAVOUR[track.id]
	var items: Array[Dictionary] = []
	var zones: Array[Dictionary] = []
	var s := FIRST_ROW + rng.randf() * 120.0
	var last_kind := ""
	while s < track.length - LAST_GAP:
		var kind := _pick(rng, flavour, last_kind)
		last_kind = kind
		var lane := rng.randi_range(0, TrackData.LANES - 1)
		match kind:
			ZIP:
				items.append(_item(ZIP, s, lane))
				if rng.randf() < 0.45:
					items.append(_item(PUDDLE, s, (lane + rng.randi_range(1, 2)) % TrackData.LANES))
			PUDDLE:
				items.append(_item(PUDDLE, s, lane))
				if rng.randf() < 0.4:
					items.append(_item(PUDDLE, s + 70.0, (lane + 1) % TrackData.LANES))
			BUBBLE:
				items.append(_item(BUBBLE, s, lane))
		s += ROW_MIN + rng.randf() * (ROW_MAX - ROW_MIN)
	var patches: int = flavour["sand"]
	for i in patches:
		var start := (float(i) + 0.35 + rng.randf() * 0.3) * track.length / float(patches)
		var clear_lane := rng.randi_range(0, TrackData.LANES - 1)
		zones.append({ "s0": start, "s1": start + 380.0, "clear": clear_lane, "slow": 0.7 })
	return { "items": items, "zones": zones }


static func _item(kind: String, s: float, lane: int) -> Dictionary:
	return { "kind": kind, "s": s, "lane": lane, "back_t": 0.0 }


static func _pick(rng: RandomNumberGenerator, flavour: Dictionary, last_kind: String) -> String:
	var kinds := [ZIP, PUDDLE, BUBBLE]
	var total := 0
	for k in kinds:
		if k == PUDDLE and last_kind == PUDDLE:
			continue
		total += int(flavour[k])
	var roll := rng.randi_range(0, total - 1)
	for k in kinds:
		if k == PUDDLE and last_kind == PUDDLE:
			continue
		roll -= int(flavour[k])
		if roll < 0:
			return k
	return ZIP
