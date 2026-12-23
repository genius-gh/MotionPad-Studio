// A plain WebGL 2 sprite batcher: textured, tinted, rotated quads in logical pixels (y down).
// One dynamic buffer, one shader; the batch is flushed when the texture changes or it is full.
const MAX_QUADS = 6000
const VERT = `#version 300 es
in vec2 a_pos; in vec2 a_uv; in vec4 a_col;
uniform vec2 u_res; uniform vec2 u_off;
out vec2 v_uv; out vec4 v_col;
void main() {
  vec2 p = (a_pos + u_off) / u_res * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  v_uv = a_uv; v_col = a_col;
}`
const FRAG = `#version 300 es
precision mediump float;
in vec2 v_uv; in vec4 v_col;
uniform sampler2D u_tex;
out vec4 o;
void main() { o = texture(u_tex, v_uv) * v_col; }`

function compile(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  return shader
}

export function createGL(canvas, width, height) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  const floats = new Float32Array(MAX_QUADS * 4 * 5)
  const colors = new Uint32Array(floats.buffer)
  const index = new Uint16Array(MAX_QUADS * 6)
  for (let i = 0; i < MAX_QUADS; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6)

  let offLoc = null
  let white = null
  let count = 0
  let bound = null
  let calls = 0
  let quads = 0

  /** Everything the context holds but the pictures: at the start, and again when a lost context is back, empty. */
  function setup() {
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT))
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    gl.uniform2f(gl.getUniformLocation(program, 'u_res'), width, height)
    gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0)
    offLoc = gl.getUniformLocation(program, 'u_off')
    gl.uniform2f(offLoc, 0, 0)

    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, floats.byteLength, gl.DYNAMIC_DRAW)
    const ibo = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
    const stride = 20
    for (const [name, size, type, norm, off] of [['a_pos', 2, gl.FLOAT, false, 0], ['a_uv', 2, gl.FLOAT, false, 8], ['a_col', 4, gl.UNSIGNED_BYTE, true, 16]]) {
      const loc = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, type, norm, stride, off)
    }
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.DEPTH_TEST)
    count = 0
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    white = { tex, w: 1, h: 1 }
    bound = null
  }
  setup()

  function texture(source) {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    bound = tex
    return { tex, w: source.width, h: source.height }
  }

  function flush() {
    if (count === 0) return
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, floats, 0, count * 20)
    gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, 0)
    calls++
    count = 0
  }

  function use(t) {
    if (bound !== t.tex) { flush(); gl.bindTexture(gl.TEXTURE_2D, t.tex); bound = t.tex }
  }

  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)))
  const pack = (r, g, b, a) => ((byte(a) << 24) | (byte(b) << 16) | (byte(g) << 8) | byte(r)) >>> 0

  /**
   * Draws region (sx, sy, sw, sh) of texture t into a box dw x dh whose pivot (px, py), measured
   * inside the box, sits at (x, y). Rotation is around the pivot; sign of dw flips horizontally.
   */
  function draw(t, sx, sy, sw, sh, x, y, dw, dh, px = 0, py = 0, rot = 0, tint = 1, alpha = 1, r = 1, g = 1, b = 1) {
    use(t)
    if (count >= MAX_QUADS) flush()
    let u0 = sx / t.w
    let u1 = (sx + sw) / t.w
    const v0 = sy / t.h
    const v1 = (sy + sh) / t.h
    if (dw < 0) { dw = -dw; px = dw - px; const k = u0; u0 = u1; u1 = k }
    const c = pack(r * tint, g * tint, b * tint, alpha)
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    const xs = [-px, dw - px, dw - px, -px]
    const ys = [-py, -py, dh - py, dh - py]
    const us = [u0, u1, u1, u0]
    const vs = [v0, v0, v1, v1]
    let o = count * 20
    for (let i = 0; i < 4; i++) {
      floats[o++] = x + xs[i] * cos - ys[i] * sin
      floats[o++] = y + xs[i] * sin + ys[i] * cos
      floats[o++] = us[i]
      floats[o++] = vs[i]
      colors[o++] = c
    }
    count++
    quads++
  }

  function rect(x, y, w, h, r, g, b, a = 1) { draw(white, 0, 0, 1, 1, x, y, w, h, 0, 0, 0, 1, a, r, g, b) }

  function release(t) {
    if (bound === t.tex) { flush(); bound = null }
    gl.deleteTexture(t.tex)
  }

  function resize(w, h) {
    canvas.width = w
    canvas.height = h
    gl.viewport(0, 0, w, h)
  }

  return {
    gl, texture, release, draw, rect, flush, resize, restore: setup,
    setOffset(x, y) { flush(); gl.uniform2f(offLoc, x, y) },
    clear(r, g, b) { gl.clearColor(r, g, b, 1); gl.clear(gl.COLOR_BUFFER_BIT) },
    stats() { const s = { calls, quads }; calls = 0; quads = 0; return s },
  }
}
