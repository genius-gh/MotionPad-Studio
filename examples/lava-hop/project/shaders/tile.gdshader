shader_type canvas_item;
// The top face of one stone slab: stone with a lit bevel, cracks that glow while the warning
// runs, and glowing edges when it has just come back. The expensive parts run only while their
// uniform is non-zero, so a calm board is cheap. A cracking slab also carries its warning marks
// here (tile.gd): the zig-zag crack, the ring that empties with the time left, and the "!".

uniform float aspect = 1.5;
uniform float warn = 0.0;
uniform float cool = 0.0;
uniform float flash = 0.0;
uniform float dim = 0.0;
uniform float seed = 0.0;
uniform float tint = 0.0;
// 1 in the last ticks of a warning: a wider ring; white is 1 on each white-hot blink there.
uniform float final_ring = 0.0;
uniform float white = 0.0;
// Only on the material every calm slab shares (game.gd): one material lets the calm tops draw as
// one batch, so each slab finds its cell, and with it its seed and tint, from where it is drawn.
uniform bool from_position = false;
uniform vec2 grid_origin = vec2(0.0);
uniform vec2 grid_pitch = vec2(140.0, 100.0);
uniform float grid_n = 8.0;

varying flat float v_seed;
varying flat float v_tint;

void vertex() {
	v_seed = seed;
	v_tint = tint;
	if (from_position) {
		vec2 g = floor(((MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xy - grid_origin) / grid_pitch + 0.5);
		v_seed = (g.y * grid_n + g.x) * 1.618;
		v_tint = mod(g.x + g.y, 2.0);
	}
}

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

vec2 hash2(vec2 p) {
	float n = hash(p);
	return vec2(n, hash(p + n + 17.0));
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
		p = p * 2.03 + 11.7;
		a *= 0.5;
	}
	return v;
}

// Distance from p to the nearest Voronoi cell border, in cell units.
float vedge(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	float d1 = 8.0;
	float d2 = 8.0;
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 g = vec2(float(x), float(y));
			float d = length(g + hash2(i + g) * 0.85 - f);
			if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
		}
	}
	return d2 - d1;
}

float segment(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a;
	vec2 ba = b - a;
	return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

float box(vec2 p, vec2 half_size) {
	vec2 d = abs(p) - half_size;
	return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// How much of the pixel a shape covers, from its signed distance (negative inside) and the size of
// one pixel, both in the top's height.
float cover(float d, float px) {
	return clamp(0.5 - d / px, 0.0, 1.0);
}

// The warning marks over the stone. q is the point from the top's centre and w its width, both in
// the top's height; the shapes and colours are the ones the marks had as lines and arcs.
vec3 marks(vec3 col, vec2 q, float w, float px) {
	float a = clamp(warn * 2.2, 0.0, 1.0);
	vec3 hot = white > 0.5 ? vec3(1.0, 0.97, 0.85) : mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.22, 0.04), warn);
	float z = segment(q, vec2(-0.40 * w, -0.16), vec2(-0.24 * w, 0.14));
	z = min(z, segment(q, vec2(-0.24 * w, 0.14), vec2(-0.09 * w, -0.2)));
	z = min(z, segment(q, vec2(-0.09 * w, -0.2), vec2(0.07 * w, 0.2)));
	z = min(z, segment(q, vec2(0.07 * w, 0.2), vec2(0.22 * w, -0.14)));
	z = min(z, segment(q, vec2(0.22 * w, -0.14), vec2(0.40 * w, 0.16)));
	col = mix(col, vec3(0.12, 0.03, 0.01), cover(z - 0.065, px) * 0.9 * a);
	col = mix(col, hot, cover(z - 0.0375, px) * a);
	float rr = min(0.3, 0.2 * w);
	float ww = rr * 0.42 * (final_ring > 0.5 ? 1.3 : 1.0);
	float r = length(q);
	col = mix(col, vec3(0.08, 0.025, 0.012), cover(r - rr - ww * 0.9, px) * 0.88);
	float ring = cover(abs(r - rr) - ww * 0.5, px);
	col = mix(col, vec3(0.35, 0.12, 0.05), ring * 0.95);
	// The arc of the time left starts at the top and runs clockwise on screen.
	float turn = atan(q.x, -q.y);
	turn += turn < 0.0 ? TAU : 0.0;
	float left = clamp(1.0 - warn, 0.0, 1.0);
	float arc = clamp((TAU * left - turn) * r / px + 0.5, 0.0, 1.0) * clamp(turn * r / px + 0.5, 0.0, 1.0);
	col = mix(col, hot, ring * arc);
	vec3 bang = white > 0.5 ? vec3(0.9, 0.2, 0.05) : vec3(1.0, 0.97, 0.85);
	float mark = min(box(q - vec2(0.0, -0.19 * rr), vec2(0.13 * rr, 0.31 * rr)), length(q - vec2(0.0, 0.38 * rr)) - 0.15 * rr);
	return mix(col, bang, cover(mark, px));
}

void fragment() {
	vec2 sc = vec2(aspect, 1.0);
	vec2 uv = UV * sc;
	vec2 c0 = sc * 0.5;
	vec2 ruv = UV - 0.5;
	// Rounded rectangle: sd < 0 inside, in UV-height units.
	float r = 0.1;
	vec2 q = abs(uv - c0) - (c0 - r);
	float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
	float inside = -sd;
	float alpha = smoothstep(0.0, 0.01, inside);

	vec2 sp = uv * 3.2 + v_seed * 7.3;
	float n = fbm(sp * 1.6);
	vec3 stone = mix(vec3(0.27, 0.22, 0.19), vec3(0.45, 0.38, 0.32), 0.3 + 0.5 * n);
	stone *= 0.9 + 0.2 * noise(uv * 60.0 + v_seed * 13.0);
	float e0 = vedge(uv * 2.2 + v_seed * 5.1);
	stone *= 0.6 + 0.4 * smoothstep(0.012, 0.035, e0);
	stone *= 1.0 + 0.1 * (smoothstep(0.03, 0.05, e0) - smoothstep(0.05, 0.09, e0));
	stone *= 1.0 + 0.09 * v_tint;
	float band = 1.0 - smoothstep(0.0, 0.07, inside);
	vec2 dir = normalize(ruv + vec2(1e-4));
	float lit = dot(dir, normalize(vec2(-0.5, -1.0)));
	stone *= 1.0 + band * lit * 0.6;
	stone += vec3(0.55, 0.16, 0.02) * (1.0 - smoothstep(0.0, 0.14, inside)) * 0.28;

	vec3 col = stone;
	if (warn > 0.0) {
		float freq = mix(7.0, 26.0, warn * warn);
		float pulse = 0.55 + 0.45 * sin(TIME * freq);
		float e = vedge(uv * 3.1 + v_seed * 3.1);
		float reach = smoothstep(warn * 1.1 + 0.1, warn * 1.1 - 0.15, length(ruv * sc) * 1.3);
		float width = mix(0.03, 0.12, warn);
		float crack = (1.0 - smoothstep(width * 0.45, width, e)) * reach;
		float halo = exp(-e * mix(30.0, 11.0, warn)) * reach;
		vec3 hot = mix(vec3(1.0, 0.35, 0.02), vec3(1.0, 0.85, 0.35), warn);
		col = mix(col, col * vec3(1.55, 0.55, 0.35) + vec3(0.34, 0.05, 0.0), clamp(warn * 1.5, 0.0, 1.0) * (0.55 + 0.4 * pulse));
		col += hot * halo * (0.35 + 0.65 * pulse) * (0.4 + 0.8 * warn);
		col = mix(col, hot * 1.3, crack * (0.6 + 0.4 * pulse));
	}
	if (cool > 0.0) {
		col += vec3(1.0, 0.5, 0.12) * (1.0 - smoothstep(0.0, 0.16, inside)) * cool * 1.4;
	}
	col += vec3(1.0, 0.82, 0.55) * flash;
	col *= 1.0 - 0.62 * dim;
	if (warn > 0.0) {
		vec2 mq = uv - c0;
		col = marks(col, mq, aspect, max((fwidth(mq.x) + fwidth(mq.y)) * 0.5, 1e-5));
	}
	COLOR = vec4(col, alpha * COLOR.a);
}
