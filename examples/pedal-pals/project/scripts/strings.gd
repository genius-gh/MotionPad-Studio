class_name Strings
extends RefCounted
## Every word on screen. Traditional Chinese is the main text; English is the line under it and
## the fallback when a key has no Chinese entry. tools/make_font.py reads this file to know which
## characters the bundled font must hold.

const ZH := {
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
	"place": "第%d名",
	"time": "時間",
	"paused": "暫停中",
}

const EN := {
	"title": "Pedal Pals",
	"title_sub": "Left foot, right foot, take turns!",
	"title_hint": "Step to roll your kart",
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
	"captain_now": "Captain is now %d",
	"absent": "Not playing",
	"left": "L",
	"right": "R",
	"place": "%s place",
	"time": "Time",
	"paused": "Paused",
}


static func zh(key: String) -> String:
	return ZH.get(key, EN.get(key, key))


static func en(key: String) -> String:
	return EN.get(key, key)


static func ordinal(n: int) -> String:
	return ["1st", "2nd", "3rd", "4th"][clampi(n - 1, 0, 3)]


static func clock(seconds: float) -> String:
	var total := maxi(0, int(seconds * 10.0))
	return "%d:%02d.%d" % [total / 600, (total / 10) % 60, total % 10]
