class_name Sound
extends Node
## Plays the prepared files in res://audio. Nothing is made at run time. A few voices at most,
## and a sound that fires in a burst (pedalling) is rate-limited per name.

const SFX := {
	"pedal_l": preload("res://audio/pedal_l.wav"),
	"pedal_r": preload("res://audio/pedal_r.wav"),
	"lane": preload("res://audio/lane.wav"),
	"zip": preload("res://audio/zip.wav"),
	"puddle": preload("res://audio/puddle.wav"),
	"bubble": preload("res://audio/bubble.wav"),
	"pop": preload("res://audio/pop.wav"),
	"lap": preload("res://audio/lap.wav"),
	"final": preload("res://audio/final.wav"),
	"finish": preload("res://audio/finish.wav"),
	"count": preload("res://audio/count.wav"),
	"go": preload("res://audio/go.wav"),
	"choose": preload("res://audio/choose.wav"),
	"confirm": preload("res://audio/confirm.wav"),
	"fanfare": preload("res://audio/fanfare.wav"),
	"thud": preload("res://audio/thud.wav"),
}
const MUSIC := {
	"menu": preload("res://audio/music_menu.wav"),
	"meadow": preload("res://audio/music_meadow.wav"),
	"dunes": preload("res://audio/music_dunes.wav"),
	"frost": preload("res://audio/music_frost.wav"),
}
const VOICES := 8
const MIN_GAP_MS := { "pedal_l": 55, "pedal_r": 55, "lane": 150, "choose": 60 }

var enabled := true
var _voices: Array[AudioStreamPlayer] = []
var _music := AudioStreamPlayer.new()
var _last := {}
var _music_name := ""
var _music_volume := -4.0


func _ready() -> void:
	for i in VOICES:
		var p := AudioStreamPlayer.new()
		p.volume_db = -3.0
		add_child(p)
		_voices.append(p)
	_music.volume_db = _music_volume
	add_child(_music)
	for name in MUSIC:
		var stream: AudioStreamWAV = MUSIC[name]
		stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
		stream.loop_begin = 0
		stream.loop_end = stream.data.size() / 2


func play(name: String, pitch := 1.0, volume_db := 0.0) -> void:
	if not enabled or not SFX.has(name):
		return
	var now := Time.get_ticks_msec()
	if now - int(_last.get(name, -1000)) < int(MIN_GAP_MS.get(name, 0)):
		return
	_last[name] = now
	for p in _voices:
		if not p.playing:
			p.stream = SFX[name]
			p.pitch_scale = pitch
			p.volume_db = -3.0 + volume_db
			p.play()
			return


func music(name: String) -> void:
	if name == _music_name or not MUSIC.has(name):
		return
	_music_name = name
	_music.stream = MUSIC[name]
	_music.play()
