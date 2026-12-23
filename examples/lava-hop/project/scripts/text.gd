class_name LavaText
extends RefCounted
## Every word the game shows, in the four languages game.json declares, and the fonts each one is
## drawn with. The language is the host's (MotionPad.language), else the browser's, chosen the way
## the menu module chooses (MatMenu.pick_lang); anything else is English. Chinese and Japanese
## each get their own subset of Noto Sans (TC, SC, JP), so a character shared by them is drawn the
## way readers of that language expect; English uses the Traditional Chinese files, whose Latin
## letters are the same.

## MatMenu.WORDS keys, in the order game.json lists the languages.
const LANGS := ["zh-TW", "zh-Hans", "en", "ja"]
## The font files of each language: res://fonts/lavahop-<set>heavy.res and <set>bold.res.
const FONT_SETS := {"zh-TW": "", "zh-Hans": "sc-", "en": "", "ja": "jp-"}

const WORDS := {
	"title": {"zh-TW": "熔岩跳格", "zh-Hans": "熔岩跳格", "en": "Lava Hop", "ja": "ようがんジャンプ"},
	"start": {"zh-TW": "踩任一格開始", "zh-Hans": "踩任意一格开始", "en": "Step on any square to start", "ja": "どこかのマスを踏んでスタート"},
	"intro": {"zh-TW": "一到兩人，每人四個格子：前、後、左、右，在石板上跳來跳去", "zh-Hans": "一到两人，每人四个格子：前、后、左、右，在石板上跳来跳去", "en": "One or two players, four squares each: front, back, left and right", "ja": "1〜2人プレイ　前・後ろ・左・右の4マスで石の床を跳びまわろう"},
	"choose": {"zh-TW": "選擇難度", "zh-Hans": "选择难度", "en": "Choose difficulty", "ja": "難易度を選ぶ"},
	"easy": {"zh-TW": "簡單", "zh-Hans": "简单", "en": "Easy", "ja": "かんたん"},
	"normal": {"zh-TW": "普通", "zh-Hans": "普通", "en": "Normal", "ja": "ふつう"},
	"hard": {"zh-TW": "困難", "zh-Hans": "困难", "en": "Hard", "ja": "むずかしい"},
	# Board size twice, then the round's seconds.
	"level_info": {"zh-TW": "%d×%d · %d 秒", "zh-Hans": "%d×%d · %d 秒", "en": "%d×%d · %d s", "ja": "%d×%d・%d秒"},
	"easy_note": {"zh-TW": "輕鬆上手", "zh-Hans": "轻松上手", "en": "Easy to pick up", "ja": "はじめてでも安心"},
	"normal_note": {"zh-TW": "大家一起玩", "zh-Hans": "大家一起玩", "en": "For everyone", "ja": "みんなで"},
	"hard_note": {"zh-TW": "挑戰高手", "zh-Hans": "挑战高手", "en": "A real challenge", "ja": "上級者むけ"},
	"results": {"zh-TW": "本局結果", "zh-Hans": "本局结果", "en": "Results", "ja": "今回の結果"},
	"total": {"zh-TW": "總分", "zh-Hans": "总分", "en": "Total", "ja": "合計"},
	"new_best": {"zh-TW": "新紀錄！", "zh-Hans": "新纪录！", "en": "New best!", "ja": "新記録！"},
	"again": {"zh-TW": "再玩一次", "zh-Hans": "再玩一次", "en": "Play again", "ja": "もう一回"},
	"level": {"zh-TW": "換難度", "zh-Hans": "换难度", "en": "Change difficulty", "ja": "難易度変更"},
	"leave": {"zh-TW": "離開", "zh-Hans": "离开", "en": "Leave", "ja": "終了"},
	"paused": {"zh-TW": "暫停中", "zh-Hans": "暂停中", "en": "Paused", "ja": "一時停止中"},
	"joined": {"zh-TW": "加入！", "zh-Hans": "加入！", "en": "Joined!", "ja": "参加！"},
	"ghost": {"zh-TW": "變成幽靈", "zh-Hans": "变成幽灵", "en": "Ghost!", "ja": "おばけに！"},
	"revive": {"zh-TW": "回來了！", "zh-Hans": "回来了！", "en": "Back in!", "ja": "ふっかつ！"},
	"go": {"zh-TW": "跳！", "zh-Hans": "跳！", "en": "Hop!", "ja": "ジャンプ！"},
	"time_up": {"zh-TW": "時間到！", "zh-Hans": "时间到！", "en": "Time's up!", "ja": "タイムアップ！"},
	# The new captain's seat number.
	"captain": {"zh-TW": "隊長換成 %d 號", "zh-Hans": "队长换成 %d 号", "en": "Captain is now %d", "ja": "キャプテンが%d番に交代"},
	"score": {"zh-TW": "分數", "zh-Hans": "分数", "en": "Score", "ja": "スコア"},
	"team_score": {"zh-TW": "隊伍分數", "zh-Hans": "队伍分数", "en": "Team score", "ja": "チームスコア"},
	# The seat number of a seat nobody has taken yet.
	"join_here": {"zh-TW": "第 %d 位玩家\n踩這組任一格加入", "zh-Hans": "第 %d 位玩家\n踩这组任意一格加入", "en": "Player %d\nstep on any of these to join", "ja": "プレイヤー%d\nマスを踏んで参加"},
	# Seconds until a ghost comes back.
	"ghost_left": {"zh-TW": "幽靈 %d 秒後回來", "zh-Hans": "幽灵 %d 秒后回来", "en": "Ghost: back in %d s", "ja": "おばけ　あと%d秒"},
	"asleep": {"zh-TW": "睡著了\n踩一下回來", "zh-Hans": "睡着了\n踩一下回来", "en": "Asleep\nstep to come back", "ja": "おやすみ中\n踏んで戻ろう"},
	"falling": {"zh-TW": "掉進熔岩…", "zh-Hans": "掉进熔岩…", "en": "Into the lava…", "ja": "溶岩に落ちた…"},
	"ready": {"zh-TW": "準備好了", "zh-Hans": "准备好了", "en": "Ready", "ja": "準備OK"},
	"teach_count": {"zh-TW": "踩你的四個格子：前＝往上跳，後＝往下跳，左、右＝往兩旁跳。快跳離冒紅光的石板！", "zh-Hans": "踩你的四个格子：前＝往上跳，后＝往下跳，左、右＝往两旁跳。快跳离冒红光的石板！", "en": "Front: up. Back: down. Left, right: sideways. Run from glowing slabs!", "ja": "前で上、後ろで下、左右で横にジャンプ　赤く光る床から逃げよう！"},
	"teach_play": {"zh-TW": "冒紅光、裂開的石板會掉進熔岩。撿藍色晶石得分", "zh-Hans": "冒红光、裂开的石板会掉进熔岩。捡蓝色晶石得分", "en": "Glowing, cracked slabs sink into the lava. Grab blue gems for points", "ja": "赤く光ってひびが入った床は溶岩に沈む　青い宝石で得点"},
	# A player's points on the results.
	"points": {"zh-TW": "%d 分", "zh-Hans": "%d 分", "en": "%d pts", "ja": "%d点"},
	# The tile names in the side legend, which shows a name only when it is one character (pad_glyph.gd).
	"front": {"zh-TW": "前", "zh-Hans": "前", "en": "Front", "ja": "前"},
	"back": {"zh-TW": "後", "zh-Hans": "后", "en": "Back", "ja": "後"},
	"left": {"zh-TW": "左", "zh-Hans": "左", "en": "Left", "ja": "左"},
	"right": {"zh-TW": "右", "zh-Hans": "右", "en": "Right", "ja": "右"},
}

## A MatMenu.WORDS key: the language on screen now.
static var lang := "zh-TW"


## Takes the language from a BCP 47 tag (MotionPad.language, or the browser's locale).
static func use(tag: Variant) -> void:
	lang = MatMenu.pick_lang(tag)


static func t(key: String) -> String:
	var entry: Dictionary = WORDS[key]
	return str(entry.get(lang, entry["en"]))


## The BCP 47 tag MatMenu.characters reads for a WORDS key.
static func tag_of(language: String) -> String:
	return {"zh-TW": "zh-Hant", "zh-Hans": "zh-Hans", "en": "en", "ja": "ja"}[language]


## Every character a language can put on screen: its words here and the menu module's.
static func characters(language: String) -> String:
	var out := {}
	for key in WORDS:
		var text: String = WORDS[key][language]
		for i in text.length():
			out[text[i]] = true
	var menu := MatMenu.characters([tag_of(language)])
	for i in menu.length():
		out[menu[i]] = true
	var chars := out.keys()
	chars.sort()
	return "".join(chars)
