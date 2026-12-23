// All on-screen text, in the four languages game.json declares. Canvas text is drawn from a glyph
// page baked per language by tools/make-font.mjs from exactly the characters used here; the HTML
// menu layer uses the browser's own fonts.
export const LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja']

export const STRINGS = {
  'zh-Hant': {
    title: '燈火小徑',
    subtitle: '兩人一起，把燈火送回老燈塔',
    stages: ['第一關　青苔森林', '第二關　水晶洞穴', '第三關　暮光山脊'],
    stageNames: ['青苔森林', '水晶洞穴', '暮光山脊'],
    boss: '夜蛾王',
    p0: '阿焰',
    p1: '小米',
    helper: '小幫手',
    walk: '踩住 ← → 走路',
    jump: '踩 ↑ 跳起來',
    attack: '踩 ★ 揮擊',
    team: '兩人一起打同一隻：合擊！',
    revive: '靠近夥伴，把他扶起來',
    plate: '踩住踏板，水晶門才會開',
    shield: '兩人同時打：打破護盾',
    guided: '燈火帶大家回家',
    score: '分數',
    combo: '合擊',
    clear: '過關！',
    lines: { clear: '過關獎勵', time: '速度獎勵', together: '同心獎勵', safe: '沒倒下獎勵' },
    resultsTitle: '旅程完成！',
    ranks: ['微光', '溫暖', '明亮', '閃亮'],
    stars: '星星',
    total: '總分',
    seconds: '秒',
  },
  'zh-Hans': {
    title: '灯火小径',
    subtitle: '两人一起，把灯火送回老灯塔',
    stages: ['第一关　青苔森林', '第二关　水晶洞穴', '第三关　暮光山脊'],
    stageNames: ['青苔森林', '水晶洞穴', '暮光山脊'],
    boss: '夜蛾王',
    p0: '阿焰',
    p1: '小米',
    helper: '小帮手',
    walk: '踩住 ← → 走路',
    jump: '踩 ↑ 跳起来',
    attack: '踩 ★ 挥击',
    team: '两人一起打同一只：合击！',
    revive: '靠近伙伴，把他扶起来',
    plate: '踩住踏板，水晶门才会开',
    shield: '两人同时打：打破护盾',
    guided: '灯火带大家回家',
    score: '分数',
    combo: '合击',
    clear: '过关！',
    lines: { clear: '过关奖励', time: '速度奖励', together: '同心奖励', safe: '没倒下奖励' },
    resultsTitle: '旅程完成！',
    ranks: ['微光', '温暖', '明亮', '闪亮'],
    stars: '星星',
    total: '总分',
    seconds: '秒',
  },
  en: {
    title: 'Lantern Trail',
    subtitle: 'Carry the light back to the old lighthouse together',
    stages: ['Stage 1  Mossy Wood', 'Stage 2  Crystal Cave', 'Stage 3  Dusk Ridge'],
    stageNames: ['Mossy Wood', 'Crystal Cave', 'Dusk Ridge'],
    boss: 'Moth King',
    p0: 'Ember',
    p1: 'Mellow',
    helper: 'Helper',
    walk: 'Hold ← → to walk',
    jump: 'Step ↑ to jump',
    attack: 'Step ★ to swing',
    team: 'Hit the same monster together: team strike!',
    revive: 'Stay close to lift your partner up',
    plate: 'Stand on the plate to open the crystal gate',
    shield: 'Hit together to break the shield',
    guided: 'The light guides everyone home',
    score: 'Score',
    combo: 'Team',
    clear: 'Stage clear!',
    lines: { clear: 'Clear bonus', time: 'Speed bonus', together: 'Together bonus', safe: 'Nobody-down bonus' },
    resultsTitle: 'Journey complete!',
    ranks: ['Glimmer', 'Warm', 'Bright', 'Radiant'],
    stars: 'Stars',
    total: 'Total',
    seconds: 's',
  },
  ja: {
    title: 'ともしびのこみち',
    subtitle: 'ふたりで力を合わせて、あかりを灯台へ届けよう',
    stages: ['ステージ1　こけの森', 'ステージ2　水晶のどうくつ', 'ステージ3　たそがれ尾根'],
    stageNames: ['こけの森', '水晶のどうくつ', 'たそがれ尾根'],
    boss: 'ガの王さま',
    p0: 'ホムラ',
    p1: 'キビ',
    helper: 'おたすけ',
    walk: '← → をふんだまま歩こう',
    jump: '↑ をふんでジャンプ',
    attack: '★ をふんでこうげき',
    team: 'ふたりで同じ敵をたたこう：れんけいこうげき！',
    revive: 'なかまのそばにいて、助け起こそう',
    plate: 'ふみ板に乗っていると、水晶の門が開く',
    shield: 'ふたり同時にたたいて、バリアをこわそう',
    guided: 'あかりがみんなを家まで案内するよ',
    score: 'スコア',
    combo: 'れんけい',
    clear: 'クリア！',
    lines: { clear: 'クリアボーナス', time: 'スピードボーナス', together: 'なかよしボーナス', safe: 'ノーダウンボーナス' },
    resultsTitle: '旅をやりとげた！',
    ranks: ['ほのか', 'あたたか', 'あかるい', 'かがやき'],
    stars: 'ほし',
    total: 'ごうけい',
    seconds: '秒',
  },
}

// Text of the HTML layer. It is drawn by the browser's own fonts, so it is not part of the glyph
// pages and tools/make-font.mjs does not read it. menuLang is the kit menu module's word table.
export const MENU_TEXT = {
  'zh-Hant': {
    menuLang: 'zh-TW',
    labels: { start: '出發！', again: '再玩一次', title: '回到標題' },
    captainNow: (n) => `現在隊長是 ${n} 號`,
    noWebgl: '這台裝置不支援 WebGL 2，沒辦法玩這款遊戲。',
  },
  'zh-Hans': {
    menuLang: 'zh-Hans',
    labels: { start: '出发！', again: '再玩一次', title: '回到标题' },
    captainNow: (n) => `现在队长是 ${n} 号`,
    noWebgl: '这台设备不支持 WebGL 2，没办法玩这款游戏。',
  },
  en: {
    menuLang: 'en',
    labels: { start: 'Start', again: 'Play again', title: 'Back to title' },
    captainNow: (n) => `Captain is now player ${n}`,
    noWebgl: 'This device does not support WebGL 2, so this game cannot be played.',
  },
  ja: {
    menuLang: 'ja',
    labels: { start: 'しゅっぱつ！', again: 'もう一度', title: 'タイトルへ' },
    captainNow: (n) => `キャプテンが${n}番になりました`,
    noWebgl: 'この端末は WebGL 2 に対応していないため、このゲームは遊べません。',
  },
}

// One BCP 47 tag to one of LANGS, or null when it is none of them (terms.md 4.2): for Chinese a
// script subtag decides, then the region (TW, HK and MO are Traditional, any other region and a
// bare zh are Simplified). Case and the separator (- or _) do not matter.
function matchLanguage(tag) {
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
 * The language to show. The app's display language (MotionPad.language) wins when the host gives
 * one, with English when the game does not have it; without it, the first tag in the browser's
 * list that the game has, else English.
 */
export function pickLanguage(hostLanguage, browserLanguages = []) {
  if (typeof hostLanguage === 'string') return matchLanguage(hostLanguage) ?? 'en'
  for (const tag of browserLanguages) {
    const lang = matchLanguage(tag)
    if (lang) return lang
  }
  return 'en'
}

/** Every character a language's glyph page holds: its strings, and printable ASCII for numbers. */
export function charactersFor(lang) {
  const seen = new Set()
  const walk = (v) => { if (typeof v === 'string') for (const ch of v) seen.add(ch); else if (Array.isArray(v)) v.forEach(walk); else if (v) Object.values(v).forEach(walk) }
  walk(STRINGS[lang])
  for (let c = 32; c < 127; c++) seen.add(String.fromCharCode(c))
  return [...seen].sort()
}
