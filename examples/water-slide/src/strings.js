// Every word the player reads, in Traditional Chinese, Simplified Chinese, English and Japanese.
// tools/subset-font.py reads this file, so a character used here is always in a bundled font.
import { menuCharacters, pickLang } from './menu.js'

const zh = {
  title: '滑水道',
  subtitle: '大家一起推，把泳圈送到終點',
  pickCourse: '選一條滑道',
  course0: '悠游滑道',
  course1: '彎彎急流',
  course2: '轟隆瀑布',
  courseTag0: '慢慢練習，找到默契',
  courseTag1: '急彎、旗門與漩渦',
  courseTag2: '窄道、落差與大瀑布',
  introHelp: '站在泳圈旁，踩你的任一格，就把泳圈推出去',
  introWait: '每個人都踩一下',
  introNext: '準備出發',
  introStart: '用手點這裡，直接出發',
  anyTile: '踩任一格＝推',
  standHint: '箭頭是你把泳圈推去的方向',
  goal: '一起把泳圈推到終點',
  go: '出發！',
  paused: '暫停中',
  resumeHint: '回到格子上，準備好就繼續',
  finish: '到達終點！',
  stars: '星星',
  bumps: '碰撞',
  sync: '同步推',
  time: '時間',
  score: '分數',
  par: '目標',
  newBest: '新紀錄！',
  medalTime: '準時',
  medalStars: '星星達人',
  medalSmooth: '平穩',
  again: '再玩一次',
  next: '下一條滑道',
  backTitle: '回到開頭',
  allDone: '全部完成！',
  total: '總分',
  captainNow: '現在的隊長是 {n} 號',
  leave: '有人離開了，水流會幫忙',
  syncPop: '同步推！',
  boostPop: '加速！',
  bumpPop: '碰！',
  idleTip: '睡著了？踩一下就醒來',
  spinTip: '只有一邊在推，圈會轉、會撞岸；兩邊輪流推才會直走',
  mashTip: '慢一點、有節奏，推力更大',
  playerRed: '紅圓',
  playerYellow: '黃方',
  playerGreen: '綠三角',
  playerPurple: '紫菱',
  loading: '載入中',
}

const hans = {
  title: '滑水道',
  subtitle: '大家一起推，把泳圈送到终点',
  pickCourse: '选一条滑道',
  course0: '悠游滑道',
  course1: '弯弯急流',
  course2: '轰隆瀑布',
  courseTag0: '慢慢练习，找到默契',
  courseTag1: '急弯、旗门与漩涡',
  courseTag2: '窄道、落差与大瀑布',
  introHelp: '站在泳圈旁，踩你的任意一格，就把泳圈推出去',
  introWait: '每个人都踩一下',
  introNext: '准备出发',
  introStart: '用手点这里，直接出发',
  anyTile: '踩任意一格＝推',
  standHint: '箭头是你把泳圈推去的方向',
  goal: '一起把泳圈推到终点',
  go: '出发！',
  paused: '暂停中',
  resumeHint: '回到格子上，准备好就继续',
  finish: '到达终点！',
  stars: '星星',
  bumps: '碰撞',
  sync: '同步推',
  time: '时间',
  score: '分数',
  par: '目标',
  newBest: '新纪录！',
  medalTime: '准时',
  medalStars: '星星达人',
  medalSmooth: '平稳',
  again: '再玩一次',
  next: '下一条滑道',
  backTitle: '回到开头',
  allDone: '全部完成！',
  total: '总分',
  captainNow: '现在的队长是 {n} 号',
  leave: '有人离开了，水流会帮忙',
  syncPop: '同步推！',
  boostPop: '加速！',
  bumpPop: '碰！',
  idleTip: '睡着了？踩一下就醒来',
  spinTip: '只有一边在推，圈会转、会撞岸；两边轮流推才会直走',
  mashTip: '慢一点、有节奏，推力更大',
  playerRed: '红圆',
  playerYellow: '黄方',
  playerGreen: '绿三角',
  playerPurple: '紫菱',
  loading: '加载中',
}

const en = {
  title: 'Water Slide',
  subtitle: 'Push one swim ring to the finish, together',
  pickCourse: 'Pick a slide',
  course0: 'Lazy Run',
  course1: 'Twisty Rapids',
  course2: 'Thunder Falls',
  courseTag0: 'Take it slow and learn to move as one',
  courseTag1: 'Sharp bends, gates and whirlpools',
  courseTag2: 'Narrows, drops and a big waterfall',
  introHelp: 'Stand around the ring: any tile you step on pushes it away from you',
  introWait: 'Everyone step once',
  introNext: 'Get ready',
  introStart: 'Touch here to start now',
  anyTile: 'Any tile = push',
  standHint: 'Your arrow shows which way you push the ring',
  goal: 'Push the ring to the finish together',
  go: 'Go!',
  paused: 'Paused',
  resumeHint: 'Step back onto your tiles; the game resumes when everyone is ready',
  finish: 'Finish!',
  stars: 'Stars',
  bumps: 'Bumps',
  sync: 'Synced pushes',
  time: 'Time',
  score: 'Score',
  par: 'Par',
  newBest: 'New best!',
  medalTime: 'On time',
  medalStars: 'Star hunter',
  medalSmooth: 'Smooth',
  again: 'Same slide again',
  next: 'Next slide',
  backTitle: 'Back to the title',
  allDone: 'All done!',
  total: 'Total',
  captainNow: 'Captain is now player {n}',
  leave: 'Someone left; the water will help',
  syncPop: 'In sync!',
  boostPop: 'Boost!',
  bumpPop: 'Bump!',
  idleTip: 'Asleep? Step to wake up',
  spinTip: 'One side pushing alone spins the ring into the bank; push from both sides to go straight',
  mashTip: 'Push slower and steadier for more power',
  playerRed: 'Red circle',
  playerYellow: 'Yellow square',
  playerGreen: 'Green triangle',
  playerPurple: 'Purple diamond',
  loading: 'Loading',
}

const ja = {
  title: 'ウォータースライダー',
  subtitle: 'みんなで押して、浮き輪をゴールへ',
  pickCourse: 'コースを選ぼう',
  course0: 'のんびり水路',
  course1: 'くねくね急流',
  course2: 'ごうごう大滝',
  courseTag0: '練習して息を合わせよう',
  courseTag1: '急カーブ、旗門、渦',
  courseTag2: '狭い水路、段差、大きな滝',
  introHelp: '浮き輪のまわりに立ち、自分のマスのどれかを踏んで押し出そう',
  introWait: '全員一回ずつ踏もう',
  introNext: 'まもなくスタート',
  introStart: 'タッチですぐスタート',
  anyTile: 'どのマスでも＝押す',
  standHint: '矢印は浮き輪を押す方向',
  goal: 'みんなで浮き輪をゴールまで押そう',
  go: 'ゴー！',
  paused: '一時停止中',
  resumeHint: 'マスに戻って、準備ができたら再開します',
  finish: 'ゴール！',
  stars: 'スター',
  bumps: '衝突',
  sync: 'シンクロ',
  time: 'タイム',
  score: 'スコア',
  par: '目標',
  newBest: '新記録！',
  medalTime: '時間内',
  medalStars: 'スター名人',
  medalSmooth: 'なめらか',
  again: 'もう一度',
  next: '次のコース',
  backTitle: 'タイトルに戻る',
  allDone: '全コースクリア！',
  total: '合計',
  captainNow: 'キャプテンが{n}番に交代',
  leave: '抜けた人がいます。水の流れが手伝います',
  syncPop: 'シンクロ！',
  boostPop: '加速！',
  bumpPop: 'ドン！',
  idleTip: '寝てる？踏むと起きるよ',
  spinTip: '片側だけで押すと浮き輪が回って岸に当たる。両側から交互に押そう',
  mashTip: 'ゆっくりリズムよく押すと、もっと強く押せる',
  playerRed: '赤い丸',
  playerYellow: '黄色い四角',
  playerGreen: '緑の三角',
  playerPurple: '紫のひし形',
  loading: '読み込み中',
}

// Keys as the menu module's WORDS names them, so one reading of a language tag serves both.
export const STRINGS = { 'zh-TW': zh, 'zh-Hans': hans, en, ja }

/** The STRINGS key for a BCP 47 tag (MotionPad.language, else navigator.language), read as menu.js reads it. */
export const pickLanguage = pickLang

/** The page's lang attribute for each STRINGS key; public/style.css picks the font and the layout by it. */
export const HTML_LANG = Object.freeze({ 'zh-TW': 'zh-Hant', 'zh-Hans': 'zh-Hans', en: 'en', ja: 'ja' })

export function createText(lang) {
  const table = STRINGS[pickLanguage(lang)]
  return (key) => table[key] ?? STRINGS.en[key] ?? key
}

// Each language is drawn in a Noto Sans subset of its own script, so a Simplified or Japanese
// character keeps its own form. public/style.css puts the Traditional Chinese subset second in
// every font list: it carries the symbols, so a sign another subset lacks is still drawn.
export const FONTS = Object.freeze({
  tc: Object.freeze({ family: 'WaterUI', file: 'fonts/ui.woff2', chars: 'tools/ui-font-chars.txt', languages: Object.freeze(['zh-TW', 'en']) }),
  sc: Object.freeze({ family: 'WaterUI SC', file: 'fonts/ui-sc.woff2', chars: 'tools/ui-font-chars-sc.txt', languages: Object.freeze(['zh-Hans']) }),
  jp: Object.freeze({ family: 'WaterUI JP', file: 'fonts/ui-jp.woff2', chars: 'tools/ui-font-chars-jp.txt', languages: Object.freeze(['ja']) }),
})

/** The FONTS entry that draws a STRINGS key's text. */
export const fontOf = (lang) => Object.values(FONTS).find((f) => f.languages.includes(lang)) ?? FONTS.tc

const SYMBOLS = '0123456789:.,!?%+-×/()[]★✓←→↑↓↖↗↘↙ ·＝–ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** Characters a font subset needs: its languages' tables, the menu module's words in them, the digits and signs. */
export function fontCharacters(id = 'tc') {
  const font = FONTS[id]
  const set = new Set(SYMBOLS)
  for (const lang of font.languages) for (const v of Object.values(STRINGS[lang])) for (const ch of v) set.add(ch)
  for (const ch of menuCharacters(font.languages)) set.add(ch)
  return [...set].sort().join('')
}
