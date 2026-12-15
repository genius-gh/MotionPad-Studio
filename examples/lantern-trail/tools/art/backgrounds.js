// Parallax strips. Both layers repeat every 1920 px, so every feature is drawn three times.
const THEMES = {
  wood: { sky: ['#14305a', '#2a6b78', '#8fc7a0'], far: '#2b5c6e', mid: '#1c4a52', orb: '#fff3c2', orbAt: [1380, 230], kind: 'hills' },
  cave: { sky: ['#1a1240', '#3a2a74', '#6a4aa8'], far: '#3a3070', mid: '#2a2258', orb: '#9fe8ff', orbAt: [520, 300], kind: 'cave' },
  ridge: { sky: ['#3a2a5a', '#d2607a', '#ffb870'], far: '#7a4a78', mid: '#4f3260', orb: '#fff0b0', orbAt: [1200, 420], kind: 'peaks' },
}
for (const [id, t] of Object.entries(THEMES)) {
  Art.backgrounds.push({
    name: `bg-${id}-far`, w: 1920, h: 1080,
    draw(c, w, h) {
      const g = c.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, t.sky[0]); g.addColorStop(0.55, t.sky[1]); g.addColorStop(1, t.sky[2])
      c.fillStyle = g; c.fillRect(0, 0, w, h)
      const r = Art.mulberry(id.length * 991 + 3)
      for (let i = 0; i < 70; i++) { c.globalAlpha = 0.3 + r() * 0.5; c.fillStyle = '#fff'; c.beginPath(); c.arc(r() * w, r() * h * 0.5, 1 + r() * 2.2, 0, 7); c.fill() }
      c.globalAlpha = 0.18; c.fillStyle = t.orb; c.beginPath(); c.arc(t.orbAt[0], t.orbAt[1], 120, 0, 7); c.fill()
      c.globalAlpha = 0.35; c.beginPath(); c.arc(t.orbAt[0], t.orbAt[1], 84, 0, 7); c.fill()
      c.globalAlpha = 1; c.fillStyle = t.orb; c.beginPath(); c.arc(t.orbAt[0], t.orbAt[1], 56, 0, 7); c.fill()
      c.fillStyle = t.far
      const q = Art.mulberry(id.length * 31 + 9)
      const base = 760
      for (let k = 0; k < 7; k++) {
        const x = (k / 7) * w + q() * 120
        const hh = 140 + q() * 190
        const ww = 200 + q() * 160
        for (const off of [-w, 0, w]) {
          c.beginPath()
          if (t.kind === 'peaks') { c.moveTo(x + off - ww, base + 40); c.lineTo(x + off - 20, base - hh - 120); c.lineTo(x + off + 30, base - hh - 100); c.lineTo(x + off + ww, base + 40) }
          else if (t.kind === 'cave') { c.moveTo(x + off - ww * 0.4, 0); c.lineTo(x + off, hh * 1.2 + 60); c.lineTo(x + off + ww * 0.4, 0) }
          else { c.ellipse(x + off, base + 60, ww, hh * 0.8, 0, Math.PI, 0) }
          c.closePath(); c.fill()
        }
      }
      c.fillRect(0, base + 40, w, h - base)
    },
  })
  Art.backgrounds.push({
    name: `bg-${id}-mid`, w: 1920, h: 640,
    draw(c, w, h) {
      c.clearRect(0, 0, w, h)
      const r = Art.mulberry(id.length * 17 + 41)
      c.fillStyle = t.mid
      for (let k = 0; k < 14; k++) {
        const x = (k / 14) * w + r() * 60
        const hh = 150 + r() * 260
        for (const off of [-w, 0, w]) {
          c.beginPath()
          if (t.kind === 'peaks') { c.moveTo(x + off - 70, h); c.lineTo(x + off - 10, h - hh * 0.6); c.lineTo(x + off + 20, h - hh); c.lineTo(x + off + 80, h) }
          else if (t.kind === 'cave') { c.moveTo(x + off - 40, h); c.lineTo(x + off, h - hh * 0.8); c.lineTo(x + off + 40, h) }
          else { c.rect(x + off - 12, h - hh * 0.5, 24, hh * 0.5); c.ellipse(x + off, h - hh * 0.6, 50 + r() * 20, hh * 0.45, 0, 0, 7) }
          c.closePath(); c.fill()
        }
      }
      if (t.kind === 'cave') for (let k = 0; k < 18; k++) { c.fillStyle = k % 2 ? '#8fe0ff' : '#c9a8ff'; c.globalAlpha = 0.5; const x = r() * w; c.beginPath(); c.moveTo(x, h); c.lineTo(x + 14, h - 70 - r() * 80); c.lineTo(x + 28, h); c.fill() }
      c.globalAlpha = 1
      c.fillStyle = t.mid; c.fillRect(0, h - 50, w, 50)
    },
  })
}
