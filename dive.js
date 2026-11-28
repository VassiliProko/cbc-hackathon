// "Dither fade": the scroll transition from the terminal screen into the About section.
// The picture breaks up into a red beam, the beam dithers away, and About fades in through glitchy dither.
//
// How it fits together:
//   - site-3d.js renders the 3D scene as before, then hands its canvas to capture() and calls draw(t).
//   - A second canvas on top runs the shader over that frame and over a snapshot of the About section.
//   - At the end of the journey the real About section, overlapped by one screen, takes over.
// Without WebGL 2, or with reduced motion, nothing here applies and the page keeps its plain scroll.
// Explorations: ../explorations/screen-dive/ ("Dither fade", round 4).

const TUNING = {
	colorSplit: 0.6,
	glitch: 0.6,
	grain: 0.55,             // dot and dither size, 0 fine .. 1 chunky
	diveTall: 6.5,           // how far the picture stretches vertically as we go into the screen
	diveWide: 2.0,           // and how far it widens
	diveRush: 2.5,           // extra stretch towards the top and bottom edges
	maxDpr: 1.25,            // canvas pixels per CSS px: the effect is chunky, and its shader is costly
	phoneMaxDpr: 1.5,
};
const SHOW_FROM = 0.06;      // below this the shader output equals the 3D frame, so the layer stays hidden

export function createDive({ stage, source, about }) {
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	const canvas = document.createElement("canvas");
	canvas.className = "dive-canvas";
	canvas.setAttribute("aria-hidden", "true");
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
	if (!gl) return null;

	let program, uniforms, textures;
	function build() {
		program = link(gl, VERTEX, FRAGMENT);
		if (!program) return false;
		uniforms = Object.fromEntries(["uScene", "uAbout", "uRes", "uT", "uTime"].map((n) => [n, gl.getUniformLocation(program, n)]));
		textures = [makeTexture(gl), makeTexture(gl)];
		gl.bindVertexArray(gl.createVertexArray());
		return true;
	}
	if (!build()) return null;

	const styles = document.createElement("link");
	styles.rel = "stylesheet";
	styles.href = new URL("dive.css?v=2", import.meta.url).href;
	document.head.append(styles);
	stage.querySelector(".screen-fill").after(canvas);

	const paper = document.createElement("canvas");      // snapshot of the About section
	let enabled = true, lost = false, capturedKey = "", aboutStale = true;
	const active = () => enabled && !lost && !reducedMotion.matches;

	// the real section takes over once its top reaches the top of the screen
	function arrive() {
		about.classList.toggle("is-arrived", active() && about.getBoundingClientRect().top <= 1);
	}
	function apply() {
		document.documentElement.classList.toggle("dive", active());
		if (!active()) canvas.style.visibility = "hidden";
		arrive();
	}
	const repaint = () => { aboutStale = true; };

	window.addEventListener("scroll", arrive, { passive: true });
	window.addEventListener("resize", arrive);
	reducedMotion.addEventListener("change", apply);
	new ResizeObserver(repaint).observe(about);
	document.fonts.ready.then(repaint);
	document.fonts.addEventListener("loadingdone", repaint);
	styles.addEventListener("load", () => {
		repaint();
		// the journey just changed height, so put a linked section back where the visitor asked to be
		if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
		arrive();
	});
	canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; apply(); });
	canvas.addEventListener("webglcontextrestored", () => { lost = !build(); capturedKey = ""; repaint(); apply(); });
	apply();

	return {
		get active() { return active(); },
		/** Turn the transition off for good (for example if the 3D scene fails to load). */
		disable() { enabled = false; apply(); },
		resize() {
			const dpr = source.width / Math.max(1, stage.clientWidth);
			const scale = Math.min(1, (stage.clientWidth < 700 ? TUNING.phoneMaxDpr : TUNING.maxDpr) / dpr);
			canvas.width = Math.max(1, Math.round(source.width * scale));
			canvas.height = Math.max(1, Math.round(source.height * scale));
			capturedKey = "";
			repaint();
		},
		/** True when the stored 3D frame was not captured with this camera pose. */
		needsFrame(key) { return key !== capturedKey; },
		/** Copy the 3D canvas. Call in the same task as the render that drew it. */
		capture(key) {
			upload(gl, 0, textures[0], source);
			capturedKey = key;
		},
		/** t runs 0 (plain 3D frame) to 1 (About section). */
		draw(t, time) {
			const show = active() && t > SHOW_FROM && capturedKey !== "";
			canvas.style.visibility = show ? "visible" : "hidden";
			if (!show) return;
			if (aboutStale) {
				paintSection(about, paper, canvas.width, canvas.height, stage.clientWidth);
				upload(gl, 1, textures[1], paper);
				aboutStale = false;
			}
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(program);
			textures.forEach((tex, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); });
			gl.uniform1i(uniforms.uScene, 0);
			gl.uniform1i(uniforms.uAbout, 1);
			gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
			gl.uniform1f(uniforms.uT, t);
			gl.uniform1f(uniforms.uTime, time);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
	};
}

/* ------------------------------------------------------------------ WebGL helpers */
function link(gl, vertex, fragment) {
	const program = gl.createProgram();
	for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
		const shader = gl.createShader(type);
		gl.shaderSource(shader, src);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.warn("Dive shader:", gl.getShaderInfoLog(shader));
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
	console.warn("Dive transition unavailable:", gl.getProgramInfoLog(program));
	return null;
}
function makeTexture(gl) {
	const t = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	return t;
}
function upload(gl, unit, texture, image) {
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
	gl.generateMipmap(gl.TEXTURE_2D);
}

/* ------------------------------------------------------------------ About snapshot */
// A shader cannot read live page text, so redraw the section from its own layout: boxes first, then each word
// where the browser put it. Handles text, backgrounds, borders, underlines and canvases (not images or SVG).
function paintSection(section, paper, width, height, cssWidth) {
	paper.width = width;
	paper.height = height;
	const g = paper.getContext("2d");
	const origin = section.getBoundingClientRect();
	g.fillStyle = "#20140f";
	g.fillRect(0, 0, width, height);
	const scale = width / Math.max(1, cssWidth);
	g.setTransform(scale, 0, 0, scale, 0, 0);

	const visibleColor = (c) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
	for (const el of [section, ...section.querySelectorAll("*")]) {
		const s = getComputedStyle(el);
		for (const r of el.getClientRects()) {
			const x = r.left - origin.left, y = r.top - origin.top;
			if (visibleColor(s.backgroundColor)) { g.fillStyle = s.backgroundColor; g.fillRect(x, y, r.width, r.height); }
			if (el instanceof HTMLCanvasElement && el.width && el.height) g.drawImage(el, x, y, r.width, r.height);
			for (const side of ["Top", "Right", "Bottom", "Left"]) {
				const w = parseFloat(s[`border${side}Width`]);
				if (!w || !visibleColor(s[`border${side}Color`])) continue;
				g.fillStyle = s[`border${side}Color`];
				if (side === "Top") g.fillRect(x, y, r.width, w);
				else if (side === "Bottom") g.fillRect(x, y + r.height - w, r.width, w);
				else if (side === "Left") g.fillRect(x, y, w, r.height);
				else g.fillRect(x + r.width - w, y, w, r.height);
			}
		}
	}

	const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
	const range = document.createRange();
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const el = node.parentElement, s = getComputedStyle(el);
		if (s.visibility === "hidden" || !node.textContent.trim()) continue;
		g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
		if ("letterSpacing" in g) g.letterSpacing = s.letterSpacing === "normal" ? "0px" : s.letterSpacing;
		g.fillStyle = s.color;
		const size = parseFloat(s.fontSize);
		const underlined = s.textDecorationLine.includes("underline");
		const lines = new Map();
		for (const match of node.textContent.matchAll(/\S+/g)) {
			range.setStart(node, match.index);
			range.setEnd(node, match.index + match[0].length);
			let pieces = [[match[0], range.getClientRects()[0]]];
			if (range.getClientRects().length > 1) {           // a word broken across lines: place it letter by letter
				pieces = [...match[0]].map((ch, i) => {
					range.setStart(node, match.index + i);
					range.setEnd(node, match.index + i + 1);
					return [ch, range.getClientRects()[0]];
				});
			}
			for (let [text, r] of pieces) {
				if (!r) continue;
				if (s.textTransform === "uppercase") text = text.toUpperCase();
				else if (s.textTransform === "lowercase") text = text.toLowerCase();
				const m = g.measureText(text);
				const ascent = m.fontBoundingBoxAscent ?? size * 0.8, descent = m.fontBoundingBoxDescent ?? size * 0.2;
				const x = r.left - origin.left;
				const baseline = r.top - origin.top + (r.height - ascent - descent) / 2 + ascent;
				g.fillText(text, x, baseline);
				if (underlined) {
					const key = Math.round(baseline);
					const span = lines.get(key) || [x, x + r.width];
					lines.set(key, [Math.min(span[0], x), Math.max(span[1], x + r.width)]);
				}
			}
		}
		const offset = parseFloat(s.textUnderlineOffset) || size * 0.12;
		for (const [baseline, [from, to]] of lines) g.fillRect(from, baseline + offset, to - from, Math.max(1, size / 16));
	}
}

/* ------------------------------------------------------------------ shaders */
const VERTEX = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// Timeline (uT): 0.08 dots appear, 0.26-0.49 the picture folds into the red beam, 0.55-0.69 the beam dithers out,
// 0.58-0.94 About dithers in and sharpens. Everything is a function of uT, so scrolling back replays it.
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene, uAbout;
uniform vec2 uRes;
uniform float uT, uTime;
out vec4 O;
const float SPLIT = ${TUNING.colorSplit.toFixed(3)}, GLITCH = ${TUNING.glitch.toFixed(3)}, GRAIN = ${TUNING.grain.toFixed(3)};
const float DIVE_TALL = ${TUNING.diveTall.toFixed(3)}, DIVE_WIDE = ${TUNING.diveWide.toFixed(3)}, DIVE_RUSH = ${TUNING.diveRush.toFixed(3)};
const vec3 INK = vec3(.125, .078, .059);
const vec3 AMBER = vec3(1.0, .64, .24);

float sat(float x){ return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x){ return smoothstep(a, b, x); }
float bell(float x, float c, float w){ float d = (x - c) / w; return exp(-d * d * 2.5); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float aspect(){ return uRes.x / uRes.y; }
vec3 scene(vec2 p){ return textureLod(uScene, p, 0.0).rgb; }
vec3 dest(vec2 p){ return textureLod(uAbout, p, 0.0).rgb; }

/* square phosphor dots; 'cells' counts dots down the screen height */
float boxMask(vec2 f, float half_, float soft){
	vec2 q = abs(f) - half_ + .12;
	float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - .12;
	return 1.0 - ss(-soft, soft, d);
}
vec3 phosphor(vec3 c){
	c *= mix(.42, 1.0, ss(.22, .55, max(c.r, max(c.g, c.b))));
	return c * 1.18 + max(c - .28, 0.0) * 1.05 + AMBER * .018;
}
vec3 matrix(vec2 q, float cells){
	vec2 asp = vec2(aspect(), 1.0);
	vec2 g = (q - .5) * asp * cells, id = floor(g), f = fract(g) - .5;
	vec3 c = textureLod(uScene, (id + .5) / cells / asp + .5, max(0.0, log2(uRes.y / cells) - 1.2)).rgb;
	return INK * .55 + boxMask(f, .39, cells / uRes.y) * phosphor(c);
}
float coarseCells(){ return mix(130.0, 50.0, GRAIN); }

/* sync is lost and we fall into the screen: the picture stretches out from the middle of the glass
   while the window onto it shrinks to a red beam */
vec3 folded(vec2 p, float t){
	float coarse = coarseCells();
	float tick = floor(t * 32.0) + floor(uTime * 3.0) * step(.15, t);
	vec3 col = INK * .45;
	float fold = ss(.26, .49, t);
	float e = ss(.16, .34, t);
	float cells = exp(mix(log(240.0), log(coarse), ss(.1, .38, t)));
	float pinch = 1.0 - ss(.47, .55, t) * .62;
	float row = floor(p.y * 38.0), h = hash(vec2(row, tick));
	float dx = (hash(vec2(row, tick + 3.0)) - .5) * e * GLITCH * (step(.76, h) * .2 + .012);
	float plunge = ss(.2, .47, t);               // leads the window, so we are moving in before it closes
	for (int ch = 0; ch < 3; ch++){
		float o = float(ch) - 1.0;
		float open = max(.006, 1.0 - pow(sat(fold * (1.0 + o * SPLIT * .16)), .8));
		vec2 slip = vec2(dx + o * SPLIT * e * .009, -o * SPLIT * sin(fold * 3.14159) * .018);
		// the window: only this shrinks
		vec2 window_ = vec2(.5 + (p.x - .5) / pinch, .5 + (p.y - .5) / open) + vec2(slip.x, slip.y / open);
		if (window_.x >= 0.0 && window_.x <= 1.0 && window_.y >= 0.0 && window_.y <= 1.0){
			// the picture behind it: magnified from the centre of the glass, mostly upwards and downwards,
			// faster towards the edges, each colour channel by a slightly different amount
			vec2 d = p - .5 + slip;
			float wide = exp(log(DIVE_WIDE) * plunge);
			float tall = exp(log(DIVE_TALL) * plunge) * (1.0 + o * SPLIT * .045 * plunge);
			vec2 q = .5 + vec2(d.x / wide, d.y / (tall * (1.0 + DIVE_RUSH * plunge * abs(d.y))));
			vec3 c = mix(scene(q), matrix(q, cells), ss(.08, .27, t));
			// as the window becomes a slit, the beam takes its fine grain from the whole frame
			float ember = ss(.8, .98, fold);
			float grainR = ember > 0.0 ? mix(c.r, matrix(window_, cells).r, ember) : c.r;
			col[ch] = mix(c[ch] * (1.0 + fold * fold * .8), AMBER[ch] * (.25 + grainR * .85), ss(.6, 1.0, fold));
		}
	}
	float line = ss(.4, .49, t);
	if (line > 0.0){
		float w = mix(.8, .3, ss(.47, .55, t));
		float n = coarse * 1.6;                      // beads across the width
		for (int ch = 0; ch < 3; ch++){
			float o = float(ch) - 1.0;
			float x = p.x + o * SPLIT * .012;
			float id = floor(x * n), fx = fract(x * n) - .5;
			float dy = (p.y - .5) * n / aspect();
			float bright = .35 + .65 * hash(vec2(id, tick));
			float bead = boxMask(vec2(fx, dy), .4, 1.5 * n / uRes.x);
			float span = ss(w * .5, w * .5 - .12, abs(x - .5));
			col[ch] += (bead * bright + exp(-abs(dy) * .75) * .35) * span * line * mix(AMBER, vec3(1.0, .93, .82), bright)[ch];
		}
	}
	return col;
}

float bayer2(vec2 a){ a = floor(a); return fract(a.x * .5 + a.y * a.y * .75); }
float bayer8(vec2 a){ return bayer2(a * .25) * .0625 + bayer2(a * .5) * .25 + bayer2(a); }
float threshold(vec2 cell){ return bayer8(mod(cell, 8.0)) + .5 / 64.0; }

vec3 finish(vec3 col, vec2 p){
	float t = uT;
	float scan = ss(.14, .34, t) * (1.0 - ss(.72, .94, t));
	col *= 1.0 - scan * .16 * (.5 + .5 * sin(p.y * 270.0 * 6.2831));
	col += (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - .5) * .05 * scan;
	col = mix(scene(p), col, ss(0.0, .05, t));       // exact 3D frame at the start
	return mix(col, dest(p), ss(.955, .998, t));     // exact About section at the end
}

void main(){
	vec2 p = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
	float t = uT;
	if (t <= .535){ O = vec4(finish(folded(p, t), p), 1.0); return; }

	// dither cells are whole screen pixels, so the pattern stays crisp
	float coarsePx = max(2.0, floor(uRes.x / min(mix(340.0, 130.0, GRAIN), uRes.x / 3.5) + .5));
	float px = t < .755 ? coarsePx : t < .81 ? max(2.0, floor(coarsePx * .65 + .5)) : max(1.0, floor(coarsePx * .4 + .5));
	vec2 frag = p * uRes;

	// glitch: one main burst while the page appears, one short hiccup before it settles
	float g = bell(t, .675, .075) + .65 * bell(t, .795, .02);
	float tick = floor(t * 36.0) + floor(uTime * 3.0) * step(.12, g);
	vec2 cell0 = floor(frag / px);
	float bandH = exp2(floor(hash(vec2(tick, 4.0)) * 3.0)) * 2.0;
	float band = floor(cell0.y / bandH), h = hash(vec2(band, tick));
	float shift = floor((hash(vec2(band, tick + 9.0)) - .5) * g * GLITCH * (step(.76, h) * 52.0 + 2.0) + .5);
	float chroma = floor(SPLIT * g * (1.2 + 3.5 * step(.8, h)) + .4);
	vec2 patchId = floor(cell0 / vec2(26.0, 10.0));
	float chunky = step(1.0 - g * GLITCH * .16, hash(patchId + tick * 1.7));
	chroma *= 1.0 - chunky;
	px *= 1.0 + chunky * 2.0;

	float leave = ss(.545, .685, t);     // the beam dithers out
	float arrive = ss(.575, .85, t);     // the page dithers in
	vec3 col = mix(INK * .45, INK, ss(.58, .86, t));
	vec3 beamNow = leave < 1.0 ? folded(p, .535) : vec3(0.0);

	for (int ch = 0; ch < 3; ch++){
		float k = float(ch) - 1.0;
		vec2 f = frag + vec2((shift - k * chroma) * px, 0.0);
		vec2 cell = floor(f / px);
		vec2 q = (cell + .5) * px / uRes;
		float th = threshold(cell + vec2(k * chroma, 0.0));

		// the red beam blooms into a cloud of dots that thins to nothing
		if (leave < 1.0){
			float beam = folded(q, .535)[ch] - INK[ch] * .45;
			float reach = .012 + leave * .2;
			float span = ss(.2 + leave * .34, .06, abs(q.x - .5));
			float cloud = exp(-abs(q.y - .5) / reach) * span * ss(0.0, .16, leave) * (1.0 - leave * .55);
			vec3 red = vec3(.96, .25, .1);
			float tone = max(beam, 0.0) + cloud * red[ch] * .85;
			float dithered = floor(tone * 3.0 + th) / 3.0;
			float alive = step(leave * 1.08 - .04, threshold(cell.yx + vec2(3.0, 5.0)) * .75 + hash(cell) * .25);
			col[ch] += mix(max(beamNow[ch] - INK[ch] * .45, 0.0), dithered * alive, ss(.535, .57, t));
		}

		// the About section: one-bit dither first, then finer cells and full tone
		if (arrive > 0.0){
			vec3 ink = max(textureLod(uAbout, q, max(0.0, log2(px) - .6)).rgb - INK, 0.0);
			float lum = dot(ink, vec3(.35, .5, .15));
			float v = pow(sat(lum / .66), .7);
			vec3 full = ink * min(.72 / max(lum, .001), 6.0);      // glyph colour at full coverage
			float late = hash(floor(cell / vec2(40.0, 14.0)) + 21.0);
			float fade = sat(arrive * 1.55 - late * .55);
			float oneBit = step(th, v * fade * 1.12) * min(full[ch], 1.0);
			col[ch] += mix(oneBit, ink[ch] * ss(0.0, 1.0, fade), ss(.77, .87, t));
		}

		// static the page condenses out of, carrying the beam's red
		float field = bell(t, .66, .075) * ss(.575, .625, t);
		float density = field * (.1 + .26 * hash(floor(cell / vec2(32.0, 5.0)) + floor(t * 20.0)));
		vec3 ember = vec3(.5, .17, .07);
		col[ch] += step(th, density) * ember[ch] * (.55 + .45 * step(.86, hash(cell + tick)));
	}
	// a few bright dashes ride the torn bands
	float dash = step(.93, h) * step(.62, hash(vec2(floor(cell0.x / 6.0), band + tick))) * step(mod(cell0.y, bandH), .5);
	col += dash * g * GLITCH * AMBER * .7;
	col = mix(col, dest(p), ss(.845, .94, t));
	O = vec4(finish(col, p), 1.0);
}`;
