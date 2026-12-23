class_name Strings
extends RefCounted
## Every word the game puts on screen, in the four languages game.json declares. Traditional
## Chinese is the original. The language is the host's (MotionPad.language), else the browser's,
## read as the menu module reads it (MatMenu.pick_lang); one language is shown at a time.
## tools/make_font.py takes the characters of each language from characters().

const LANGS: Array[String] = ["zh-TW", "zh-Hans", "en", "ja"]
## The font file (fonts/<name>.ttf, baked to .res) of each language's own glyphs. Traditional
## Chinese and English are drawn with BASE_FONT; the others put a file of their own in front of
## it, holding only the characters it lacks or draws differently (tools/make_font.py).
const BASE_FONT := "pedalpals-black"
const OWN_FONT := { "zh-TW": "", "en": "", "zh-Hans": "pedalpals-sc-black", "ja": "pedalpals-jp-black" }

const WORDS := {
	"zh-TW": {
		"title": "踏踏小車隊",
		"title_sub": "左腳、右腳，輪流踏！",
		"title_hint": "踏幾下，小車就跑起來",
		"pick": "選一條賽道",
		"meadow": "草原小徑",
		"dunes": "沙丘彎道",
		"frost": "冰湖滑道",
		"meadow_note": "平坦好騎",
		"dunes_note": "軟沙地會變慢",
		"frost_note": "冰面會滑行",
		"warm": "熱身！左、右、左、右",
		"warm_lane": "同一隻腳快速踏兩下：換車道",
		"zip": "加速板",
		"bubble": "泡泡盾",
		"puddle": "果凍坑",
		"wake": "踏一下就出發",
		"go": "出發！",
		"lap": "第 %d / %d 圈",
		"final_lap": "最後一圈！",
		"finish": "衝線！",
		"podium": "頒獎台",
		"race_again": "再來一場",
		"pick_again": "再選一條賽道",
		"captain_now": "現在隊長是 %d 號",
		"absent": "沒有參加",
		"left": "左",
		"right": "右",
		"paused": "暫停中",
	},
	"zh-Hans": {
		"title": "踏踏小车队",
		"title_sub": "左脚、右脚，轮流踏！",
		"title_hint": "踏几下，小车就跑起来",
		"pick": "选一条赛道",
		"meadow": "草原小径",
		"dunes": "沙丘弯道",
		"frost": "冰湖滑道",
		"meadow_note": "平坦好骑",
		"dunes_note": "软沙地会变慢",
		"frost_note": "冰面会滑行",
		"warm": "热身！左、右、左、右",
		"warm_lane": "同一只脚快速踏两下：换车道",
		"zip": "加速板",
		"bubble": "泡泡盾",
		"puddle": "果冻坑",
		"wake": "踏一下就出发",
		"go": "出发！",
		"lap": "第 %d / %d 圈",
		"final_lap": "最后一圈！",
		"finish": "冲线！",
		"podium": "颁奖台",
		"race_again": "再来一场",
		"pick_again": "再选一条赛道",
		"captain_now": "现在队长是 %d 号",
		"absent": "没有参加",
		"left": "左",
		"right": "右",
		"paused": "暂停中",
	},
	"en": {
		"title": "Pedal Pals",
		"title_sub": "Left foot, right foot, one after the other!",
		"title_hint": "Step a few times and your kart rolls",
		"pick": "Pick a track",
		"meadow": "Meadow Loop",
		"dunes": "Dune Bends",
		"frost": "Frost Lake",
		"meadow_note": "Smooth and easy",
		"dunes_note": "Soft sand slows you",
		"frost_note": "Ice makes you glide",
		"warm": "Warm up! Left, right, left, right",
		"warm_lane": "Two quick steps on one foot: change lane",
		"zip": "Zip pad",
		"bubble": "Bubble shield",
		"puddle": "Jelly puddle",
		"wake": "Step to start",
		"go": "GO!",
		"lap": "Lap %d of %d",
		"final_lap": "Final lap!",
		"finish": "Finish!",
		"podium": "Podium",
		"race_again": "Race again",
		"pick_again": "Pick another track",
		"captain_now": "Captain is now player %d",
		"absent": "Not playing",
		"left": "L",
		"right": "R",
		"paused": "Paused",
	},
	"ja": {
		"title": "ふみふみカート隊",
		"title_sub": "左足、右足、交互に踏もう！",
		"title_hint": "何回か踏むと、カートが走りだす",
		"pick": "コースを選ぼう",
		"meadow": "草原コース",
		"dunes": "砂丘カーブ",
		"frost": "氷の湖コース",
		"meadow_note": "平らで走りやすい",
		"dunes_note": "やわらかい砂で遅くなる",
		"frost_note": "氷の上はすべる",
		"warm": "ウォームアップ！左、右、左、右",
		"warm_lane": "同じ足ですばやく2回踏む：レーン変更",
		"zip": "ダッシュ板",
		"bubble": "バブルシールド",
		"puddle": "ゼリーだまり",
		"wake": "踏むとスタート",
		"go": "スタート！",
		"lap": "ラップ %d / %d",
		"final_lap": "ファイナルラップ！",
		"finish": "ゴール！",
		"podium": "表彰台",
		"race_again": "もう一度レース",
		"pick_again": "ほかのコースを選ぶ",
		"captain_now": "キャプテンが%d番に交代",
		"absent": "不参加",
		"left": "左",
		"right": "右",
		"paused": "一時停止中",
	},
}

## The language shown now: a key of WORDS.
static var lang := "zh-TW"


## The word for `key` in the language shown now.
static func t(key: String) -> String:
	return word(lang, key)


static func word(language: String, key: String) -> String:
	var table: Dictionary = WORDS.get(language, WORDS["en"])
	return str(table.get(key, WORDS["en"].get(key, key)))


static func clock(seconds: float) -> String:
	var total := maxi(0, int(seconds * 10.0))
	return "%d:%02d.%d" % [total / 600, (total / 10) % 60, total % 10]


## Every character `language` can put on screen: its words, the menu module's words in that
## language, and the digits and signs of times and counters.
static func characters(language: String) -> String:
	var out := {}
	for value in WORDS[language].values():
		for ch in str(value):
			out[ch] = true
	for ch in MatMenu.characters([language]):
		out[ch] = true
	for ch in "0123456789:.%/P":
		out[ch] = true
	var chars := out.keys()
	chars.sort()
	return "".join(chars)
