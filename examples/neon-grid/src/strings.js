// Every text the player reads, in the four languages of MotionPad Play, and how the language is
// chosen. Terms follow the platform's shared term list: a cell is a square (格, マス), the centre
// cell is the rest square (休息格, 休憩マス), the mat is the mat (地墊, マット). Entries named in
// HTML_KEYS carry a little markup and are set as HTML; every other entry is plain text.

export const LANGUAGES = Object.freeze(['zh-Hant', 'zh-Hans', 'en', 'ja'])
export const DEFAULT_LANGUAGE = 'en'
export const HTML_KEYS = Object.freeze(['hint', 'banner', 'coachNext'])

const TC = '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Source Han Sans TC", "Microsoft JhengHei", "Heiti TC"'
const SC = '"PingFang SC", "Noto Sans SC", "Noto Sans CJK SC", "Source Han Sans SC", "Microsoft YaHei", "Heiti SC"'
const JP = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans CJK JP", "Source Han Sans JP", "Yu Gothic", "Meiryo"'
const LATIN = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial'

export const STRINGS = Object.freeze({
  'zh-Hant': {
    font: `${TC}, system-ui, sans-serif`,
    logo: '霓虹九宮格',
    loading: (percent) => `載入中… ${percent}%`,
    loadError: '無法載入，請重新開啟遊戲',
    start: '踩任一格開始',
    howtoHead: '光圈收到中心，就踩那一格',
    howtoStand: '站在休息格上，踩向亮起的格子',
    howtoDouble: '兩格同時亮，兩腳一起踩',
    hint: '光圈收到<b>最小</b>的那一刻踩',
    paused: '暫停',
    ready: (parts, seconds) => `準備　${parts} 段 · ${seconds} 秒`,
    sections: { warmup: '暖身', faster: '加速', full: '全速' },
    banner: (name, bpm) => `${name}！<small>${bpm} BPM</small>`,
    early: '偏早',
    late: '偏晚',
    bestCombo: '最大連擊',
    accuracy: '準確率',
    replay: '踩其他任一格再玩',
    leave: (seconds) => `長踩左前格 ${seconds} 秒離開`,
    coachNext: (perfects, rank) => `再 ${perfects} 個 <span class="perfect">PERFECT</span><br>就升 <b class="next">${rank}</b> 級`,
    coachTop: '最高等級！換下一位來挑戰',
    tips: {
      early: '步子偏早：等光圈收到最小再踩',
      late: '步子偏晚：光圈快收完就出腳',
      home: '踩完回到休息格，下一拍更好接',
      beat: '跟著鼓點踩，光圈收到最小就是拍點',
    },
    tileLeave: '離開',
    tileHome: '休息格',
  },
  'zh-Hans': {
    font: `${SC}, system-ui, sans-serif`,
    logo: '霓虹九宫格',
    loading: (percent) => `加载中… ${percent}%`,
    loadError: '无法加载，请重新打开游戏',
    start: '踩任意一格开始',
    howtoHead: '光圈收到中心，就踩那一格',
    howtoStand: '站在休息格上，踩向亮起的格子',
    howtoDouble: '两格同时亮，两脚一起踩',
    hint: '光圈收到<b>最小</b>的那一刻踩',
    paused: '暂停',
    ready: (parts, seconds) => `准备　${parts} 段 · ${seconds} 秒`,
    sections: { warmup: '热身', faster: '加速', full: '全速' },
    banner: (name, bpm) => `${name}！<small>${bpm} BPM</small>`,
    early: '偏早',
    late: '偏晚',
    bestCombo: '最大连击',
    accuracy: '准确率',
    replay: '踩其他任意一格再玩',
    leave: (seconds) => `长踩左前格 ${seconds} 秒离开`,
    coachNext: (perfects, rank) => `再 ${perfects} 个 <span class="perfect">PERFECT</span><br>就升 <b class="next">${rank}</b> 级`,
    coachTop: '最高等级！换下一位来挑战',
    tips: {
      early: '步子偏早：等光圈收到最小再踩',
      late: '步子偏晚：光圈快收完就出脚',
      home: '踩完回到休息格，下一拍更好接',
      beat: '跟着鼓点踩，光圈收到最小就是拍点',
    },
    tileLeave: '离开',
    tileHome: '休息格',
  },
  en: {
    font: `${LATIN}, ${TC}, sans-serif`,
    logo: '霓虹九宮格',
    loading: (percent) => `Loading… ${percent}%`,
    loadError: 'Couldn’t load. Please reopen the game.',
    start: 'Step on any square to start',
    howtoHead: 'Step on a square as its ring closes',
    howtoStand: 'Stand on the rest square, step out to the lit square',
    howtoDouble: 'Two lit at once: step with both feet',
    hint: 'Step the moment the ring is <b>smallest</b>',
    paused: 'Paused',
    ready: (parts, seconds) => `Get ready · ${parts} parts · ${seconds} s`,
    sections: { warmup: 'Warm-up', faster: 'Faster', full: 'Full speed' },
    banner: (name, bpm) => `${name}! <small>${bpm} BPM</small>`,
    early: 'EARLY',
    late: 'LATE',
    bestCombo: 'Best combo',
    accuracy: 'Accuracy',
    replay: 'Any other square: play again',
    leave: (seconds) => `Hold the front-left square for ${seconds} s to leave`,
    coachNext: (perfects, rank) => `${perfects} more <span class="perfect">PERFECT</span>${perfects === 1 ? '' : 's'}<br>to reach rank <b class="next">${rank}</b>`,
    coachTop: 'Top rank! Next player, your turn',
    tips: {
      early: 'Stepping early: wait for the smallest ring',
      late: 'Stepping late: move as the ring closes in',
      home: 'After each step, go back to the rest square',
      beat: 'Step with the drums: the smallest ring is the beat',
    },
    tileLeave: 'LEAVE',
    tileHome: 'REST',
  },
  ja: {
    font: `${JP}, system-ui, sans-serif`,
    logo: '霓虹九宮格',
    loading: (percent) => `読み込み中… ${percent}%`,
    loadError: '読み込めませんでした。ゲームを開き直してください',
    start: 'どれかのマスを踏んでスタート',
    howtoHead: '輪が閉じたら、そのマスを踏もう',
    howtoStand: '休憩マスに立ち、光ったマスへ踏み出そう',
    howtoDouble: '2マス同時に光ったら、両足で踏もう',
    hint: '輪が<b>いちばん小さく</b>なった瞬間に踏もう',
    paused: '一時停止',
    ready: (parts, seconds) => `準備　${parts}パート・${seconds}秒`,
    sections: { warmup: 'ウォームアップ', faster: 'スピードアップ', full: 'フルスピード' },
    banner: (name, bpm) => `${name}！<small>${bpm} BPM</small>`,
    early: '早め',
    late: '遅め',
    bestCombo: '最大コンボ',
    accuracy: '精度',
    replay: 'ほかのマスを踏んでもう一度',
    leave: (seconds) => `左前のマスを${seconds}秒踏み続けて終了`,
    coachNext: (perfects, rank) => `<span class="perfect">PERFECT</span> あと${perfects}回で<br><b class="next">${rank}</b> ランクへ`,
    coachTop: '最高ランク！次の人に交代して挑戦しよう',
    tips: {
      early: '踏むのが早め：輪がいちばん小さくなるまで待とう',
      late: '踏むのが遅め：輪が閉じきる前に足を出そう',
      home: '踏んだら休憩マスに戻ると、次が踏みやすい',
      beat: 'ドラムに合わせて。輪がいちばん小さくなる瞬間が拍のタイミング',
    },
    tileLeave: '終了',
    tileHome: '休憩マス',
  },
})

/**
 * One of LANGUAGES for a BCP 47 tag, or null when the game does not have it. Case and the
 * separator (- or _) do not matter; for Chinese a script subtag decides, then the region (TW, HK
 * and MO are Traditional, every other region and a bare `zh` Simplified), as the platform maps a
 * phone's language.
 */
export function pickLanguage(tag) {
  if (typeof tag !== 'string') return null
  const parts = tag.toLowerCase().split(/[-_]/)
  if (parts[0] === 'ja') return 'ja'
  if (parts[0] === 'en') return 'en'
  if (parts[0] !== 'zh') return null
  const script = parts[1]?.length === 4 ? parts[1] : null
  if (script === 'hant') return 'zh-Hant'
  if (script === 'hans') return 'zh-Hans'
  return ['tw', 'hk', 'mo'].includes(parts[script ? 2 : 1]) ? 'zh-Hant' : 'zh-Hans'
}

/**
 * The language to show. The host's language (MotionPad.language) wins when there is one: a host
 * language the game does not have gives DEFAULT_LANGUAGE. Without one, the first of the browser's
 * languages the game has, else DEFAULT_LANGUAGE.
 */
export function chooseLanguage(hostTag, browserTags = []) {
  if (typeof hostTag === 'string') return pickLanguage(hostTag) ?? DEFAULT_LANGUAGE
  for (const tag of browserTags) {
    const lang = pickLanguage(tag)
    if (lang) return lang
  }
  return DEFAULT_LANGUAGE
}

/**
 * The results screen's two coach lines in one language, from coachLines' { next, tip }: the head as
 * HTML (coachTop at the top rank), the tip as text, empty when there is none.
 */
export function coachText(T, { next, tip }) {
  return { head: next ? T.coachNext(next.perfects, next.rank) : T.coachTop, tip: tip ? T.tips[tip] : '' }
}
