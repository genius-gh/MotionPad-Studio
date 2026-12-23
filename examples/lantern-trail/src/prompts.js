// Which prompt boxes are on the screen: scene.js draws them, steps.js tells the probe about them.

/**
 * Calls visit(kind, seat) for every box that is up. kind: walk, jump or attack (over the hero of
 * `seat`), team, revive, plate or shield (in the middle, no seat). The boxes in the middle share one
 * place: lifting a fallen partner comes first, and the others wait while it shows.
 */
export function eachPrompt(s, nPlayers, visit) {
  const down = s.players.some((p, i) => p.down && (i < nPlayers || p.helper) && p.downT < 420)
  if (s.stageIndex === 0 && s.phase !== 'clear') {
    for (let i = 0; i < nPlayers; i++) {
      const p = s.players[i]
      if (p.down) continue
      if (!s.tut.walk[i]) visit('walk', i)
      else if (!s.tut.jump[i] && s.def.gaps.some((g) => g.x0 - p.x < 900 && p.x < g.x1 + 100)) visit('jump', i)
      else if (!s.tut.attack[i] && s.enemies.some((e) => !e.dead && Math.abs(e.x - p.x) < 1000)) visit('attack', i)
    }
    if (!down && nPlayers === 2 && !s.tut.team && s.tut.attack[0] && s.tut.attack[1] && s.enemies.filter((e) => !e.dead).length >= 2) visit('team')
  }
  if (down) visit('revive')
  else if (s.plate && !s.plate.latched && !s.plate.pressed && Math.abs(s.players[0].x - s.plate.x) < 900 && s.players[0].x < s.plate.gateX) visit('plate')
  else if (s.boss && s.boss.shield > 0) visit('shield')
}
