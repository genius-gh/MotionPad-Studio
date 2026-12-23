class_name Racer
extends RefCounted
## One kart's state. Plain data; RaceSim is the only writer.

var seat := 0
var group := 0 ## the mat group: number, colour and shape follow it, never the seat index
var awake := false
var strokes := 0
var held: Array[bool] = [false, false]
var last_foot := -1
var last_down_ms := -1.0e9
var last_gap := -1.0
var idle_t := 0.0 ## seconds of the race since the last stroke; stands still before GO
var groove := 0
var power := 0.0
var s := 0.0
var prev_s := 0.0
var v := 0.0
var lane := 1.0
var lane_target := 1
var lane_vis := 1.0
var lane_cooldown := 0.0
var boost_t := 0.0
var slow_t := 0.0
var shield := false
var shield_t := 0.0
var lap := 0
var finished := false
var finish_time := -1.0
var rank := 0
var assist := 1.0
var tilt := 0.0
