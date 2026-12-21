class_name FxView
extends Node2D
## Small short-lived pictures: dust, sparks, rings, confetti. A fixed pool, so nothing allocates
## during a race and a burst can never grow without limit.

const MAX := 160

class P:
	var kind := 0
	var pos := Vector2.ZERO
	var vel := Vector2.ZERO
	var life := 0.0
	var span := 1.0
	var size := 4.0
	var color := Color.WHITE
	var spin := 0.0
	var angle := 0.0

const DUST := 0
const SPARK := 1
const RING := 2
const CONFETTI := 3

var art: Art
var _pool: Array[P] = []
var _next := 0
var _live := 0


func _init() -> void:
	for i in MAX:
		_pool.append(P.new())


func _take() -> P:
	_next = (_next + 1) % MAX
	return _pool[_next]


func dust(pos: Vector2, color: Color) -> void:
	var p := _take()
	p.kind = DUST
	p.pos = pos
	p.vel = Vector2(randf_range(-14, 14), randf_range(-14, 14))
	p.life = 0.5
	p.span = 0.5
	p.size = randf_range(7.0, 11.0)
	p.color = color


func spark(pos: Vector2, color: Color, count := 8, speed := 140.0) -> void:
	for i in count:
		var p := _take()
		p.kind = SPARK
		p.pos = pos
		var a := randf() * TAU
		p.vel = Vector2(cos(a), sin(a)) * randf_range(speed * 0.4, speed)
		p.life = randf_range(0.35, 0.7)
		p.span = p.life
		p.size = randf_range(3.0, 6.0)
		p.color = color


func ring(pos: Vector2, color: Color, size := 52.0) -> void:
	var p := _take()
	p.kind = RING
	p.pos = pos
	p.vel = Vector2.ZERO
	p.life = 0.35
	p.span = 0.35
	p.size = size
	p.color = color


func confetti(center: Vector2, spread: Vector2, count: int) -> void:
	var tints: Array[Color] = [Look.COLORS[0], Look.COLORS[1], Look.COLORS[2], Look.COLORS[3], Color.WHITE]
	for i in count:
		var p := _take()
		p.kind = CONFETTI
		p.pos = center + Vector2(randf_range(-spread.x, spread.x), randf_range(-spread.y, spread.y))
		p.vel = Vector2(randf_range(-40, 40), randf_range(60, 150))
		p.life = randf_range(1.6, 2.8)
		p.span = p.life
		p.size = randf_range(7.0, 12.0)
		p.color = tints[randi() % tints.size()]
		p.spin = randf_range(-6.0, 6.0)
		p.angle = randf() * TAU


func step(dt: float) -> void:
	var live := 0
	for p in _pool:
		if p.life <= 0.0:
			continue
		live += 1
		p.life -= dt
		p.pos += p.vel * dt
		p.angle += p.spin * dt
		if p.kind == CONFETTI:
			p.vel.y = minf(p.vel.y + 40.0 * dt, 170.0)
	# One more redraw after the last particle dies clears it; then nothing is drawn until the next.
	if live > 0 or _live > 0:
		queue_redraw()
	_live = live


func _draw() -> void:
	if art == null or art.texture == null:
		return
	for p in _pool:
		if p.life <= 0.0:
			continue
		var k := clampf(p.life / p.span, 0.0, 1.0)
		var c := p.color
		match p.kind:
			DUST:
				c.a *= 0.45 * k
				art.disc(self, p.pos, p.size * (1.6 - k * 0.6), c)
			SPARK:
				c.a *= minf(1.0, k * 1.6)
				art.disc(self, p.pos, p.size * k + 1.0, c)
			RING:
				c.a *= k
				art.ring(self, p.pos, p.size * (1.7 - k * 0.9), 5.0 * k + 1.0, c)
			CONFETTI:
				draw_set_transform(p.pos, p.angle, Vector2(1.0, 0.55 + 0.45 * sin(p.angle * 2.0)))
				art.rect(self, Rect2(-p.size * 0.5, -p.size * 0.5, p.size, p.size), c)
				draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
