// Small canvas drawings used as textures: player shapes, chevrons, a whirlpool, a finish
// checker, a round particle. Canvas textures need no file and no network.
import * as THREE from 'three'

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function texture(c, { repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}

/** Path of one of the four player shapes, centred at (cx, cy) with radius r. */
export function shapePath(g, shape, cx, cy, r) {
  g.beginPath()
  if (shape === 'circle') g.arc(cx, cy, r, 0, Math.PI * 2)
  else if (shape === 'square') g.rect(cx - r * 0.86, cy - r * 0.86, r * 1.72, r * 1.72)
  else if (shape === 'triangle') {
    g.moveTo(cx, cy - r * 1.05)
    g.lineTo(cx + r * 1.0, cy + r * 0.78)
    g.lineTo(cx - r * 1.0, cy + r * 0.78)
    g.closePath()
  } else {
    g.moveTo(cx, cy - r * 1.1)
    g.lineTo(cx + r * 0.85, cy)
    g.lineTo(cx, cy + r * 1.1)
    g.lineTo(cx - r * 0.85, cy)
    g.closePath()
  }
}

export function shapeTexture(shape, color) {
  const c = canvas(128, 128)
  const g = c.getContext('2d')
  shapePath(g, shape, 64, 66, 44)
  g.fillStyle = color
  g.fill()
  g.lineWidth = 12
  g.lineJoin = 'round'
  g.strokeStyle = '#ffffff'
  g.stroke()
  shapePath(g, shape, 64, 66, 52)
  g.lineWidth = 4
  g.strokeStyle = 'rgba(20, 30, 60, 0.85)'
  g.stroke()
  return texture(c)
}

export function chevronTexture() {
  const c = canvas(128, 256)
  const g = c.getContext('2d')
  g.fillStyle = 'rgba(18, 34, 90, 0.62)'
  g.fillRect(0, 0, 128, 256)
  g.lineJoin = 'miter'
  for (const [y, col] of [[40, '#ffd166'], [168, '#ffd166']]) {
    g.beginPath()
    g.moveTo(14, y + 70)
    g.lineTo(64, y + 14)
    g.lineTo(114, y + 70)
    g.lineTo(114, y + 100)
    g.lineTo(64, y + 44)
    g.lineTo(14, y + 100)
    g.closePath()
    g.fillStyle = col
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = '#fff6d6'
    g.stroke()
  }
  g.lineWidth = 8
  g.strokeStyle = '#ffffff'
  g.strokeRect(4, 0, 120, 256)
  return texture(c, { repeat: true })
}

export function whirlTexture() {
  const c = canvas(256, 256)
  const g = c.getContext('2d')
  g.translate(128, 128)
  for (let arm = 0; arm < 4; arm++) {
    g.beginPath()
    for (let i = 0; i <= 60; i++) {
      const u = i / 60
      const a = arm * Math.PI / 2 + u * 3.4
      const r = 8 + u * 112
      const x = Math.cos(a) * r
      const y = Math.sin(a) * r
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.lineCap = 'round'
    g.lineWidth = 18
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)'
    g.stroke()
    g.lineWidth = 7
    g.strokeStyle = 'rgba(12, 60, 120, 0.9)'
    g.stroke()
  }
  const grad = g.createRadialGradient(0, 0, 60, 0, 0, 128)
  grad.addColorStop(0, 'rgba(10, 40, 90, 0.35)')
  grad.addColorStop(1, 'rgba(10, 40, 90, 0)')
  g.fillStyle = grad
  g.fillRect(-128, -128, 256, 256)
  return texture(c)
}

export function checkerTexture(cols, rows, a = '#ffffff', b = '#162447') {
  const c = canvas(cols * 32, rows * 32)
  const g = c.getContext('2d')
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    g.fillStyle = (x + y) % 2 ? a : b
    g.fillRect(x * 32, y * 32, 32, 32)
  }
  return texture(c, { repeat: true })
}

export function roundTexture() {
  const c = canvas(64, 64)
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.55, 'rgba(255,255,255,0.85)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return texture(c)
}

export function sunTexture() {
  const c = canvas(256, 256)
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 126)
  grad.addColorStop(0, 'rgba(255,255,240,1)')
  grad.addColorStop(0.25, 'rgba(255,248,210,0.95)')
  grad.addColorStop(0.5, 'rgba(255,240,180,0.35)')
  grad.addColorStop(1, 'rgba(255,240,180,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  return texture(c)
}
