class_name MarkerView
extends Node2D
## The tag floating over a kart: the player's colour and shape on a white plate, and, in the race,
## the place the kart holds. Readable from the sofa even when the karts bunch up. Only its position
## changes from frame to frame; the picture is drawn again when what it shows changes.

const GOLD: Array[Color] = [Color("ffcc2e"), Color("d6dde6"), Color("e39a5a"), Color("9fc4e8")]

var seat := 0
var art: Art
var _rank := -1
var _dim := false
var _below := false


## rank -1 shows no place badge.
func show_state(rank: int, dim: bool, below: bool) -> void:
	if rank == _rank and dim == _dim and below == _below:
		return
	_rank = rank
	_dim = dim
	_below = below
	queue_redraw()


func _draw() -> void:
	if art == null or art.texture == null:
		return
	var fade := 0.5 if _dim else 1.0
	var pointer := -1.0 if _below else 1.0
	art.sprite(self, "pointer", Vector2(0.0, 26.0 * pointer), Vector2(1.0, pointer), Color(Look.INK, fade))
	art.disc(self, Vector2.ZERO, 35.0, Color(Look.INK, fade))
	art.disc(self, Vector2.ZERO, 31.0, Color(Look.PAPER, fade))
	art.shape(self, seat, Vector2.ZERO, 21.0, Color(Look.COLORS[seat], fade), Color(Look.DARK[seat], fade), 5.0)
	if _rank >= 0:
		var badge := Vector2(30.0, -30.0)
		art.disc(self, badge, 20.0, Color(Look.INK, fade))
		art.disc(self, badge, 16.5, Color(GOLD[mini(_rank, 3)], fade))
		art.sprite(self, "digit_%d" % (mini(_rank, 3) + 1), badge, 1.0, Color(Look.INK, fade))
