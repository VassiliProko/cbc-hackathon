// CBC hero: scroll-driven 3D terminal.
// Scroll path: 3/4 hero pose -> rotate until the display face is square to the camera -> dolly into the main screen
// until it fills the viewport, then the existing .screen-fill overlay hands off to the "About" section.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const journey = document.querySelector(".journey");
const stage = document.querySelector(".stage");
const canvas = document.querySelector(".terminal-3d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => v * v * (3 - 2 * v);
const smoothRange = (v, a, b) => ease(clamp((v - a) / (b - a)));
const lerp = (a, b, t) => a + (b - a) * t;
const RAD = Math.PI / 180;
// v3 (default): screen-only face, carries a terminal. ?model=v2 loads the illustration-matched model with toggles/ports.
const MODEL = new URLSearchParams(location.search).get("model") === "v2" ? "v2" : "v3";

/* ------------------------------------------------------------------ tuning */
const POSE = {
	fov: 22,                 // narrow lens ~ the illustration's near-orthographic look
	startYaw: 22 * RAD,      // matched to the illustration (silhouette fit): low, front-facing 3/4
	startEl: 5 * RAD,        // camera elevation at the start (absolute); ends on the face normal
	startWidth: 0.56,        // terminal width as a share of viewport width (desktop)
	startWidthMobile: 0.92,
	startCentreY: 0.7,       // where the terminal centre sits vertically at the start (0 top, 1 bottom)
	fillOverscan: 0.9,       // < 1 means the screen glass slightly overfills the viewport at the end
};
const COLORS = {
	orange: "#dc571b", orangeLight: "#f07a30", orangeDark: "#b2431a", orangeEdge: "#ffb47c",
	plum: "#4e222d", lid: "#45202a", plumBezel: "#5d2c3b", bay: "#2b161a", cream: "#eedfcb",
	keyOrange: "#ef6f22", keyPlum: "#5f2a3e", knob: "#1d1a1c",
	screen: "#20140f", amber: "#ff9420", amberHot: "#ffc35c",
};

/* ------------------------------------------------------------------ renderer */
let renderer;
try {
	renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
} catch (e) {
	console.warn("WebGL unavailable, keeping the painted terminal.", e);
}

if (renderer) init();

function init() {
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;   // keeps the saturated painted orange
	renderer.toneMappingExposure = 0.95;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;

	const scene = new THREE.Scene();
	const pmrem = new THREE.PMREMGenerator(renderer);
	scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
	scene.environmentIntensity = 0.28;

	// warm desk-lamp lighting like the painting (lamp sits upper-left)
	scene.add(new THREE.HemisphereLight(0xffd9b4, 0x3b1810, 0.7));
	const lamp = new THREE.DirectionalLight(0xffc690, 2.3);
	lamp.position.set(-0.75, 0.6, 0.5);
	lamp.castShadow = true;
	lamp.shadow.mapSize.set(2048, 2048);
	Object.assign(lamp.shadow.camera, { left: -0.4, right: 0.4, top: 0.4, bottom: -0.4, near: 0.05, far: 3 });
	lamp.shadow.bias = -0.0004;
	lamp.shadow.radius = 10;
	lamp.shadow.blurSamples = 16;
	scene.add(lamp);
	const fill = new THREE.DirectionalLight(0xffa066, 1.25);
	fill.position.set(0.9, 0.25, 0.5);
	scene.add(fill);

	const ground = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: 0.3, color: 0x1a0604 }));
	ground.rotation.x = -Math.PI / 2;
	ground.receiveShadow = true;
	scene.add(ground);

	const camera = new THREE.PerspectiveCamera(POSE.fov, 1, 0.004, 20);
	const screens = makeScreens();
	const state = { ready: false };

	new GLTFLoader().load(`assets/cbc-terminal-${MODEL}.glb`, (gltf) => {
		const model = gltf.scene;
		if (MODEL === "v3") {               // size the terminal texture to the glass aspect
			const sb = new THREE.Box3().setFromObject(model.getObjectByName("Screen_Main")).getSize(new THREE.Vector3());
			screens.main = terminalScreen(sb.x / Math.hypot(sb.y, sb.z));
		}
		const mats = makeMaterials(screens);
		model.traverse((o) => {
			if (!o.isMesh) return;
			o.castShadow = true;
			o.receiveShadow = true;
			const owner = o.name.startsWith("Screen_") ? o.name : (o.parent && o.parent.name.startsWith("Screen_") ? o.parent.name : "");
			if (owner === "Screen_Main") o.material = mats.screenMain;
			else if (owner === "Screen_Spectrum") o.material = mats.screenSpectrum;
			else if (mats[o.material.name]) o.material = mats[o.material.name];
		});
		scene.add(model);
		model.updateMatrixWorld(true);
		const fp = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
		scene.add(contactShadow(fp.x, fp.z, new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3())));

		// geometry the camera path is built from (read from the model, so it follows the Blender params)
		const screen = model.getObjectByName("Screen_Main");
		const sBox = new THREE.Box3().setFromObject(screen);
		const sSize = sBox.getSize(new THREE.Vector3());
		state.screenCentre = sBox.getCenter(new THREE.Vector3());
		state.screenW = sSize.x;
		state.screenH = Math.hypot(sSize.y, sSize.z);
		// face normal = averaged glass normal (glass is slightly curved)
		const nAttr = screen.geometry.attributes.normal, nSum = new THREE.Vector3();
		for (let i = 0; i < nAttr.count; i++) nSum.add(new THREE.Vector3().fromBufferAttribute(nAttr, i));
		state.normal = nSum.transformDirection(screen.matrixWorld).normalize();
		const mBox = new THREE.Box3().setFromObject(model);
		state.modelCentre = mBox.getCenter(new THREE.Vector3());
		state.modelSize = mBox.getSize(new THREE.Vector3());
		state.faceElev = Math.asin(state.normal.y);
		state.ready = true;
		stage.classList.add("has-3d");
		resize();
	}, undefined, (err) => console.warn("Could not load the 3D terminal; keeping the painted one.", err));

	function dir(yaw, elev) {
		return new THREE.Vector3(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
	}

	let W = 1, H = 1;
	function resize() {
		W = stage.clientWidth; H = stage.clientHeight;
		renderer.setSize(W, H, false);
		camera.aspect = W / H;
		camera.updateProjectionMatrix();
		draw();
	}

	function progress() {
		if (reducedMotion.matches) return 0;
		const distance = Math.max(1, journey.offsetHeight - stage.clientHeight);
		return clamp(-journey.getBoundingClientRect().top / distance);
	}

	function draw() {
		if (!state.ready) return;
		const p = progress();
		const turn = smoothRange(p, 0.03, 0.5);
		const aim = smoothRange(p, 0.12, 0.72);
		const dolly = smoothRange(p, 0.34, 0.9);

		const vfov = camera.fov * RAD, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
		const share = W < 700 ? POSE.startWidthMobile : POSE.startWidth;
		const d0 = state.modelSize.x / share / (2 * Math.tan(hfov / 2)) + state.modelSize.z * 0.5;
		const d1 = Math.min(state.screenW / 2 / Math.tan(hfov / 2), state.screenH / 2 / Math.tan(vfov / 2)) * POSE.fillOverscan;

		const yaw = lerp(POSE.startYaw, 0, turn);
		const elev = lerp(POSE.startEl, state.faceElev, turn);
		const target = state.modelCentre.clone().lerp(state.screenCentre, aim);
		const dist = d0 * Math.pow(d1 / d0, dolly);
		camera.position.copy(target).addScaledVector(dir(yaw, elev), dist);
		camera.lookAt(target);

		// lens shift: terminal sits low in the hero (like the painting), centred by the end
		const shift = (POSE.startCentreY - 0.5) * (1 - aim);
		camera.setViewOffset(W, H, 0, -shift * H, W, H);
		camera.updateProjectionMatrix();

		// painted workbench behind: gentle push-in and dim as we dive into the screen
		stage.style.setProperty("--bg-zoom", (1 + dolly * 0.9).toFixed(4));
		stage.style.setProperty("--bg-dim", (1 - dolly * 0.55).toFixed(4));
		const labels = 1 - smoothRange(p, 0.015, 0.22);
		stage.style.setProperty("--scene-labels", labels);
		stage.style.setProperty("--copy-rise", `${(labels - 1) * 18}px`);
		stage.style.setProperty("--screen-opacity", smoothRange(p, 0.86, 0.97));
		stage.toggleAttribute("data-copy-hidden", labels === 0 && !stage.contains(document.activeElement));

		renderer.render(scene, camera);
	}

	// continuous loop only while the hero is on screen (the spectrum display animates)
	let visible = true, last = 0;
	new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);
	function loop(t) {
		requestAnimationFrame(loop);
		if (!visible || !state.ready) return;
		if (t - last > 70 && !reducedMotion.matches) { screens.tick(t); last = t; }
		draw();
	}
	requestAnimationFrame(loop);

	document.documentElement.classList.toggle("scroll-ready", !reducedMotion.matches);
	reducedMotion.addEventListener("change", () => { document.documentElement.classList.toggle("scroll-ready", !reducedMotion.matches); resize(); });
	window.addEventListener("resize", resize);
	resize();
}

/* ------------------------------------------------------------------ materials */
function canvasTex(c, srgb = true, repeat = 1) {
	const t = new THREE.CanvasTexture(c);
	if (srgb) t.colorSpace = THREE.SRGBColorSpace;
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(repeat, repeat);
	t.anisotropy = 8;
	return t;
}

// painterly gouache texture: base colour + lots of soft directional brush dabs + fine grain
function paint(base, light, dark, { size = 1024, strokes = 2600, angle = -0.6, len = 60, grain = 0.06, alpha = [0.05, 0.09] } = {}) {
	const c = document.createElement("canvas"); c.width = c.height = size;
	const g = c.getContext("2d");
	g.fillStyle = base; g.fillRect(0, 0, size, size);
	const rnd = mulberry(7);
	for (let i = 0; i < strokes; i++) {
		const x = rnd() * size, y = rnd() * size, l = len * (0.4 + rnd()), w = l * (0.12 + rnd() * 0.2);
		g.save(); g.translate(x, y); g.rotate(angle + (rnd() - 0.5) * 0.7);
		g.globalAlpha = alpha[0] + rnd() * alpha[1];
		g.fillStyle = rnd() < 0.55 ? light : dark;
		g.beginPath(); g.ellipse(0, 0, l, w, 0, 0, Math.PI * 2); g.fill();
		g.restore();
	}
	const img = g.getImageData(0, 0, size, size), d = img.data;
	for (let i = 0; i < d.length; i += 4) {
		const n = (rnd() - 0.5) * 255 * grain;
		d[i] += n; d[i + 1] += n; d[i + 2] += n;
	}
	g.putImageData(img, 0, 0);
	return c;
}

function makeMaterials(screens) {
	const std = (o) => new THREE.MeshStandardMaterial(o);
	// restrained brush texture; slightly different orange/plum tones per part like the painting
	const soft = { strokes: 1500, len: 80, alpha: [0.03, 0.06], grain: 0.035 };
	const shellTex = canvasTex(paint(COLORS.orange, COLORS.orangeLight, COLORS.orangeDark, soft));
	const plumTex = canvasTex(paint(COLORS.plum, "#64303f", "#331620", soft));
	const lidTex = canvasTex(paint(COLORS.lid, "#5a2a37", "#2c121a", { ...soft, angle: 0 }));
	const keyTex = canvasTex(paint(COLORS.cream, "#fff5e6", "#d4bfa6", { strokes: 1200, len: 30, alpha: [0.03, 0.05], grain: 0.03 }));
	const keyOTex = canvasTex(paint(COLORS.keyOrange, "#ff9a4f", "#c8521c", { strokes: 1200, len: 30, alpha: [0.03, 0.06] }));
	// flat v3 glass mirrors the room evenly, so it gets a much weaker reflection than the curved v2 CRT
	const glass = (map) => std({ color: "#000000", emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 1, roughness: MODEL === "v3" ? 0.45 : 0.34, metalness: 0, envMapIntensity: MODEL === "v3" ? 0.06 : 0.22 });
	return {
		Shell_Orange: std({ map: shellTex, roughness: 0.74 }),
		Shell_Orange_Edge: std({ map: shellTex, color: COLORS.orangeEdge, roughness: 0.7 }),   // lighter painted edges
		Trim_Plum: std({ map: plumTex, roughness: 0.7 }),
		Lid_Plum: std({ map: lidTex, roughness: 0.62 }),
		Bezel_Plum: std({ color: COLORS.plumBezel, roughness: 0.55 }),
		Bay_Dark: std({ color: COLORS.bay, roughness: 0.65 }),
		Key_Cream: std({ map: keyTex, roughness: 0.72 }),
		Key_Orange: std({ map: keyOTex, roughness: 0.62 }),
		Key_Plum: std({ color: COLORS.keyPlum, roughness: 0.6 }),
		Metal: std({ color: "#dcd9d4", roughness: 0.26, metalness: 1 }),
		Knob_Black: std({ color: COLORS.knob, roughness: 0.42 }),
		Knob_Pointer: std({ color: COLORS.cream, roughness: 0.5 }),
		LED_Orange: new THREE.MeshBasicMaterial({ color: COLORS.amberHot, toneMapped: false }),
		screenMain: glass(screens.main),
		screenSpectrum: glass(screens.spectrum),
	};
}

// soft contact shadow: blurred rounded footprint just above the floor
function contactShadow(w, d, centre) {
	const c = document.createElement("canvas"); c.width = c.height = 256;
	const g = c.getContext("2d");
	g.filter = "blur(18px)";
	g.fillStyle = "rgba(20,6,4,0.85)";
	g.beginPath(); g.roundRect(40, 46, 176, 164, 26); g.fill();
	const tex = new THREE.CanvasTexture(c);
	const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.45, d * 1.55),
		new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.75 }));
	m.rotation.x = -Math.PI / 2;
	m.position.set(centre.x, 0.0006, centre.z);
	m.renderOrder = -1;
	return m;
}

/* ------------------------------------------------------------------ dot-matrix screens */
function dotPanel(cols, rows, pitch) {
	const c = document.createElement("canvas");
	c.width = cols * pitch; c.height = rows * pitch;
	return c;
}
function drawDots(g, cols, rows, pitch, lit) {
	g.fillStyle = COLORS.screen; g.fillRect(0, 0, cols * pitch, rows * pitch);
	const s = pitch * 0.72, o = (pitch - s) / 2;
	// unlit grid
	g.fillStyle = "rgba(255,140,40,0.07)";
	for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!lit(x, y)) g.fillRect(x * pitch + o, y * pitch + o, s, s);
	// lit dots with phosphor glow
	g.save();
	g.shadowColor = COLORS.amber; g.shadowBlur = pitch * 0.9;
	for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
		const v = lit(x, y); if (!v) continue;
		g.globalAlpha = Math.min(1, v);
		g.fillStyle = COLORS.amber;
		g.beginPath(); g.roundRect(x * pitch + o, y * pitch + o, s, s, s * 0.3); g.fill();
	}
	g.restore();
	// hot centres
	g.fillStyle = "rgba(255,205,120,0.35)";
	for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (lit(x, y) > 0.6) g.fillRect(x * pitch + o + s * 0.3, y * pitch + o + s * 0.3, s * 0.4, s * 0.4);
}

function makeScreens() {
	// main: custom "CBC" pixel mask — thin 2-dot strokes, rounded corners, forward slant, generous margins
	const cols = 50, rows = 20, pitch = 20, k = 12;          // glass 150 x 62 mm
	const mask = document.createElement("canvas"); mask.width = cols * k; mask.height = rows * k;
	const mg = mask.getContext("2d");
	const slant = 0.2, top = 3.5, lw = 1.75;                  // letters 13 dots tall, strokes ~2 dots
	mg.setTransform(k, 0, -slant * k, k, slant * k * (top + 13), 0);
	mg.strokeStyle = "#fff"; mg.lineWidth = lw; mg.lineJoin = "round"; mg.lineCap = "round";
	const C = (x) => { mg.beginPath(); mg.moveTo(x + 10, top + 2.4); mg.lineTo(x + 10, top + 1); mg.lineTo(x + 3, top + 1);
		mg.quadraticCurveTo(x + 1, top + 1, x + 1, top + 3); mg.lineTo(x + 1, top + 10); mg.quadraticCurveTo(x + 1, top + 12, x + 3, top + 12);
		mg.lineTo(x + 10, top + 12); mg.lineTo(x + 10, top + 10.6); mg.stroke(); };
	const B = (x) => { mg.beginPath(); mg.moveTo(x + 1, top + 1); mg.lineTo(x + 1, top + 12); mg.lineTo(x + 8, top + 12);
		mg.quadraticCurveTo(x + 10, top + 12, x + 10, top + 10); mg.lineTo(x + 10, top + 8.4); mg.quadraticCurveTo(x + 10, top + 6.5, x + 8, top + 6.5);
		mg.lineTo(x + 1, top + 6.5); mg.moveTo(x + 1, top + 1); mg.lineTo(x + 7.5, top + 1); mg.quadraticCurveTo(x + 9.4, top + 1, x + 9.4, top + 2.8);
		mg.lineTo(x + 9.4, top + 4.6); mg.quadraticCurveTo(x + 9.4, top + 6.5, x + 7.5, top + 6.5); mg.stroke(); };
	const x0 = (cols - 39) / 2 - 1;
	C(x0); B(x0 + 14); C(x0 + 28);
	const md = mg.getImageData(0, 0, cols * k, rows * k).data;
	const lit = (x, y) => (md[((y * k + k / 2) * cols * k + (x * k + k / 2)) * 4 + 3] > 100 ? 1 : 0);
	const main = dotPanel(cols, rows, pitch);
	drawDots(main.getContext("2d"), cols, rows, pitch, lit);

	// spectrum: 68 x 28 mm -> 34 x 14 dots, animated bars
	const sc = 34, sr = 14, sp = 16;
	const spec = dotPanel(sc, sr, sp), sg = spec.getContext("2d");
	const bars = new Array(sc).fill(0);
	const shape = (x) => 0.12 + 0.78 * Math.exp(-((x - sc * 0.55) ** 2) / (2 * (sc * 0.16) ** 2));
	function drawSpec(t) {
		for (let x = 0; x < sc; x++) {
			const target = shape(x) * (0.25 + 0.75 * Math.abs(Math.sin(t * 0.0021 + x * 1.7) * Math.cos(t * 0.0013 + x * 0.6)));
			bars[x] = bars[x] * 0.55 + target * 0.45;
		}
		drawDots(sg, sc, sr, sp, (x, y) => (x % 2 === 0 && sr - y <= Math.round(bars[x] * (sr - 2)) + 1 ? 1 : 0));
	}
	drawSpec(0);
	const mainTex = canvasTex(main), specTex = canvasTex(spec);
	for (const t of [mainTex, specTex]) { t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
	return { main: mainTex, spectrum: specTex, tick(t) { drawSpec(t); specTex.needsUpdate = true; } };
}

// placeholder Claude-style terminal for the v3 flat screen (an HTML overlay can replace it)
function terminalScreen(aspect) {
	const h = 600, w = Math.round(h * aspect);
	const c = document.createElement("canvas"); c.width = w; c.height = h;
	const g = c.getContext("2d");
	const bg = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.6);
	bg.addColorStop(0, "#2a1810"); bg.addColorStop(1, "#140b08");
	g.fillStyle = bg; g.fillRect(0, 0, w, h);
	const pad = h * 0.1, fs = h * 0.075;
	g.font = `${fs}px ui-monospace, Menlo, monospace`; g.textBaseline = "top";
	g.shadowColor = COLORS.amber; g.shadowBlur = fs * 0.5;
	g.strokeStyle = COLORS.amber; g.lineWidth = 3;
	g.beginPath(); g.roundRect(pad, pad, w * 0.5, fs * 4.2, 12); g.stroke();
	g.fillStyle = COLORS.amberHot; g.fillText("✻ Welcome to Claude Builder Club", pad + fs * 0.8, pad + fs * 0.8);
	g.fillStyle = COLORS.amber; g.globalAlpha = 0.75;
	g.fillText("  hackathon · April 7, 2027 · McGill", pad + fs * 0.8, pad + fs * 2.3);
	g.globalAlpha = 1; g.fillStyle = COLORS.amberHot;
	g.fillText("> build something real_", pad, pad + fs * 6);
	g.shadowBlur = 0; g.fillStyle = "rgba(0,0,0,0.18)";                 // scanlines
	for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
	const t = canvasTex(c); t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
	return t;
}

function mulberry(a) {
	return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
