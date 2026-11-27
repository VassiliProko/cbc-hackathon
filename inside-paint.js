// Hand-painted look for the memory sticks and their sockets: gradients, loose brush strokes,
// warm rim light from the top left (the desk lamp's direction) and a little grain.

const DPR = () => Math.min(2, window.devicePixelRatio || 1);

function rng(seed) {
	return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

/** Mix a #rrggbb colour towards cream (amount > 0) or deep plum (amount < 0). */
function tone(hex, amount, alpha = 1) {
	const from = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
	const to = amount > 0 ? [255, 226, 180] : [24, 8, 14];
	const t = Math.min(1, Math.abs(amount));
	const [r, g, b] = from.map((v, i) => Math.round(v + (to[i] - v) * t));
	return `rgba(${r},${g},${b},${alpha})`;
}

/** Size a canvas to its CSS box and return a context in CSS pixels. */
function prepare(canvas) {
	const w = canvas.clientWidth, h = canvas.clientHeight, dpr = DPR();
	if (!w || !h) return null;
	canvas.width = Math.round(w * dpr);
	canvas.height = Math.round(h * dpr);
	const g = canvas.getContext("2d");
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	return { g, w, h };
}

function brush(g, random, colour, { x, y, w, h }, count, strength = 1) {
	g.lineCap = "round";
	for (let i = 0; i < count; i++) {
		const sx = x + random() * w, sy = y + random() * h;
		const length = 14 + random() * 46, angle = -0.95 + random() * 0.5;
		g.strokeStyle = tone(colour, (random() - 0.5) * 0.7, (0.05 + random() * 0.11) * strength);
		g.lineWidth = 3 + random() * 13;
		g.beginPath();
		g.moveTo(sx, sy);
		g.quadraticCurveTo(sx + Math.cos(angle) * length * 0.5 + (random() - 0.5) * 8, sy + Math.sin(angle) * length * 0.5, sx + Math.cos(angle) * length, sy + Math.sin(angle) * length);
		g.stroke();
	}
}

function grain(g, random, w, h) {
	for (let i = 0; i < (w * h) / 90; i++) {
		g.fillStyle = random() > 0.55 ? "#ffe8c41f" : "#1a07082b";
		const s = 0.6 + random() * 1.4;
		g.fillRect(random() * w, random() * h, s, s);
	}
}

function gradient(g, x0, y0, x1, y1, stops) {
	const fill = g.createLinearGradient(x0, y0, x1, y1);
	stops.forEach((c, i) => fill.addColorStop(i / (stops.length - 1), c));
	return fill;
}

export { rng, tone, prepare, brush, grain, gradient };

export function paintStick(canvas, colour, seed) {
	const sheet = prepare(canvas);
	if (!sheet) return;
	const { g, w, h } = sheet;
	const random = rng(seed);
	const chamfer = 16, edge = 30, notch = h - 56, key = w * 0.56;

	// outline: cut top corners, latch notches in the sides, a keyed contact edge at the bottom
	const outline = new Path2D();
	outline.moveTo(chamfer, 0);
	outline.lineTo(w - chamfer, 0);
	outline.lineTo(w, chamfer);
	outline.lineTo(w, notch - 9);
	outline.arc(w, notch, 9, -Math.PI / 2, Math.PI / 2, true);
	outline.lineTo(w, h - edge);
	outline.lineTo(w - 12, h - edge + 4);
	outline.lineTo(w - 12, h);
	outline.lineTo(key + 7, h);
	outline.lineTo(key + 7, h - 13);
	outline.arc(key, h - 13, 7, 0, Math.PI, true);
	outline.lineTo(key - 7, h);
	outline.lineTo(12, h);
	outline.lineTo(12, h - edge + 4);
	outline.lineTo(0, h - edge);
	outline.lineTo(0, notch + 9);
	outline.arc(0, notch, 9, Math.PI / 2, -Math.PI / 2, true);
	outline.lineTo(0, chamfer);
	outline.closePath();

	g.save();
	g.clip(outline);
	g.fillStyle = gradient(g, 0, 0, w * 0.5, h, [tone(colour, 0.16), colour, tone(colour, -0.3)]);
	g.fillRect(0, 0, w, h);
	brush(g, random, colour, { x: -30, y: -10, w: w + 30, h: h + 40 }, Math.round((w * h) / 900));

	// heat spreader ridges
	for (let x = w * 0.27; x < w * 0.73; x += 11) {
		g.fillStyle = tone(colour, -0.55, 0.75); g.fillRect(x, 8, 5, 20);
		g.fillStyle = tone(colour, 0.5, 0.65); g.fillRect(x + 5, 8, 2, 20);
	}
	// shoulder line under the spreader
	g.fillStyle = tone(colour, -0.4, 0.5); g.fillRect(0, 34, w, 2);
	g.fillStyle = tone(colour, 0.45, 0.45); g.fillRect(0, 36, w, 1.5);

	// memory chips
	const count = 3, gap = 9, chipW = (w - 36 - gap * (count - 1)) / count, top = h - 86, chipH = 40;
	for (let i = 0; i < count; i++) {
		const x = 18 + i * (chipW + gap);
		g.fillStyle = "#16070a66"; g.fillRect(x + 4, top + 5, chipW, chipH);           // cast shadow
		for (let lx = x + 4; lx < x + chipW - 4; lx += 7) {                            // legs
			g.fillStyle = "#e7bd72"; g.fillRect(lx, top - 4, 3, 5); g.fillRect(lx, top + chipH - 1, 3, 5);
		}
		g.fillStyle = gradient(g, x, top, x + chipW, top + chipH, ["#3b252a", "#1b0f12", "#0e0709"]);
		g.fillRect(x, top, chipW, chipH);
		brush(g, random, "#3a2226", { x, y: top + 8, w: chipW - 30, h: chipH - 8 }, 3, 0.7);
		g.fillStyle = "#c79b8a66"; g.fillRect(x, top, chipW, 1.5); g.fillRect(x, top, 1.5, chipH);
		g.fillStyle = "#d8a95f"; g.beginPath(); g.arc(x + 8, top + 9, 2.2, 0, Math.PI * 2); g.fill();
		g.fillStyle = "#f9e2bb40"; g.fillRect(x + 8, top + chipH - 15, chipW * 0.55, 2); g.fillRect(x + 8, top + chipH - 9, chipW * 0.35, 2);
	}

	// gold contacts
	g.fillStyle = gradient(g, 0, h - edge, 0, h, ["#2b1a14", "#160c0a"]);
	g.fillRect(0, h - edge + 4, w, edge);
	for (let x = 15; x < w - 18; x += 9) {
		if (x > key - 15 && x < key + 9) continue;
		g.fillStyle = gradient(g, x, 0, x + 6, 0, ["#ffe3a1", "#e0a443", "#9a6322"]);
		g.fillRect(x, h - edge + 9, 6, edge - 9);
		g.fillStyle = "#fff4d2aa"; g.fillRect(x + 1, h - edge + 11, 1.5, 7 + random() * 6);
	}

	// scratches
	for (let i = 0; i < 9; i++) {
		const x = random() * w, y = 40 + random() * (h - 140);
		g.strokeStyle = "#ffe8c433"; g.lineWidth = 0.8;
		g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + random() * 16, y - 3 - random() * 8); g.stroke();
	}
	grain(g, random, w, h);

	// rim light and shaded edge
	g.lineWidth = 7;
	g.strokeStyle = gradient(g, 0, 0, w, h * 0.7, [tone(colour, 0.85, 0.95), tone(colour, 0.35, 0.35), tone(colour, -0.75, 0.85)]);
	g.stroke(outline);
	g.restore();

	// two screws holding the heat spreader
	for (const x of [20, w - 20]) {
		g.fillStyle = "#16070a80"; g.beginPath(); g.arc(x + 1.5, 19.5, 7, 0, Math.PI * 2); g.fill();
		g.fillStyle = gradient(g, x - 6, 12, x + 6, 24, ["#fff0d4", "#b49a82", "#5c473d"]);
		g.beginPath(); g.arc(x, 18, 6.5, 0, Math.PI * 2); g.fill();
		g.strokeStyle = "#3a2822"; g.lineWidth = 1.8;
		g.beginPath(); g.moveTo(x - 3.5, 15.5); g.lineTo(x + 3.5, 20.5); g.stroke();
	}
}

/** The socket is two layers: the back lip sits behind the stick and the front sits over its contacts. */
export function paintSocket(back, front, seed) {
	const random = rng(seed);
	const plastic = "#5b3443";
	const rear = prepare(back);
	if (rear) {
		const { g, w, h } = rear;
		const face = new Path2D();                       // top face, seen slightly from above
		face.moveTo(16, 0); face.lineTo(w - 16, 0); face.lineTo(w - 2, h); face.lineTo(2, h); face.closePath();
		g.save(); g.clip(face);
		g.fillStyle = gradient(g, 0, 0, 0, h, [tone(plastic, 0.3), tone(plastic, -0.2)]);
		g.fillRect(0, 0, w, h);
		brush(g, random, plastic, { x: -10, y: 0, w: w, h }, 14);
		g.fillStyle = "#ffd9b080"; g.fillRect(0, 0, w, 1.5);
		g.fillStyle = "#0b0405"; g.fillRect(12, h - 8, w - 24, 8);   // the groove
		g.restore();
	}
	const near = prepare(front);
	if (!near) return;
	const { g, w, h } = near;
	const lip = 8, foot = h - 12;
	g.fillStyle = "#0a040566"; g.fillRect(8, foot + 3, w - 8, 9);       // shadow on the board
	for (let x = 12; x < w - 12; x += 8) {                            // soldered pins
		g.fillStyle = gradient(g, x, 0, x + 4, 0, ["#f2cd85", "#8c5a24"]); g.fillRect(x, foot - 1, 3.5, 8);
	}
	g.save();
	const shape = new Path2D();
	shape.moveTo(2, 0); shape.lineTo(w - 2, 0); shape.lineTo(w, lip); shape.lineTo(w - 3, foot); shape.lineTo(3, foot); shape.lineTo(0, lip); shape.closePath();
	g.clip(shape);
	g.fillStyle = gradient(g, 0, lip, 0, foot, [tone(plastic, -0.1), tone(plastic, -0.65)]);
	g.fillRect(0, 0, w, h);
	g.fillStyle = gradient(g, 0, 0, w, 0, [tone(plastic, 0.45), tone(plastic, 0.16), tone(plastic, 0.02)]);
	g.fillRect(0, 0, w, lip);
	brush(g, random, plastic, { x: -20, y: 0, w: w + 20, h: foot }, Math.round(w / 9));
	g.fillStyle = "#ffd9b0a6"; g.fillRect(0, 0, w, 1.5);
	g.fillStyle = "#12060888"; g.fillRect(0, lip, w, 2);
	for (let x = 22; x < w - 22; x += 17) {                           // moulded ribs
		g.fillStyle = "#0d040688"; g.fillRect(x, lip + 7, 6, foot - lip - 13);
		g.fillStyle = "#e2a99a40"; g.fillRect(x + 6, lip + 7, 1.5, foot - lip - 13);
	}
	grain(g, random, w, foot);
	g.restore();
}
