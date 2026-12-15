// Every word the player reads. Traditional Chinese first; English when the browser asks for it.
// tools/subset-font.py reads this file, so a character used here is always in the bundled font.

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
  par: '標準',
  newBest: '新紀錄！',
  medalTime: '準時',
  medalStars: '星星達人',
  medalSmooth: '平穩',
  again: '再玩一次',
  next: '下一條滑道',
  backTitle: '回到開頭',
  allDone: '全部完成！',
  total: '總分',
  captainNow: '現在帶頭的是 {n} 號',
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

const en = {
  title: 'Water Slide',
  subtitle: 'Push one swim ring to the finish, together',
  pickCourse: 'Pick a slide',
  course0: 'Lazy Run',
  course1: 'Twisty Rapids',
  course2: 'Thunder Falls',
  courseTag0: 'Easy start, find your rhythm',
  courseTag1: 'Sharp bends, gates and whirlpools',
  courseTag2: 'Narrows, drops and a big waterfall',
  introHelp: 'Stand around the ring: any tile you step on pushes it away from you',
  introWait: 'Everyone step once',
  introNext: 'Get ready',
  introStart: 'Touch here to start now',
  anyTile: 'Any tile = push',
  standHint: 'Your arrow is the way you push the ring',
  goal: 'Push the ring to the finish together',
  go: 'Go!',
  paused: 'Paused',
  resumeHint: 'Stand back on your tiles; the game goes on when you are ready',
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
  captainNow: 'Captain is now {n}',
  leave: 'Someone left; the water will help',
  syncPop: 'In sync!',
  boostPop: 'Boost!',
  bumpPop: 'Bump!',
  idleTip: 'Asleep? Step to wake up',
  spinTip: 'One side pushing alone spins the ring into the bank; push from both sides to go straight',
  mashTip: 'Slower and steadier pushes harder',
  playerRed: 'Red circle',
  playerYellow: 'Yellow square',
  playerGreen: 'Green triangle',
  playerPurple: 'Purple diamond',
  loading: 'Loading',
}

export const STRINGS = { 'zh-TW': zh, en }

export function pickLanguage(lang) {
  return typeof lang === 'string' && /^zh/i.test(lang) ? 'zh-TW' : 'en'
}

export function createText(lang) {
  const table = STRINGS[pickLanguage(lang)]
  return (key) => table[key] ?? STRINGS.en[key] ?? key
}

// The words the captain menu module (menu.js) writes in the hint bar, kept here so the font has them.
const MENU_WORDS = '前後左右上一個下一個確定返回兩格一起秒按住離開用手點畫面來選踩你的格第一個踩的人操作選單大家準備好就自己任隊長再帶已先開始沒動可以換'

/** Characters the zh-TW table, the menu words, the arrows and the digits need from the font. */
export function fontCharacters() {
  const set = new Set(`0123456789:.,!?%+-×/()[]★✓←→↑↓↖↗↘↙ ·＝ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz${MENU_WORDS}`)
  for (const table of Object.values(STRINGS)) for (const v of Object.values(table)) for (const ch of v) set.add(ch)
  return [...set].sort().join('')
}
