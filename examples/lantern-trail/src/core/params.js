// Every tunable number of the rules, in one place. Times are fixed ticks (60 per second),
// lengths are logical pixels of the 1920 x 1080 playfield. DESIGN-CHOICES.md explains each group.

export const TICKS_PER_SECOND = 60
export const TICK_MS = 1000 / TICKS_PER_SECOND
export const DT = 1 / TICKS_PER_SECOND
export const W = 1920
export const H = 1080
export const GROUND_Y = 830
export const HUD_BAND = 210

export const PLAYER = Object.freeze({
  halfWidth: 38,
  height: 126,
  speed: 390,
  accel: 2700,
  friction: 3400,
  airControl: 0.7,
  jumpSpeed: 1350,
  gravity: 2900,
  maxFall: 1500,
  coyoteTicks: 8,
  edgeRoom: 20,
  jumpBufferTicks: 15,
  releaseTicks: 4,
  attackBufferTicks: 14,
  maxHp: 5,
  startHp: 5,
  stageStartHp: 3,
  invTicks: 100,
  knockback: 430,
})

export const ATTACK = Object.freeze({
  autoRange: 560,
  lungeRange: 300,
  lunge: 330,
  startup: 5,
  activeEnd: 12,
  total: 22,
  cooldown: 30,
  reach: 170,
  reachFlame: 280,
  halfHeight: 110,
  teamWindow: 48,
  comboTicks: 200,
  flameTicks: 720,
})

export const REVIVE = Object.freeze({
  radius: 190,
  ticks: 75,
  autoWithPartner: 420,
  autoAlone: 180,
  hpAfter: 3,
  autoHp: 2,
})

export const CAMERA = Object.freeze({
  smooth: 3.6,
  lead: 150,
  leadSmooth: 1.6,
  margin: 78,
  strandDistance: 1150,
  strandTicks: 180,
})

export const STAGE = Object.freeze({
  introTicks: 150,
  clearTicks: 330,
  attractClearTicks: 240,
  capTicks: 10800,
  arenaTimeout: 1800,
})

export const SCORE = Object.freeze({
  star: 10,
  bigStar: 50,
  teamStrike: 25,
  fallCost: 50,
  autoReviveCost: 30,
  timeRate: 5,
  togetherMax: 200,
  noDownBonus: 150,
  stageBonus: 100,
  rankSteps: Object.freeze([2400, 4200, 6000]),
})

export const ENEMY = Object.freeze({
  mossling: { hp: 2, hw: 48, h: 80, value: 50 },
  bat: { hp: 1, hw: 40, h: 60, value: 40 },
  roller: { hp: 3, hw: 62, h: 100, value: 120 },
  spitter: { hp: 3, hw: 50, h: 120, value: 100 },
})

export const BOSS = Object.freeze({
  hp2: 20,
  hp1: 16,
  hw: 150,
  h: 200,
  value: 1000,
  shieldCharges: 2,
  shieldTimeout: 840,
})
