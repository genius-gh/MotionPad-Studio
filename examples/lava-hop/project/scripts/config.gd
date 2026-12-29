class_name LavaConfig
extends RefCounted
## Numbers and shared names of the rules. Time is counted in ticks of 1/60 s.

const TPS := 60

enum Slab { SOLID, CRACK, GONE }
enum Mode { ALIVE, FALLING, GHOST, AWAY }
enum Dir { UP, DOWN, LEFT, RIGHT }
enum Level { EASY, NORMAL, HARD }

const DX := [0, 0, -1, 1]
const DY := [-1, 1, 0, 0]

## A step belongs to the player index and position name the runtime puts on the event, never to a
## cell number: a lone player on the second cross of cross2 is player 0 and steps with the same
## four names as anyone. This table is the one exception, for the unhosted preview, where the cells
## of a seat the lobby never filled arrive with no player and no name and a step on them joins
## that seat. Cell -> [seat, Dir]; it restates the cross2 preset (first cross corners, second edges).
const UNSEATED_CELLS := {
	1: [0, Dir.UP], 9: [0, Dir.DOWN], 7: [0, Dir.LEFT], 3: [0, Dir.RIGHT],
	2: [1, Dir.UP], 8: [1, Dir.DOWN], 4: [1, Dir.LEFT], 6: [1, Dir.RIGHT],
}
## The position name of each Dir, the names the menu module and the layout use.
const DIR_KEY := ["front", "back", "left", "right"]
## The menu option ids of the difficulty select (index is the Level) and of the results.
const LEVEL_IDS := ["easy", "normal", "hard"]
const RESULT_IDS := ["again", "level", "leave"]

## What a foot can do: one hop at most every HOP_LOCK_TICKS, and a person averages FOOT_STEPS_PER_S.
const HOP_TICKS := 11
const HOP_LOCK_TICKS := 12
const BLOCK_LOCK_TICKS := 6
const BUFFER_TICKS := 18
const DEBOUNCE_TICKS := 4
const FOOT_STEPS_PER_S := 3.0
## Time a player needs to see a warning and start moving, kept generous for slow reactions.
const REACTION_S := 0.5

const BRINK_TICKS := 24
const RESPAWN_TICKS := 66
const INVULN_TICKS := 120
const WAKE_INVULN_TICKS := 60
const GHOST_TICKS := 480
const AWAY_TICKS := 900
const ALL_AWAY_TICKS := 1200
const HEARTS := 3
const GEM_POINTS := 10
const GHOST_GEM_POINTS := 5
const HEART_POINTS := 15
const FIRST_CRACK_TICKS := 240
const LINE_STAGGER := 12
const RING_STAGGER := 5

const COUNTDOWN_TICKS := 180
const GO_TICKS := 48
const TIMEUP_TICKS := 100
const RESULTS_LOCK_TICKS := 90
const RESUME_TICKS := 180
const TITLE_LOCK_TICKS := 24
const SELECT_IDLE_TICKS := 5400

## A round of the demonstration (LavaSession.attract): the level, how far on its pressure begins, and the
## seed, whose first rounds seldom cut the hopper off from the gems.
const ATTRACT_LEVEL := Level.NORMAL
const ATTRACT_RAMP := 0.35
const ATTRACT_SEED := 87


## The warning a slab always gets is at least this long: one foot step plus a reaction.
static func min_warn_s() -> float:
	return 1.0 / FOOT_STEPS_PER_S + REACTION_S


## `name` is the level's LavaText word; `bad` is the share of slabs that may be warning, scheduled
## or gone at once.
static func level(id: int) -> Dictionary:
	match id:
		Level.EASY:
			return {"id": id, "name": "easy", "size": 4, "seconds": 60, "warn_start": 2.6, "warn_floor": 1.9, "gone": 3.2,
				"beat_start": 3.0, "beat_floor": 2.0, "bad": 0.31, "max_k": 2, "chaser_from": 0.25, "line_from": 0.35,
				"ring_from": 2.0, "gem_base": 2, "gem_every": 2.2, "gem_life": 8.0}
		Level.NORMAL:
			return {"id": id, "name": "normal", "size": 6, "seconds": 75, "warn_start": 2.2, "warn_floor": 1.6, "gone": 4.0,
				"beat_start": 2.6, "beat_floor": 1.5, "bad": 0.31, "max_k": 3, "chaser_from": 0.12, "line_from": 0.22,
				"ring_from": 0.5, "gem_base": 2, "gem_every": 2.2, "gem_life": 8.0}
		_:
			return {"id": Level.HARD, "name": "hard", "size": 8, "seconds": 90, "warn_start": 1.9, "warn_floor": 1.3, "gone": 4.5,
				"beat_start": 2.2, "beat_floor": 1.1, "bad": 0.34, "max_k": 4, "chaser_from": 0.1, "line_from": 0.18,
				"ring_from": 0.4, "gem_base": 3, "gem_every": 2.0, "gem_life": 8.0}
