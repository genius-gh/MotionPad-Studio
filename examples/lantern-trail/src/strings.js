// All on-screen text. Traditional Chinese is primary; English is the fallback for any other
// browser language. tools/make-font.mjs bakes exactly the characters used here.
export const STRINGS = {
  zh: {
    title: '燈火小徑',
    subtitle: '兩人一起，把燈火送回老燈塔',
    keys: '準備好了嗎？',
    stage1: '第一關　青苔森林',
    stage2: '第二關　水晶洞穴',
    stage3: '第三關　暮光山脊',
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
    stageWord: '關',
    seconds: '秒',
    left: '左',
    right: '右',
    up: '跳',
    hit: '打',
  },
  en: {
    title: 'Lantern Trail',
    subtitle: 'Carry the light home together',
    keys: 'Ready?',
    stage1: 'Stage 1  Mossy Wood',
    stage2: 'Stage 2  Crystal Cave',
    stage3: 'Stage 3  Dusk Ridge',
    boss: 'Moth King',
    p0: 'Ember',
    p1: 'Mellow',
    helper: 'Helper',
    walk: 'Hold ← → to walk',
    jump: 'Step ↑ to jump',
    attack: 'Step ★ to swing',
    team: 'Hit the same foe together: team strike!',
    revive: 'Stay close to lift your partner up',
    plate: 'Stand on the plate to open the gate',
    shield: 'Hit together to break the shield',
    guided: 'The lanterns guide you home',
    score: 'Score',
    combo: 'Team',
    clear: 'Stage clear!',
    lines: { clear: 'Clear bonus', time: 'Speed bonus', together: 'Together bonus', safe: 'No-fall bonus' },
    resultsTitle: 'Journey complete!',
    ranks: ['Glimmer', 'Warm', 'Bright', 'Radiant'],
    stars: 'Stars',
    total: 'Total',
    stageWord: '',
    seconds: 's',
    left: 'L',
    right: 'R',
    up: 'Jump',
    hit: 'Hit',
  },
}

// Text of the HTML menu layer. It is drawn by the browser's own fonts, so it is not part of the
// glyph atlas and tools/make-font.mjs does not read it.
export const MENU_TEXT = {
  zh: {
    menuLang: 'zh-TW',
    labels: { start: '出發！', again: '再玩一次', title: '回到標題' },
    captainNow: (n) => `現在隊長是 ${n} 號`,
  },
  en: {
    menuLang: 'en',
    labels: { start: 'Start', again: 'Play again', title: 'Back to title' },
    captainNow: (n) => `Captain is now ${n}`,
  },
}

export function pickLanguage(lang) {
  return typeof lang === 'string' && /^zh/i.test(lang) ? 'zh' : 'en'
}

export function allCharacters() {
  const seen = new Set()
  const walk = (v) => { if (typeof v === 'string') for (const ch of v) seen.add(ch); else if (Array.isArray(v)) v.forEach(walk); else if (v) Object.values(v).forEach(walk) }
  walk(STRINGS)
  for (let c = 32; c < 127; c++) seen.add(String.fromCharCode(c))
  return [...seen].sort()
}
