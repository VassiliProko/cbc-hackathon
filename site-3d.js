// CBC hero: a painterly 3D desk scene.
// Wall = scanned CC0 brick, lit by the lamp (static). Desk, terminal and props = assets/cbc-desk-scene.glb.
// Load: it sits framed under the intro and opens to the full screen as that scrolls away.
// Scroll: the camera then orbits round until it is square to the terminal (the scene stays put), dives into the screen,
// then the "Dither fade" transition (dive.js) hands off to About. Without it, .screen-fill fades across instead.
// Painterly look = brush-stroke albedo breakup + soft rim light on every material, then a Kuwahara filter + paper grain.
// (The earlier terminal-only version lives in site-3d-terminal.js.)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createDive } from "./dive.js?v=2";

const journey = document.querySelector(".journey");
const stage = document.querySelector(".stage");
const canvas = document.querySelector(".terminal-3d");
const intro = document.querySelector(".intro");
const copy = intro.querySelector(".container");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => v * v * (3 - 2 * v);
const smoothRange = (v, a, b) => ease(clamp((v - a) / (b - a)));
const RAD = Math.PI / 180;
const ASSET_V = "15";                    // bump after re-exporting the .glb (busts the browser cache)
const DEBUG_NOPOST = new URLSearchParams(location.search).has("nopost");   // ?nopost = skip the paint filter (perf check)
// Render budget. The picture is low-res by design (2 px blocks), so it needs far fewer pixels than a retina screen has.
const QUALITY = {
	output: 1.5,       // most canvas pixels per CSS px
	scene: 1.25,       // most 3D pixels per CSS px, before the paint filter
	samples: 4,        // antialiasing on the 3D pass
	idleMs: 48,        // while nobody scrolls, redraw about 20 times a second (the screen's own pace)
};

/* ------------------------------------------------------------------ tuning */
const POSE = {
	fov: 24,
	startYaw: 22 * RAD,         // camera starts off to the right (shows the terminal's right flank), orbits to 0
	startElev: 10 * RAD,         // camera height at the start
	startWidth: 1.0,           // metres of desk across the viewport at the start (desktop)
	startWidthMobile: 0.5,
	startHeight: 0.52,         // and at least this much of the scene top to bottom, so the short opening frame holds it
	mobileDrop: [-0.05, 0.08], // portrait: the desk's offset down, as a share of the frame height: framed, then full screen
	startTarget: [0, 0.15, -0.03],
	fillOverscan: 0.9,
	diveMinScreenShare: 0.5,    // with the dive: never end closer than this share of the glass width (keeps the wordmark on phones)
	paint: 1.6,                 // Kuwahara spread in px at the start (0 = off); fades to 0 as we dive into the screen
	pixel: 2,                   // retro pixel block in CSS px for the hero (1 = off); drops back to native as we dive
};
// The opening frame under the intro (px). It opens to the full screen while the intro scrolls away.
const FRAME = { gap: 16, minHeight: 240, outset: 24 };
// Scroll positions. "plain" is the fallback, in shares of the journey (0..1). "dive" is in svh scrolled
// (100 = one screen), so each stretch can be retimed without moving the others.
const PATH = {
	plain: { turn: [0.03, 0.48], aim: [0.1, 0.74], dolly: (p) => smoothRange(p, 0.3, 0.92), labels: [0.015, 0.22] },
	dive: {
		length: 225,                  // total scroll; dive.css takes the journey height from this
		turn: [3, 75], aim: [10, 95], labels: [1.5, 22],
		// [scroll, zoom]: move in, ease to a slow creep as the first dots show (about 127), then accelerate
		// through the break up. The last stop must come before the shader reaches 0.5 (about 187), where it
		// holds the final frame.
		dolly: (s) => glide(s, [[28, 0], [75, 0.2], [130, 0.27], [160, 0.62], [185, 1]]),
		// [scroll, shader time]: tease and break up up to the red beam (0.535), then a quicker ending.
		// The journey ends while the page is still visibly dithered (past about 0.84 it looks finished but is only
		// a still copy). The live About section fades in over that frame, so what looks sharp is also moving.
		transition: [[115, 0], [192.5, 0.535], [225, 0.815]],
	},
};

// straight lines through [x, y] stops, held flat outside them
function along(x, stops) {
	let i = 0;
	while (i < stops.length - 2 && x > stops[i + 1][0]) i++;
	const [x0, y0] = stops[i], [x1, y1] = stops[i + 1];
	return y0 + (y1 - y0) * clamp((x - x0) / (x1 - x0));
}

// smooth curve through [x, y] stops that never overshoots or reverses (monotone cubic), at rest at both ends
function glide(x, stops) {
	if (x <= stops[0][0]) return stops[0][1];
	if (x >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
	const secant = (i) => (stops[i + 1][1] - stops[i][1]) / (stops[i + 1][0] - stops[i][0]);
	const slope = (i) => (i === 0 || i === stops.length - 1 ? 0 : 2 / (1 / secant(i - 1) + 1 / secant(i)));
	let i = 0;
	while (x > stops[i + 1][0]) i++;
	const h = stops[i + 1][0] - stops[i][0], t = (x - stops[i][0]) / h, t2 = t * t, t3 = t2 * t;
	return (2 * t3 - 3 * t2 + 1) * stops[i][1] + (t3 - 2 * t2 + t) * h * slope(i)
		+ (-2 * t3 + 3 * t2) * stops[i + 1][1] + (t3 - t2) * h * slope(i + 1);
}
// wall light falloff by height (metres): full below `from`, down to `left` (share of the light) above `to`
const DUSK = { from: 0.1, to: 0.46, left: 0.08 };
const COLORS = {
	orange: "#dc571b", orangeEdge: "#ffb47c", plum: "#4e222d", lid: "#45202a", bezel: "#4a2330",
	cream: "#eedfcb", keyOrange: "#ef6f22", keyPlum: "#5f2a3e", knob: "#1d1a1c",
	amber: "#ffb347", amberHot: "#ffd08a",
};

/* ------------------------------------------------------------------ opening frame */
// The stage is pinned to the screen from the first pixel of scroll, underneath the header and intro. Those scroll
// away natively and uncover it, and white mattes that make the frame slide off. Nothing is clipped, resized or moved
// along with the page, so the picture cannot judder against the scroll.
const frame = { lead: 0, side: 0, open: -1 };
const moving = () => document.documentElement.classList.contains("scroll-ready");

// layout reads, only when the layout changes
function measureFrame() {
	frame.lead = intro.getBoundingClientRect().bottom + window.scrollY;
	frame.side = Math.max(12, copy.getBoundingClientRect().left - FRAME.outset);
	journey.style.setProperty("--lead", `${frame.lead}px`);
	for (const el of [stage, intro]) el.style.setProperty("--side", `${frame.side}px`);
	frame.open = -1;
}

// Slides the mattes to match the scroll and returns the uncovered window in stage px: the camera and the paint filter
// compose the picture inside it.
function openFrame(W, H) {
	if (!moving()) return { open: 1, x: 0, y: 0, w: W, h: H };
	const open = frame.lead > 0 ? clamp(window.scrollY / frame.lead) : 1;
	const x = frame.side * (1 - ease(open)), gap = FRAME.gap * (1 - open);
	if (open !== frame.open) {
		frame.open = open;
		for (const el of [stage, intro]) {
			el.style.setProperty("--x", `${x}px`);
			el.style.setProperty("--gap", `${gap}px`);
			el.style.setProperty("--k", 1 - open);
		}
	}
	const y = Math.max(0, Math.min(frame.lead - window.scrollY, H - gap - FRAME.minHeight));
	return { open, x, y, w: Math.max(1, W - 2 * x), h: Math.max(1, H - gap - y) };
}

/* ------------------------------------------------------------------ renderer */
let renderer;
try {
	renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
} catch (e) {
	console.warn("WebGL unavailable, keeping the painted scene.", e);
}
if (renderer) init();

function init() {
	const OUT = Math.min(devicePixelRatio, QUALITY.output);
	const SCENE = Math.min(OUT, QUALITY.scene);
	const GRAIN = OUT / Math.min(devicePixelRatio, 2);     // keeps the brush the same size on screen at a lower resolution
	renderer.setPixelRatio(OUT);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;
	renderer.toneMappingExposure = 1.3;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;        // filtered PCF at 2K: soft, stable edges (VSM blurred into blotchy bands)
	renderer.shadowMap.autoUpdate = false;               // nothing in the scene moves: shadows are drawn once
	canvas.addEventListener("webglcontextrestored", () => { renderer.shadowMap.needsUpdate = true; });

	const scene = new THREE.Scene();
	scene.background = new THREE.Color("#241018");
	const pmrem = new THREE.PMREMGenerator(renderer);
	scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
	scene.environmentIntensity = 0.1;              // just enough for a rim on curved things; the lamp does the lighting

	const camera = new THREE.PerspectiveCamera(POSE.fov, 1, 0.005, 20);
	const brush = brushTexture();
	const screen = makeScreen();
	const post = makePost();
	const state = { ready: false };
	document.documentElement.style.setProperty("--dive-length", `${PATH.dive.length}svh`);
	const dive = createDive({ stage, source: canvas, about: document.getElementById("about") });

	// lights: warm hemisphere, the desk lamp as a shadow-casting spot, a red-orange fill from the right, soft front fill
	scene.add(new THREE.HemisphereLight(0xffb98a, 0x3c1626, 0.46));
	const lamp = new THREE.SpotLight(0xffc670, 14, 3.2, 0.95, 1.0, 1.2);
	lamp.castShadow = true;
	lamp.shadow.mapSize.set(2048, 2048);
	lamp.shadow.bias = -0.00025;
	lamp.shadow.normalBias = 0.0015;
	lamp.shadow.radius = 3.5;
	lamp.shadow.camera.near = 0.05;
	lamp.shadow.camera.far = 2.5;
	scene.add(lamp, lamp.target);
	const fill = new THREE.DirectionalLight(0xa86a78, 0.42);
	fill.position.set(1.2, 0.6, 0.8);
	scene.add(fill);
	const front = new THREE.DirectionalLight(0xffc48e, 0.36);
	front.position.set(-0.2, 0.5, 1.5);
	scene.add(front);

	new GLTFLoader().load(`assets/cbc-desk-scene.glb?v=${ASSET_V}`, (gltf) => {
		const model = gltf.scene;
		const term = model.getObjectByName("Terminal");
		const mats = makeMaterials(brush, screen, model);
		model.traverse((o) => {
			if (!o.isMesh) return;
			o.castShadow = true;
			o.receiveShadow = true;
			const owner = ownerName(o);
			o.material = mats.byObject[owner] || mats.byMaterial[o.material.name] || mats.generic(o.material);
			if (owner === "Blueprint" || owner.startsWith("Tape")) o.castShadow = false;
		});
		scene.add(model);
		model.updateMatrixWorld(true);
		renderer.shadowMap.needsUpdate = true;

		// the wall: painted brick plane at the desk's back edge
		const bulbPos = model.getObjectByName("Lamp_Bulb").getWorldPosition(new THREE.Vector3());
		const wall = makeWall(model.getObjectByName("Wall_Anchor").getWorldPosition(new THREE.Vector3()).z, brush);
		scene.add(wall.mesh);
		state.wall = wall;

		// lamp: spot from the bulb aimed at the keyboard, plus a soft glow sprite on the bulb
		lamp.position.copy(bulbPos);
		lamp.target.position.set(0.16, 0.0, 0.14);             // pool across the keyboard and out over the front-right of the desk
		const bounce = new THREE.PointLight(0xffbf5a, 0.9, 2.4, 1.0);   // warm spill off the shade + desk: broad, no hotspot
		bounce.position.copy(bulbPos).add(new THREE.Vector3(0.1, 0.12, 0.25));
		scene.add(bounce);
		// soft contact shadows under everything that stands on the desk (grounds the props in one light)
		const blobs = ["Mug", "Calathea_Pot", "Plant_Pot", "Book_0", "Boombox", "Headphones", "Succulent_Pot", "stationery_supplies_pencilcup", "Lamp_Base", "Solder_Base"];
		model.updateMatrixWorld(true);
		model.traverse((o) => {
			if (!o.isMesh || !blobs.some((b) => o.name === b || (o.name.startsWith(b) && !/[a-z]/i.test(o.name.slice(b.length, b.length + 1))))) return;
			const bb = new THREE.Box3().setFromObject(o);
			if (bb.min.y > 0.03 && !o.name.startsWith("Plant_Pot")) return;
			const blob = blobShadow(bb.max.x - bb.min.x, bb.max.z - bb.min.z, o.name.startsWith("Book") ? 0.55 : 0.75);
			blob.position.set((bb.min.x + bb.max.x) / 2, bb.min.y + 0.0009, (bb.min.z + bb.max.z) / 2);
			scene.add(blob);
		});

		// terminal contact shadow rides with the terminal
		const tb = new THREE.Box3().setFromObject(term);
		term.add(contactShadow(tb.max.x - tb.min.x, tb.max.z - tb.min.z));

		// camera path anchors: the glass centre and its normal
		const glass = model.getObjectByName("Screen_Main");
		const sBox = new THREE.Box3().setFromObject(glass);
		const sSize = sBox.getSize(new THREE.Vector3());
		state.screenCentre = sBox.getCenter(new THREE.Vector3());
		state.screenBox = sBox;
		state.screenW = sSize.x;
		state.screenH = Math.hypot(sSize.y, sSize.z);
		const nAttr = glass.geometry.attributes.normal, n = new THREE.Vector3();
		for (let i = 0; i < nAttr.count; i++) n.add(new THREE.Vector3().fromBufferAttribute(nAttr, i));
		state.normal = n.transformDirection(glass.matrixWorld).normalize();
		screen.setAspect(state.screenW / state.screenH);
		state.ready = true;
		stage.classList.add("has-3d");
		resize();
	}, undefined, (err) => { dive?.disable(); console.warn("Could not load the 3D scene; keeping the painted one.", err); });

	/* ---------------- layout + scroll */
	let W = 1, H = 1;
	function resize() {
		measureFrame();
		W = stage.clientWidth; H = stage.clientHeight;
		renderer.setSize(W, H, false);
		post.setSize(canvas.width, canvas.height, W * SCENE, H * SCENE);
		dive?.resize();
		draw();
	}
	function progress() {
		if (reducedMotion.matches) return 0;
		const distance = Math.max(1, journey.offsetHeight - H - frame.lead);       // the journey starts once the frame is open
		return clamp((-journey.getBoundingClientRect().top - frame.lead) / distance);
	}
	const dir = (yaw, elev) => new THREE.Vector3(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));

	function draw() {
		const view = openFrame(W, H);
		if (!state.ready) return;
		const p = progress();
		const diving = Boolean(dive?.active);
		const path = diving ? PATH.dive : PATH.plain;
		const at = diving ? p * path.length : p;                      // in the units of the path
		const turn = smoothRange(at, ...path.turn);
		const aim = smoothRange(at, ...path.aim);
		const dolly = path.dolly(at);
		const transition = diving ? along(at, path.transition) : 0;

		camera.aspect = view.w / view.h;
		const vfov = camera.fov * RAD, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
		const width = W < 700 ? POSE.startWidthMobile : POSE.startWidth;
		const d0 = Math.max(width / 2 / Math.tan(hfov / 2), POSE.startHeight / 2 / Math.tan(vfov / 2));
		const fillDistance = Math.min(state.screenW / 2 / Math.tan(hfov / 2), state.screenH / 2 / Math.tan(vfov / 2)) * POSE.fillOverscan;
		const d1 = diving ? Math.max(fillDistance, state.screenW * POSE.diveMinScreenShare / 2 / Math.tan(hfov / 2)) : fillDistance;
		const target = new THREE.Vector3(...POSE.startTarget).lerp(state.screenCentre, aim);
		const look = dir(POSE.startYaw * (1 - turn), POSE.startElev).lerp(state.normal, aim).normalize();
		camera.position.copy(target).addScaledVector(look, d0 * Math.pow(d1 / d0, dolly));
		camera.lookAt(target);
		// portrait: keep the desk clear of the frame's bottom edge, then let it settle lower on the full screen; gone by the dive
		const [framed, full] = POSE.mobileDrop;
		const shift = W < 700 ? (framed + (full - framed) * view.open) * (1 - aim) : 0;
		camera.setViewOffset(view.w, view.h, -view.x, -view.y - shift * view.h, W, H);
		post.uniforms.uFrame.value.set(view.x / W, 1 - (view.y + view.h) / H, view.w / W, view.h / H);
		camera.updateProjectionMatrix();

		const labels = 1 - smoothRange(at, ...path.labels);
		stage.style.setProperty("--scene-labels", labels);
		stage.style.setProperty("--screen-opacity", diving ? 0 : smoothRange(p, 0.88, 0.98));
		stage.toggleAttribute("data-copy-hidden", labels === 0 && !stage.contains(document.activeElement));

		// once the camera has landed the dive reuses its last copy of the frame, so the 3D scene can rest
		const frameKey = `${W}x${H}:${view.y.toFixed(1)}:${view.w.toFixed(1)}x${view.h.toFixed(1)}:${turn.toFixed(4)}:${aim.toFixed(4)}:${dolly.toFixed(4)}`;
		if (!diving || transition < 0.5 || dive.needsFrame(frameKey)) {
			post.uniforms.uSpread.value = POSE.paint * GRAIN * (1 - Math.pow(dolly, 0.6));
			const retro = 1 - smoothRange(dolly, 0.35, 0.8);
			post.uniforms.uRetro.value = retro;
			post.uniforms.uPix.value = retro > 0.5 ? Math.max(1, Math.round(POSE.pixel * OUT)) : 1;
			// a canvas smaller than the screen is scaled up hard-edged while it is pixel art, smoothly once it is not
			const scaling = retro > 0.5 ? "pixelated" : "auto";
			if (canvas.style.imageRendering !== scaling) canvas.style.imageRendering = scaling;
			// keep the terminal glass crisp: its on-screen bounds (uv space) skip the pixel grid
			const b = state.screenBox, r = post.uniforms.uSharp.value.set(1, 1, 0, 0), v = new THREE.Vector3();
			for (let i = 0; i < 8; i++) {
				v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
				const u = v.x * 0.5 + 0.5, w = v.y * 0.5 + 0.5;
				r.set(Math.min(r.x, u), Math.min(r.y, w), Math.max(r.z, u), Math.max(r.w, w));
			}
			if (DEBUG_NOPOST) renderer.render(scene, camera);
			else post.render(renderer, scene, camera);
			if (diving && transition > 0) dive.capture(frameKey);      // same task as the render, so the pixels are still there
		}
		dive?.draw(transition, post.uniforms.uTime.value);
	}

	let visible = true, drawnAt = -Infinity, drawnScroll = -1;
	new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);
	function loop(t) {
		requestAnimationFrame(loop);
		if (!visible || !state.ready) return;
		// redraw on every scrolled frame, otherwise only as often as something on the desk changes
		const idle = t - drawnAt >= QUALITY.idleMs;
		if (!idle && window.scrollY === drawnScroll) return;
		if (idle) {
			drawnAt = t;
			post.uniforms.uTime.value = t / 1000;
			if (!reducedMotion.matches) screen.tick(t / 1000);

		}
		drawnScroll = window.scrollY;
		draw();
	}
	requestAnimationFrame(loop);

	document.documentElement.classList.toggle("scroll-ready", !reducedMotion.matches);
	reducedMotion.addEventListener("change", () => { document.documentElement.classList.toggle("scroll-ready", !reducedMotion.matches); resize(); });
	window.addEventListener("resize", resize);
	// the intro can grow (fonts, the apply reply), which moves where the frame starts
	new ResizeObserver(() => { measureFrame(); draw(); }).observe(intro);
	resize();
}

function ownerName(o) {
	for (let n = o; n; n = n.parent) {
		if (["Keycaps", "Badge", "Mug", "Mug_Handle", "Blueprint", "Screen_Main"].includes(n.name) || n.name.startsWith("Tape")) return n.name;
	}
	return "";
}

/* ------------------------------------------------------------------ painterly materials */
function tex(c, { srgb = true, repeat = false, flip = false } = {}) {
	const t = new THREE.CanvasTexture(c);
	if (srgb) t.colorSpace = THREE.SRGBColorSpace;
	t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
	t.flipY = flip;
	t.anisotropy = 8;
	return t;
}

// grayscale brush-stroke field (tileable): long soft dabs in a few directions
function brushTexture() {
	const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
	const g = c.getContext("2d"), rnd = mulberry(11);
	g.fillStyle = "#808080"; g.fillRect(0, 0, S, S);
	for (let i = 0; i < 2600; i++) {
		const x = rnd() * S, y = rnd() * S, l = 18 + rnd() * 46, w = 3 + rnd() * 7;
		const a = (rnd() < 0.6 ? -0.5 : 0.9) + (rnd() - 0.5) * 0.6;
		g.globalAlpha = 0.05 + rnd() * 0.09;
		g.fillStyle = rnd() < 0.5 ? "#fff" : "#000";
		for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
			g.save(); g.translate(x + ox, y + oy); g.rotate(a);
			g.beginPath(); g.ellipse(0, 0, l, w, 0, 0, Math.PI * 2); g.fill(); g.restore();
		}
	}
	return tex(c, { srgb: false, repeat: true });
}

// patches a MeshStandardMaterial: triplanar brush breakup of the albedo, darker low areas, warm rim light
function paintify(mat, brush, { amt = 0.22, scale = 7, rim = 0.18, rimColor = "#ffb070", ground = 0.18 } = {}) {
	mat.onBeforeCompile = (sh) => {
		sh.uniforms.uBrush = { value: brush };
		sh.uniforms.uAmt = { value: amt };
		sh.uniforms.uScale = { value: scale };
		sh.uniforms.uRim = { value: new THREE.Color(rimColor).multiplyScalar(rim) };
		sh.uniforms.uGround = { value: ground };
		sh.vertexShader = sh.vertexShader
			.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
			.replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
		sh.fragmentShader = sh.fragmentShader
			.replace("#include <common>", `#include <common>
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D uBrush; uniform float uAmt; uniform float uScale; uniform vec3 uRim; uniform float uGround;
float cbcBrush() {
	vec3 w = pow(abs(normalize(vWN)), vec3(4.0)); w /= (w.x + w.y + w.z);
	vec3 p = vWP * uScale;
	return texture2D(uBrush, p.zy).r * w.x + texture2D(uBrush, p.xz).r * w.y + texture2D(uBrush, p.xy).r * w.z;
}`)
			.replace("#include <map_fragment>", `#include <map_fragment>
float cbcB = cbcBrush();
diffuseColor.rgb *= 1.0 + (cbcB - 0.5) * 2.0 * uAmt;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.97, 0.9), clamp((cbcB - 0.5) * 3.0, 0.0, 1.0));
diffuseColor.rgb *= mix(1.0 - uGround, 1.0, smoothstep(0.0, 0.06, vWP.y + 0.04));`)
			.replace("#include <opaque_fragment>", `float cbcF = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
outgoingLight += uRim * cbcF;
#include <opaque_fragment>`);
	};
	mat.customProgramCacheKey = () => `paint-${amt}-${scale}-${rim}-${ground}`;
	return mat;
}

function makeMaterials(brush, screen, model) {
	const std = (o, p) => paintify(new THREE.MeshStandardMaterial(o), brush, p);
	const keys = model.getObjectByName("Keycaps");
	const shell = { amt: 0.2, scale: 9, rim: 0.22 };
	const tape = () => std({ color: "#e8c77c", roughness: 0.8, transparent: true, opacity: 0.85 }, { amt: 0.1, ground: 0 });
	const byMaterial = {
		Shell_Orange: std({ color: COLORS.orange, roughness: 0.72 }, shell),
		Shell_Orange_Edge: std({ color: COLORS.orangeEdge, roughness: 0.7 }, shell),
		Trim_Plum: std({ color: COLORS.plum, roughness: 0.7 }, { amt: 0.25, rim: 0.12 }),
		Lid_Plum: std({ color: COLORS.lid, roughness: 0.62 }, { amt: 0.25, rim: 0.12 }),
		Bezel_Plum: std({ color: COLORS.bezel, roughness: 0.5 }, { amt: 0.18, rim: 0.16 }),
		Knob_Black: std({ color: COLORS.knob, roughness: 0.4 }, { amt: 0.1, rim: 0.2 }),
		Knob_Pointer: std({ color: COLORS.cream, roughness: 0.5 }, { amt: 0.05 }),
		LED_Orange: new THREE.MeshBasicMaterial({ color: COLORS.amberHot, toneMapped: false }),
		Coffee: std({ color: "#25120a", roughness: 0.12 }, { amt: 0.05, ground: 0 }),
		Solder_Coil: std({ color: "#c9c2b8", roughness: 0.3, metalness: 0.9 }, { amt: 0.1, rim: 0.3 }),
		Solder_Iron: std({ color: "#e0611f", roughness: 0.5 }, { amt: 0.18 }),
		Solder_Sponge: std({ color: "#d9a74a", roughness: 0.95 }, { amt: 0.4, scale: 20 }),
		Plant_Soil: std({ color: "#3a2416", roughness: 1 }, { amt: 0.5, scale: 20 }),
	};
	const tinted = (m, tint, p, extra = {}) => std({ map: m.map, color: tint, roughness: 0.7, ...extra }, p);
	return {
		byMaterial,
		byObject: {
			Keycaps: std({ map: tex(keycapAtlas(keys)), roughness: 0.68 }, { amt: 0.1, scale: 14, rim: 0.14, ground: 0 }),
			Badge: std({ map: tex(badgeCanvas()), roughness: 0.35, metalness: 0.6 }, { amt: 0.05, rim: 0.2, ground: 0 }),
			Blueprint: std({ map: blueprintTexture(), roughness: 0.9, side: THREE.DoubleSide }, { amt: 0.12, ground: 0 }),
			Tape_0: tape(), Tape_1: tape(),
			Screen_Main: new THREE.MeshStandardMaterial({ color: "#000", emissive: "#fff", emissiveMap: screen.texture, roughness: 0.55, envMapIntensity: 0.015 }),
		},
		// everything else carries a hand-painted colour map from the .glb (model/paint_textures.py):
		// only a light brush, the lamp's warm rim and the material's own roughness/metalness on top
		generic(m) {
			const n = m.name || "";
			if (n.includes("lamp_arm_01_light")) return new THREE.MeshBasicMaterial({ color: "#fff1cf", toneMapped: false });
			if (n.includes("lamp_arm") || n === "Lamp_Base") return tinted(m, "#ffffff", { amt: 0.08, rim: 0.3 }, { roughness: 0.42, metalness: 0.35 });
			// leaves carry hand-painted textures (model/paint_leaves.py): only a warm lamp tint and a light touch of brush here
			if (n.includes("leaves")) return tinted(m, "#ffe27c", { amt: 0.06, scale: 18, rim: 0.22, ground: 0 }, { alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.78 });
			if (n.includes("calathea")) return tinted(m, "#ffe9a0", { amt: 0.06, scale: 18, rim: 0.2, ground: 0 }, { alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.78 });
			if (n.includes("book")) return tinted(m, "#fff0e0", { amt: 0.08, scale: 20 });
			// matte, oiled wood: no hot specular streaks (it read as varnished plastic)
			if (n === "Desk_Wood") return paintify(new THREE.MeshPhysicalMaterial({ map: m.map, color: "#fff0e4", roughness: 0.86, specularIntensity: 0.35 }), brush, { amt: 0.06, scale: 4, rim: 0.06, ground: 0 });
			if (n === "Desk_Wood_Edge") return tinted(m, "#a8705a", { amt: 0.06, scale: 4, rim: 0.05, ground: 0 }, { roughness: 0.88 });
			// clean glazed ceramic: smooth, one soft highlight, no grime
			if (n.startsWith("Mug_")) return tinted(m, "#fffaf2", { amt: 0.02, scale: 10, rim: 0.18, ground: 0.08 }, { roughness: 0.42 });
			if (n === "Mousepad") return paintify(new THREE.MeshPhysicalMaterial({ map: m.map, color: "#8a7e84", roughness: 1, specularIntensity: 0.08 }), brush, { amt: 0.05, rim: 0.04, ground: 0 });
			if (n.startsWith("Paper_") || n.startsWith("Sticky_")) return tinted(m, "#ffffff", { amt: 0.04, rim: 0, ground: 0 }, { roughness: 0.92, side: THREE.DoubleSide });
			// one family of surfaces: nothing mirror-glossy, nothing chalk-dead (metals keep a little sheen)
			const metal = m.metalness ?? 0;
			const rough = metal > 0.5 ? Math.max(0.4, m.roughness ?? 0.5) : Math.min(0.86, Math.max(0.55, m.roughness ?? 0.7));
			return tinted(m, "#ffffff", { amt: 0.07, scale: 12, rim: 0.14 }, { roughness: rough, metalness: Math.min(metal, 0.6) });
		},
	};
}

/* ------------------------------------------------------------------ canvases: keycaps, badge, blueprint */
// keycaps carry a top-down "atlas" UV (see build_terminal_v4.py): one cell per key unit, rows from the back
function keycapAtlas(keys) {
	const layout = keys && keys.userData.layout ? JSON.parse(keys.userData.layout) : [];
	const kbU = (keys && keys.userData.kbU) || 16, rows = (keys && keys.userData.rows) || layout.length;
	const cell = 96, c = document.createElement("canvas");
	c.width = kbU * cell; c.height = (rows + 1) * cell;
	const g = c.getContext("2d"), rnd = mulberry(3);
	g.fillStyle = COLORS.cream; g.fillRect(0, 0, c.width, c.height);
	const fill = { o: COLORS.keyOrange, p: COLORS.keyPlum };
	layout.forEach((row, r) => {
		let x = 0;
		for (const k of row) {
			const w = k.length > 1 ? Number(k[1]) : 1, tag = k[2] || "", label = k[0];
			const x0 = x * cell, y0 = r * cell, ww = w * cell;
			g.globalAlpha = 1; g.fillStyle = fill[tag] || COLORS.cream; g.fillRect(x0, y0, ww, cell);
			for (let i = 0; i < 14; i++) {                    // dabs of paint on each cap
				g.globalAlpha = 0.06; g.fillStyle = rnd() < 0.5 ? "#fff" : "#7a5a40";
				g.beginPath(); g.ellipse(x0 + rnd() * ww, y0 + rnd() * cell, 10 + rnd() * 20, 3 + rnd() * 4, -0.4, 0, Math.PI * 2); g.fill();
			}
			g.globalAlpha = 1;
			if (tag !== "k" && label) {
				const isArrow = "←↑→↓".includes(label), big = label.length === 1;
				g.fillStyle = tag ? "#fff1dc" : "#5b4334";
				g.font = `${big ? 600 : 500} ${big ? (isArrow ? 34 : 28) : 17}px "Helvetica Neue", Arial, sans-serif`;
				g.textBaseline = "top";
				if (isArrow) { g.textAlign = "center"; g.fillText(label, x0 + ww / 2, y0 + cell * 0.32); }
				else { g.textAlign = "left"; g.fillText(label, x0 + cell * 0.27, y0 + cell * 0.26); }
			}
			x += w;
		}
	});
	return c;
}

function badgeCanvas() {
	const c = document.createElement("canvas"); c.width = 1024; c.height = 84;
	const g = c.getContext("2d");
	const grd = g.createLinearGradient(0, 0, 0, 84);
	grd.addColorStop(0, "#e7d3a6"); grd.addColorStop(1, "#a88655");
	g.fillStyle = grd; g.fillRect(0, 0, 1024, 84);
	g.fillStyle = "#3b2418"; g.font = '700 44px "Helvetica Neue", Arial, sans-serif';
	g.textAlign = "center"; g.textBaseline = "middle";
	if ("letterSpacing" in g) g.letterSpacing = "8px";
	g.fillText("CLAUDE BUILDER CLUB  ✻  MODEL 27", 512, 45);
	return c;
}

function spark(g, cx, cy, r, color, n = 10) {
	g.save(); g.translate(cx, cy); g.strokeStyle = color; g.lineCap = "round";
	for (let i = 0; i < n; i++) {
		const a = (i / n) * Math.PI * 2 + (i % 2) * 0.12, l = r * (0.72 + (i % 3) * 0.14);
		g.lineWidth = r * 0.16;
		g.beginPath(); g.moveTo(Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18); g.lineTo(Math.cos(a) * l, Math.sin(a) * l); g.stroke();
	}
	g.restore();
}

function blueprintTexture() {
	const c = document.createElement("canvas"); c.width = 1024; c.height = 760;
	const g = c.getContext("2d"), rnd = mulberry(21);
	g.fillStyle = "#efd9b8"; g.fillRect(0, 0, c.width, c.height);
	for (let i = 0; i < 300; i++) { g.globalAlpha = 0.05; g.fillStyle = rnd() < 0.5 ? "#fff3df" : "#b8875a"; g.beginPath(); g.ellipse(rnd() * 1024, rnd() * 760, 40, 8, -0.3, 0, 7); g.fill(); }
	g.globalAlpha = 1;
	const t = tex(c);
	const img = new Image();
	img.onload = () => {                                    // the real terminal drawing, inked in sepia
		g.save(); g.globalAlpha = 0.85; g.globalCompositeOperation = "multiply";
		g.filter = "sepia(1) saturate(0.8) contrast(1.1)";
		g.drawImage(img, 30, 24, 964, 964 * img.height / img.width);
		g.restore(); t.needsUpdate = true;
	};
	img.src = "assets/blueprint.svg";
	return t;
}

/* ------------------------------------------------------------------ the terminal screen: globe idle UI */
function makeScreen() {
	const c = document.createElement("canvas");
	const g = c.getContext("2d");
	const texture = tex(c);
	let time = 0;
	function setAspect(a) { c.height = 720; c.width = Math.round(720 * a); render(); }
	function render() {
		const w = c.width, h = c.height, m = h * 0.075, amber = COLORS.amber;
		const bg = g.createRadialGradient(w / 2, h / 2, h * 0.1, w / 2, h / 2, w * 0.62);
		bg.addColorStop(0, "#22130c"); bg.addColorStop(1, "#0b0604");
		g.fillStyle = bg; g.fillRect(0, 0, w, h);
		g.save();
		g.shadowColor = amber; g.shadowBlur = h * 0.012;
		g.strokeStyle = amber; g.fillStyle = amber;
		// top + bottom status bars
		const fs = h * 0.048;
		g.font = `500 ${fs}px ui-monospace, Menlo, monospace`; g.textBaseline = "middle";
		g.textAlign = "left"; g.fillText("CLAUDE BUILDER CLUB", m * 1.2, m + fs * 0.6);
		g.textAlign = "right"; g.fillText("HACKATHON  04·07·2027", w - m * 1.2, m + fs * 0.6);
		g.lineWidth = h * 0.004; g.globalAlpha = 0.6;
		g.beginPath(); g.moveTo(m, m + fs * 1.5); g.lineTo(w - m, m + fs * 1.5); g.stroke();
		g.beginPath(); g.moveTo(m, h - m - fs * 1.5); g.lineTo(w - m, h - m - fs * 1.5); g.stroke();
		g.globalAlpha = 1;
		g.textAlign = "left"; g.fillText("> apply --mcgill", m * 1.2, h - m - fs * 0.55);
		if (Math.floor(time * 1.6) % 2 === 0) g.fillRect(m * 1.2 + g.measureText("> apply --mcgill ").width, h - m - fs * 1.05, fs * 0.55, fs);
		g.textAlign = "right"; g.fillText("ONE DAY · BUILD WITH CLAUDE", w - m * 1.2, h - m - fs * 0.55);
		// Keep the silhouette continuous and clip the near-side grid around the wordmark.
		const cx = w / 2, cy = h / 2, ry = h * 0.29, rx = Math.min(ry * 2.15, w * 0.36);
		const bandH = ry * 0.68, bandW = rx * 1.72;
		const globe = new Path2D();
		globe.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
		g.save();
		g.clip(globe);
		const grid = new Path2D();
		grid.rect(0, 0, w, cy - bandH / 2);
		grid.rect(0, cy + bandH / 2, w, h - cy - bandH / 2);
		g.clip(grid);
		g.shadowBlur = h * 0.005;
		g.lineWidth = h * 0.005;
		g.globalAlpha = 0.82;
		g.beginPath();
		for (const s of [-0.76, -0.43, 0.43, 0.76]) {
			const halfWidth = rx * Math.sqrt(1 - s * s);
			g.moveTo(cx - halfWidth, cy + ry * s);
			g.lineTo(cx + halfWidth, cy + ry * s);
		}
		for (let k = 0; k < 10; k++) {
			const longitude = time * 0.35 + (k * Math.PI) / 5;
			const depth = Math.cos(longitude);
			if (depth <= 0) continue;
			const x = rx * Math.sin(longitude);
			g.moveTo(cx, cy - ry);
			for (let i = 1; i <= 32; i++) {
				const latitude = Math.PI * i / 32;
				g.lineTo(cx + x * Math.sin(latitude), cy - ry * Math.cos(latitude));
			}
		}
		g.stroke();
		g.restore();
		g.lineWidth = h * 0.007;
		g.stroke(globe);
		g.shadowBlur = h * 0.012;
		g.fillStyle = amber;
		const fam = '"Avenir Next", Futura, "Helvetica Neue", Arial, sans-serif';
		let size = bandH * 0.62;
		g.font = `700 ${size}px ${fam}`;
		const total = g.measureText("CLAUDE").width + g.measureText("BUILDERS").width + size * 0.9;
		if (total > bandW * 0.92) { size *= (bandW * 0.92) / total; g.font = `700 ${size}px ${fam}`; }
		const lw = g.measureText("CLAUDE").width, rw = g.measureText("BUILDERS").width, gp = size * 0.9;
		const x0 = cx - (lw + rw + gp) / 2;
		g.textAlign = "left"; g.textBaseline = "middle";
		g.fillText("CLAUDE", x0, cy + size * 0.04);
		g.fillText("BUILDERS", x0 + lw + gp, cy + size * 0.04);
		spark(g, x0 + lw + gp / 2, cy, size * 0.36, amber, 8);
		g.restore();
		// scanlines + soft vignette
		g.fillStyle = "rgba(0,0,0,0.16)";
		for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.6);
		const vg = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.6);
		vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.45)");
		g.fillStyle = vg; g.fillRect(0, 0, w, h);
		texture.needsUpdate = true;
	}
	setAspect(2.9);
	return { texture, setAspect, tick(t) { time = t; render(); } };
}

/* ------------------------------------------------------------------ wall: scanned brick (CC0 Poly Haven castle_brick_02_red) */
// a lit plane with the real colour + normal maps, so the lamp rakes across the bricks and mortar; a light brush pass
// keeps it in the painted world. The texture tile is 1.5 x 1.5 m.
function makeWall(z, brush) {
	const WW = 3.6, WH = 2.0, y0 = -0.12, TILE = 1.5;
	const load = (url, srgb) => {
		const t = new THREE.TextureLoader().load(url);
		if (srgb) t.colorSpace = THREE.SRGBColorSpace;
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.repeat.set(WW / TILE, WH / TILE);
		t.anisotropy = 16;
		return t;
	};
	const mat = paintify(new THREE.MeshStandardMaterial({
		map: load(`assets/brick_painted.webp?v=${ASSET_V}`, true),
		normalMap: load(`assets/brick_nor.webp?v=${ASSET_V}`, false),
		normalScale: new THREE.Vector2(1.4, 1.4),
		color: "#f2b48a",                 // pulls the painted brick towards the scene's orange
		roughness: 0.93,
	}), brush, { amt: 0.08, scale: 3, rim: 0, ground: 0 });
	// the lamp's light runs out up the wall, so the top of the room is dark in the scene itself (behind the headline)
	const paint = mat.onBeforeCompile;
	mat.onBeforeCompile = (sh) => {
		paint(sh);
		sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>",
			`outgoingLight *= mix(1.0, ${DUSK.left.toFixed(3)}, smoothstep(${DUSK.from.toFixed(3)}, ${DUSK.to.toFixed(3)}, vWP.y));
#include <opaque_fragment>`);
	};
	mat.customProgramCacheKey = () => "paint-wall";
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), mat);
	mesh.position.set(0, y0 + WH / 2, z);
	mesh.receiveShadow = true;
	return { mesh };
}

/* ------------------------------------------------------------------ post: Kuwahara paint filter + paper grain */
function makePost() {
	const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: QUALITY.samples });
	// one texel per retro block: the paint filter's result, which every screen pixel in the block then shares
	const blocks = new THREE.WebGLRenderTarget(2, 2, {
		type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
	});
	const uniforms = {
		tScene: { value: target.texture },
		tBlocks: { value: blocks.texture },
		uBlocks: { value: new THREE.Vector2(2, 2) },
		uRes: { value: new THREE.Vector2(2, 2) },
		uSpread: { value: 3 },
		uFrame: { value: new THREE.Vector4(0, 0, 1, 1) },   // uv rect of the visible window (see openFrame)
		uTime: { value: 0 },
		uPix: { value: 1 },        // retro pixel block, in canvas px (1 = off)
		uRetro: { value: 1 },      // strength of the warm grade / haze / dither (fades out on the dive)
		uSharp: { value: new THREE.Vector4(1, 1, 0, 0) },   // uv rect of the terminal glass, rendered without the retro grid
	};
	const vertexShader = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
	const kuwahara = new THREE.ShaderMaterial({
		uniforms,
		vertexShader,
		fragmentShader: `
			uniform sampler2D tScene; uniform vec2 uRes; uniform float uSpread; uniform float uPix; uniform float uRetro;
			void main(){
				vec2 uv = (floor(gl_FragCoord.xy) + 0.5) * uPix / uRes;      // the centre of this block
				// smoothed 4-sector Kuwahara: flattens detail into brush-like patches, keeps edges
				vec2 px = uSpread / uRes / 3.0;
				vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
				vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
				for (int j = 0; j <= 3; j++) for (int i = 0; i <= 3; i++) {
					vec2 o = vec2(float(i), float(j)) * px;
					vec3 a = texture2D(tScene, uv + vec2(-o.x, -o.y)).rgb; m0 += a; s0 += a * a;
					vec3 b = texture2D(tScene, uv + vec2( o.x, -o.y)).rgb; m1 += b; s1 += b * b;
					vec3 c = texture2D(tScene, uv + vec2(-o.x,  o.y)).rgb; m2 += c; s2 += c * c;
					vec3 d = texture2D(tScene, uv + vec2( o.x,  o.y)).rgb; m3 += d; s3 += d * d;
				}
				m0 /= 16.0; m1 /= 16.0; m2 /= 16.0; m3 /= 16.0;
				vec3 v0 = abs(s0 / 16.0 - m0 * m0), v1 = abs(s1 / 16.0 - m1 * m1), v2 = abs(s2 / 16.0 - m2 * m2), v3 = abs(s3 / 16.0 - m3 * m3);
				float w0 = 1.0 / (1.0 + pow((v0.r + v0.g + v0.b) * 400.0, 2.0));
				float w1 = 1.0 / (1.0 + pow((v1.r + v1.g + v1.b) * 400.0, 2.0));
				float w2 = 1.0 / (1.0 + pow((v2.r + v2.g + v2.b) * 400.0, 2.0));
				float w3 = 1.0 / (1.0 + pow((v3.r + v3.g + v3.b) * 400.0, 2.0));
				vec3 col = (m0 * w0 + m1 * w1 + m2 * w2 + m3 * w3) / (w0 + w1 + w2 + w3);
				vec3 c0 = texture2D(tScene, uv).rgb;
				col += (c0 - (m0 + m1 + m2 + m3) * 0.25) * 0.2 * (1.0 - uRetro * 0.6);   // gentle sharpen (less in retro mode)
				gl_FragColor = vec4(col, 1.0);
			}`,
		depthTest: false, depthWrite: false,
	});
	const mat = new THREE.ShaderMaterial({
		uniforms,
		vertexShader,
		fragmentShader: `
			varying vec2 vUv;
			uniform sampler2D tScene; uniform sampler2D tBlocks; uniform vec2 uBlocks; uniform vec2 uRes; uniform float uTime; uniform vec4 uFrame;
			float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
			float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
				return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
			uniform float uPix; uniform float uRetro; uniform vec4 uSharp;
			float bayer2(vec2 a){ a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
			float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
			void main(){
				// retro pixel grid: sample once per block (block centre) so the frame reads low-res but stays crisp
				vec2 inR = step(uSharp.xy, vUv) * step(vUv, uSharp.zw);
				float sharp = inR.x * inR.y;
				float pix = mix(uPix, 1.0, sharp);
				vec2 cell = floor(vUv * uRes / pix);
				// pixel art takes the painted block; the crisp glass, and the whole picture once the grid is off, read the scene
				vec3 col = (uPix > 1.5 && sharp < 0.5) ? texture2D(tBlocks, (cell + 0.5) / uBlocks).rgb : texture2D(tScene, vUv).rgb;

				vec2 inFrame = (vUv - uFrame.xy) / uFrame.zw;
				float air = 1.0 - 0.85 * smoothstep(0.52, 0.94, inFrame.y);
				float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
				// split-tone (matches the Figma colour study): shadows lean plum/maroon, lit areas golden-orange
				vec3 tone = mix(vec3(0.97, 0.98, 1.18), vec3(1.08, 0.99, 0.6), smoothstep(0.012, 0.12, lum));
				col *= mix(vec3(1.0), tone, uRetro);
				col = max(mix(vec3(lum), col, 1.0 + 0.26 * uRetro), 0.0);             // richer colour in the light
				col += vec3(0.013, 0.008, 0.011) * air * uRetro;                     // plum lift: shadows never go black or brown
				float dk = 1.0 - smoothstep(0.0, 0.07, lum);                         // the darks: muted, plum (not brown) like the colour study
				col = mix(col, vec3(lum) * vec3(1.12, 0.96, 1.04), 0.4 * dk * uRetro);
				col += vec3(0.0045, 0.0035, 0.0075) * dk * uRetro;
				col = mix(col, vec3(0.46, 0.22, 0.07), 0.05 * air * uRetro);           // orange air: a thin warm veil over everything

				// a whisper of tooth + grain, warm vignette
				vec2 p = vUv * uRes;
				float tooth = noise(p / 2.2) * 0.6 + noise(p / 7.0) * 0.4;
				col *= 0.985 + 0.03 * tooth;
				col += (hash(cell + fract(uTime)) - 0.5) * 0.012;
				float vig = smoothstep(1.15, 0.35, length((inFrame - 0.5) * vec2(1.25, 1.0)));
				float vk = mix(0.66, 1.0, vig);
				col = col * vk + vec3(0.011, 0.0075, 0.009) * (1.0 - vk) * uRetro;   // edges fall off into deep plum, not black
				gl_FragColor = vec4(col, 1.0);
				#include <tonemapping_fragment>
				#include <colorspace_fragment>
				// display-space retro finish: ordered dither into a reduced palette, faint pixel seams
				float levels = mix(255.0, mix(28.0, 96.0, sharp), uRetro);
				float th = bayer4(cell) - 0.5;
				gl_FragColor.rgb = floor(gl_FragColor.rgb * levels + 0.5 + th * 0.9) / levels;
				vec2 f = fract(vUv * uRes / pix);
				float seam = (pix > 1.5) ? step(pix - 1.0, f.x * pix) + step(pix - 1.0, f.y * pix) : 0.0;
				gl_FragColor.rgb *= 1.0 - 0.045 * min(seam, 1.0) * uRetro;
			}`,
		depthTest: false, depthWrite: false,
	});
	const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
	const flat = new THREE.Scene();
	flat.add(quad);
	const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	return {
		uniforms,
		/** Canvas size and 3D pass size, in pixels. */
		setSize(w, h, sceneW, sceneH) { uniforms.uRes.value.set(w, h); target.setSize(Math.round(sceneW), Math.round(sceneH)); },
		render(renderer, scene, camera) {
			renderer.setRenderTarget(target);
			renderer.render(scene, camera);
			const pix = uniforms.uPix.value;
			if (pix > 1.5) {
				const w = Math.ceil(uniforms.uRes.value.x / pix), h = Math.ceil(uniforms.uRes.value.y / pix);
				if (blocks.width !== w || blocks.height !== h) { blocks.setSize(w, h); uniforms.uBlocks.value.set(w, h); }
				quad.material = kuwahara;
				renderer.setRenderTarget(blocks);
				renderer.render(flat, ortho);
				quad.material = mat;
			}
			renderer.setRenderTarget(null);
			renderer.render(flat, ortho);
		},
	};
}

/* ------------------------------------------------------------------ small helpers */
function blobShadow(w, d, opacity = 0.7) {
	const c = document.createElement("canvas"); c.width = c.height = 128;
	const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 6, 64, 64, 62);
	r.addColorStop(0, "rgba(28,8,4,0.95)"); r.addColorStop(0.55, "rgba(28,8,4,0.45)"); r.addColorStop(1, "rgba(28,8,4,0)");
	g.fillStyle = r; g.fillRect(0, 0, 128, 128);
	const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, d * 1.5),
		new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, opacity }));
	m.rotation.x = -Math.PI / 2;
	m.renderOrder = 1;
	return m;
}

function contactShadow(w, d) {
	const c = document.createElement("canvas"); c.width = c.height = 256;
	const g = c.getContext("2d");
	g.filter = "blur(16px)"; g.fillStyle = "rgba(20,6,4,0.9)";
	g.beginPath(); g.roundRect(36, 40, 184, 176, 24); g.fill();
	const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.35, d * 1.45),
		new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, opacity: 0.7 }));
	m.rotation.x = -Math.PI / 2;
	m.position.y = 0.0008;
	m.renderOrder = 1;
	return m;
}

function mulberry(a) {
	return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
