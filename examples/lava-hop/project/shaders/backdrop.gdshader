shader_type canvas_item;
// Full-screen backdrop: dark basalt with faint veins, a warm glow around the board, and the
// lava pit the slabs sit over (seen in the gaps between them and where a slab has fallen).

uniform vec2 size = vec2(1920.0, 1080.0);
// Centre and half extent of the lava pit, and the corner radius.
uniform vec4 board = vec4(960.0, 540.0, 580.0, 420.0);
uniform float corner = 40.0;
uniform float heat = 0.0;
uniform float dim = 0.0;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	for (int i = 0; i < 3; i++) {
		v += a * noise(p);
		p = p * 2.07 + 7.1;
		a *= 0.5;
	}
	return v;
}

void fragment() {
	vec2 px = UV * size;
	vec2 q = abs(px - board.xy) - (board.zw - corner);
	float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
	vec3 col;
	if (sd < 0.0) {
		float h = fbm(px / 110.0 + vec2(TIME * 0.13, -TIME * 0.09));
		vec3 l = mix(vec3(0.3, 0.025, 0.0), vec3(0.95, 0.33, 0.02), smoothstep(0.3, 0.7, h));
		l = mix(l, vec3(1.0, 0.75, 0.3), smoothstep(0.7, 0.88, h));
		col = l * (0.62 + 0.3 * heat);
	} else {
		vec2 p = px / 240.0;
		float n = fbm(p);
		col = mix(vec3(0.03, 0.019, 0.017), vec3(0.12, 0.075, 0.058), n);
		float v = abs(noise(p * 1.6 + vec2(TIME * 0.02, 0.0)) - 0.5);
		col += vec3(0.7, 0.14, 0.0) * (1.0 - smoothstep(0.0, 0.025, v)) * 0.2 * (0.6 + 0.4 * sin(TIME * 0.8 + n * 7.0));
		float glow = exp(-sd / 260.0);
		col += vec3(0.6, 0.19, 0.035) * glow * (0.3 + 0.3 * heat);
		col *= mix(0.35, 1.0, smoothstep(0.0, 14.0, sd));
		vec2 c = UV - 0.5;
		col *= 1.0 - dot(c, c) * 1.2;
	}
	col *= 1.0 - 0.6 * dim;
	COLOR = vec4(col, 1.0);
}
