// UI icons: hearts, cell icons and the player badges used by the HUD and the prompts.
const { shape, ell, poly, rrect, circle, OUT } = Art
Art.def('ui_heart', 64, 64, 32, 32, (c) => { shape(c, '#ff5a7a', (p) => { p.moveTo(0, 22); p.bezierCurveTo(-36, -4, -22, -30, 0, -12); p.bezierCurveTo(22, -30, 36, -4, 0, 22); p.closePath() }, 5) })
Art.def('ui_heart_empty', 64, 64, 32, 32, (c) => { c.globalAlpha = 0.55; shape(c, '#3a2a4a', (p) => { p.moveTo(0, 22); p.bezierCurveTo(-36, -4, -22, -30, 0, -12); p.bezierCurveTo(22, -30, 36, -4, 0, 22); p.closePath() }, 5) })
Art.def('ui_left', 96, 96, 48, 48, (c) => { shape(c, '#fff', poly([-30, 0, 6, -32, 6, -12, 32, -12, 32, 12, 6, 12, 6, 32]), 6) })
Art.def('ui_right', 96, 96, 48, 48, (c) => { shape(c, '#fff', poly([30, 0, -6, -32, -6, -12, -32, -12, -32, 12, -6, 12, -6, 32]), 6) })
Art.def('ui_jump', 96, 96, 48, 48, (c) => { shape(c, '#fff', poly([0, -34, 32, 0, 12, 0, 12, 32, -12, 32, -12, 0, -32, 0]), 6) })
Art.def('ui_attack', 96, 96, 48, 48, (c) => { shape(c, '#fff', Art.star5(0, 2, 36, 15), 6) })
Art.def('ui_circle', 64, 64, 32, 32, (c) => { shape(c, OUT, circle(0, 0, 26), 0); shape(c, '#fff', circle(0, 0, 16), 0) })
Art.def('ui_square', 64, 64, 32, 32, (c) => { shape(c, OUT, rrect(-26, -26, 52, 52, 10), 0); shape(c, '#fff', rrect(-15, -15, 30, 30, 5), 0) })
Art.def('ui_cell', 128, 128, 64, 64, (c) => { shape(c, '#fff', rrect(-56, -56, 112, 112, 22), 8) })
Art.def('ui_lantern_on', 80, 100, 40, 50, (c) => { shape(c, '#ffd34d', rrect(-24, -34, 48, 62, 14), 6); shape(c, '#fff6c2', rrect(-12, -22, 24, 38, 8), 0); shape(c, '#7a4a28', rrect(-20, -44, 40, 12, 5), 5) })
Art.def('ui_lantern_off', 80, 100, 40, 50, (c) => { shape(c, '#4a4060', rrect(-24, -34, 48, 62, 14), 6); shape(c, '#7a4a28', rrect(-20, -44, 40, 12, 5), 5) })
