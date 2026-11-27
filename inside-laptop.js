// Behind the team: the inside of a laptop, painted to fit whatever size the section is.
// Hinge bar, blower, logic board, heatsink and copper heat pipes along the top; battery cells down the middle and sides
// (the team stands on the middle one, so its face stays quiet); ribbon cable and trackpad parts along the bottom.
// Nothing in here moves. Warm metal and lamp light from the top left, like the rest of the machine.
import { rng, tone, prepare, brush, grain, gradient } from "./inside-paint.js?v=5";

const TAU = Math.PI * 2;

function round(x, y, w, h, r) {
	const path = new Path2D();
	path.roundRect(x, y, w, h, r);
	return path;
}

/** A filled rounded shape that casts a soft shadow onto whatever is under it. */
function raised(g, path, fill, depth = 6) {
	g.save();
	g.shadowColor = "#050202b3";
	g.shadowBlur = depth * 2.2 * g.getTransform().a;
	g.shadowOffsetY = depth * 0.8 * g.getTransform().a;
	g.fillStyle = fill;
	g.fill(path);
	g.restore();
}

function rect(g, x, y, w, h, colour) { g.fillStyle = colour; g.fillRect(x, y, w, h); }
function disc(g, x, y, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }

function screw(g, x, y, r = 6, brass = false) {
	disc(g, x + 1, y + 2, r + 2, "#07030499");
	disc(g, x, y, r + 2, brass ? "#9a6c28" : "#241a1b");
	disc(g, x, y, r, gradient(g, x - r, y - r, x + r, y + r, brass ? ["#fff0c0", "#d29a3e", "#6e4814"] : ["#d8c6b2", "#8b776c", "#3d302d"]));
	g.fillStyle = "#171011";                                     // five-lobed recess
	for (let i = 0; i < 5; i++) disc(g, x + Math.cos((i / 5) * TAU - 1.57) * r * 0.34, y + Math.sin((i / 5) * TAU - 1.57) * r * 0.34, r * 0.2, "#171011");
	disc(g, x, y, r * 0.32, "#171011");
}

/** A path through the points with every corner bent to the same radius. */
function bent(points, radius) {
	const path = new Path2D();
	path.moveTo(...points[0]);
	for (let i = 1; i < points.length - 1; i++) path.arcTo(...points[i], ...points[i + 1], radius);
	path.lineTo(...points.at(-1));
	return path;
}

/** A copper heat pipe: one path stroked from its shadow up to its highlight. */
function pipe(g, points, width = 15) {
	const path = bent(points, 26);
	g.save();
	g.lineCap = "round";
	g.lineJoin = "round";
	const layer = (colour, size, dx = 0, dy = 0) => { g.save(); g.translate(dx, dy); g.strokeStyle = colour; g.lineWidth = size; g.stroke(path); g.restore(); };
	layer("#0502026e", width + 3, 3, 7);
	layer("#41190b", width + 1);
	layer("#9c4a24", width - 2, -0.3, -0.5);
	layer("#cf7442", width * 0.62, -1, -1.4);
	layer("#f3ab72", width * 0.32, -1.5, -2.2);
	layer("#ffe4c0", width * 0.1, -2, -3);
	g.restore();
}

/** A strap that holds a pipe down. */
function strap(g, x, y, upright) {
	const w = upright ? 38 : 18, h = upright ? 18 : 38;
	raised(g, round(x - w / 2, y - h / 2, w, h, 3), gradient(g, x - w / 2, y - h / 2, x + w / 2, y + h / 2, ["#8d7769", "#4d3d39", "#2a1f20"]), 3);
	for (const side of [-1, 1]) screw(g, x + (upright ? side * 14 : 0), y + (upright ? 0 : side * 14), 3);
}

/** A flat black flex cable. */
function ribbon(g, points, width = 24) {
	const path = bent(points, 20);
	g.save();
	g.lineJoin = "round";
	const layer = (colour, size, dx = 0, dy = 0) => { g.save(); g.translate(dx, dy); g.strokeStyle = colour; g.lineWidth = size; g.stroke(path); g.restore(); };
	layer("#05020273", width + 2, 3, 6);
	layer("#5d494b", width);
	layer("#241b1e", width - 2, 0.4, 0.6);
	layer("#ffd9b014", width * 0.5, -2, -2);
	layer("#e9a86a26", 1, -width * 0.22, -width * 0.22);
	g.restore();
}

/** The bar that clamps a ribbon into its socket. */
function clamp(g, x, y, w, h = 16) {
	raised(g, round(x - w / 2, y - h / 2, w, h, 3), gradient(g, 0, y - h / 2, 0, y + h / 2, ["#eadbc4", "#a9958a", "#5f4d47"]), 3);
	screw(g, x - w / 2 + 7, y, 3);
	screw(g, x + w / 2 - 7, y, 3);
}

/** A pouch cell: matte black wrap in a thin metal tray. */
function cell(g, random, x, y, w, h, print) {
	raised(g, round(x, y, w, h, 9), gradient(g, x, y, x + w, y + h, ["#c9b5a0", "#6f5c53", "#8f7a6c"]), 8);
	const face = round(x + 3, y + 3, w - 6, h - 6, 7);
	g.save();
	g.clip(face);
	rect(g, x, y, w, h, gradient(g, x, y, x + w * 0.4, y + h, ["#2a2023", "#191215", "#130d0f"]));
	brush(g, random, "#2a1e20", { x: x - 20, y, w: w + 20, h }, Math.round((w * h) / 2600), 0.55);
	rect(g, x, y, w, h, gradient(g, x, y, x + w, y + h * 0.7, ["#ffd9b017", "#ffd9b003", "#00000000", "#ffd9b008", "#00000000"]));
	rect(g, x, y + h - 22, w, 22, "#0a060766");                           // the sealed fold at the foot
	rect(g, x, y + h - 23, w, 1, "#ffd9b01f");
	g.fillStyle = "#d8bfa855";
	g.font = '11px "Departure Mono", monospace';
	g.textBaseline = "alphabetic";
	for (const [text, tx, ty, align] of print) { g.textAlign = align; g.fillText(text, tx, ty); }
	g.restore();
	g.strokeStyle = "#05020299";
	g.lineWidth = 1.5;
	g.stroke(face);
}

function logicBoard(g, random, x, y, w, h) {
	const shape = new Path2D();
	shape.moveTo(x + 14, y);
	shape.lineTo(x + w - 8, y);
	shape.lineTo(x + w, y + 8);
	shape.lineTo(x + w, y + h - 24);
	shape.lineTo(x + w - 24, y + h);
	shape.lineTo(x + w * 0.62, y + h);
	shape.lineTo(x + w * 0.62 - 14, y + h - 14);
	shape.lineTo(x + 14, y + h - 14);
	shape.lineTo(x, y + h - 28);
	shape.lineTo(x, y + 14);
	shape.closePath();
	raised(g, shape, "#1d1a12", 6);
	g.save();
	g.clip(shape);
	rect(g, x, y, w, h, gradient(g, x, y, x + w, y + h, ["#332c1a", "#211c13", "#17120e"]));
	g.lineWidth = 1;
	for (let i = 0; i < w / 9; i++) {                                     // copper under the mask
		let px = x + random() * w, py = y + random() * h;
		g.strokeStyle = "#b9853a30";
		g.beginPath(); g.moveTo(px, py);
		px += (random() - 0.5) * 70; g.lineTo(px, py);
		const d = 6 + random() * 20; g.lineTo(px + d, py + d); g.stroke();
	}
	for (let cy = y + 7; cy < y + h - 10; cy += 11) {                      // small parts
		for (let cx = x + 7; cx < x + w - 10; cx += 15) {
			const pick = random();
			if (pick < 0.34) continue;
			if (pick < 0.62) { rect(g, cx, cy, 9, 5, "#c9b69a"); rect(g, cx + 2, cy, 5, 5, random() > 0.5 ? "#241a14" : "#8a5530"); }
			else if (pick < 0.74) { rect(g, cx + 1, cy - 1, 5, 8, "#cbb59b"); rect(g, cx + 1, cy + 1, 5, 4, "#6d4a2c"); }
			else if (pick < 0.9) disc(g, cx + 4, cy + 3, 1.6, "#e0ab52");
			else { rect(g, cx - 1, cy - 1, 11, 9, "#0e0a0a"); rect(g, cx - 1, cy - 1, 11, 1, "#ffffff24"); }
		}
	}
	g.restore();
	g.strokeStyle = "#d6a45a59";
	g.lineWidth = 1;
	g.stroke(shape);
}

function chip(g, x, y, size, label) {
	for (let i = 5; i < size - 4; i += 6) {
		rect(g, x + i, y - 4, 3, size + 8, "#d9b268");
		rect(g, x - 4, y + i, size + 8, 3, "#d9b268");
	}
	raised(g, round(x, y, size, size, 3), gradient(g, x, y, x + size, y + size, ["#3a2c2d", "#171012", "#0c0809"]), 4);
	disc(g, x + 8, y + 8, 2, "#d8a95f");
	g.fillStyle = "#f9e2bb66";
	g.font = '11px "Departure Mono", monospace';
	g.textAlign = "center"; g.textBaseline = "middle";
	g.fillText(label, x + size / 2, y + size / 2 + 1);
}

function inductor(g, x, y) {
	raised(g, round(x, y, 22, 19, 3), gradient(g, x, y, x + 22, y + 19, ["#c6b6a6", "#88766b", "#554540"]), 3);
	g.fillStyle = "#1d1414";
	g.font = '700 9px "Switzer", sans-serif';
	g.textAlign = "center"; g.textBaseline = "middle";
	g.fillText("R33", x + 11, y + 10.5);
}

function heatsink(g, random, x, y, w, h) {
	raised(g, round(x, y, w, h, 6), gradient(g, x, y, x + w, y + h, ["#6b5850", "#41332f", "#241a1b"]), 9);
	for (let fy = y + 9; fy < y + h - 8; fy += 8) {                      // fins
		rect(g, x + 8, fy, w - 16, 4, "#150e0fb3");
		rect(g, x + 8, fy + 4, w - 16, 1.2, "#e8c4a455");
	}
	brush(g, random, "#5a4842", { x, y, w: w - 30, h: h - 10 }, Math.round(w / 12), 0.55);
	g.strokeStyle = "#f2d0ae66"; g.lineWidth = 1.2; g.stroke(round(x + 0.6, y + 0.6, w - 1.2, h - 1.2, 6));
	for (const sx of [x + w * 0.2, x + w * 0.8]) for (const sy of [y + h * 0.24, y + h * 0.76]) screw(g, sx, sy, Math.min(7, h * 0.06));
}

/** A blower, at rest: spiral housing, ring of vanes, brushed hub, and a copper fin stack across its mouth. */
function blower(g, x, y, r) {
	const body = new Path2D();
	body.moveTo(x, y - r);
	body.lineTo(x + r * 1.34, y - r * 0.72);
	body.lineTo(x + r * 1.34, y + r * 0.58);
	body.arc(x, y, r, Math.PI * 0.2, Math.PI * 1.5);
	body.closePath();
	raised(g, body, gradient(g, x - r, y - r, x + r, y + r, ["#46383a", "#221a1d", "#120d0f"]), 9);
	g.strokeStyle = "#e9c0a14d"; g.lineWidth = 1.5; g.stroke(body);
	disc(g, x, y, r * 0.74, "#080505");
	g.save();
	g.lineCap = "round";
	for (let i = 0; i < 41; i++) {                                       // vanes
		const a = (i / 41) * TAU;
		g.strokeStyle = tone("#4a3b3e", Math.cos(a + 2.2) * 0.35);
		g.lineWidth = Math.max(1.5, r * 0.04);
		g.beginPath();
		g.moveTo(x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.48);
		g.quadraticCurveTo(x + Math.cos(a + 0.1) * r * 0.62, y + Math.sin(a + 0.1) * r * 0.62, x + Math.cos(a + 0.24) * r * 0.7, y + Math.sin(a + 0.24) * r * 0.7);
		g.stroke();
	}
	g.restore();
	disc(g, x + 2, y + 3, r * 0.45, "#00000080");
	const hub = g.createConicGradient(-0.6, x, y);
	["#f2e2cc", "#8d7a6f", "#e8d5c0", "#6f5e57", "#f2e2cc"].forEach((c, i) => hub.addColorStop(i / 4, c));
	disc(g, x, y, r * 0.43, hub);
	for (let ring = r * 0.1; ring < r * 0.42; ring += 3) { g.strokeStyle = "#2a1c1c24"; g.lineWidth = 1; g.beginPath(); g.arc(x, y, ring, 0, TAU); g.stroke(); }
	disc(g, x, y, r * 0.07, "#4d3d39");
	for (const a of [2.35, 4.0]) screw(g, x + Math.cos(a) * r * 0.87, y + Math.sin(a) * r * 0.87, Math.max(3, r * 0.065));
}

function finStack(g, x, y, w, h) {
	raised(g, round(x, y, w, h, 3), "#5a2a14", 5);
	for (let fy = y + 3; fy < y + h - 3; fy += 5) rect(g, x + 2, fy, w - 4, 2.6, gradient(g, x, 0, x + w, 0, ["#f4b47c", "#c06a3a", "#7c3a1e"]));
}

/** The aluminium plate under the trackpad, with its copper coil bracket. */
function trackpad(g, random, x, y, w, h) {
	raised(g, round(x, y, w, h, 8), gradient(g, x, y, x + w * 0.3, y + h, ["#7d6a62", "#57474300", "#3b2e2f"]), 6);
	g.save();
	g.clip(round(x, y, w, h, 8));
	rect(g, x, y, w, h, gradient(g, x, y, x + w * 0.3, y + h, ["#7d6a62", "#554441", "#3b2e2f"]));
	for (let ly = y; ly < y + h; ly += 2.5) rect(g, x, ly, w, 0.8, random() > 0.5 ? "#ffe4c812" : "#12090a1c");   // brushing
	g.restore();
	g.strokeStyle = "#f2d6bc66"; g.lineWidth = 1.2; g.stroke(round(x + 0.6, y + 0.6, w - 1.2, h - 1.2, 8));
	// a slim board along the top edge
	const bw = w * 0.66, bx = x + (w - bw) / 2;
	logicBoard(g, random, bx, y + 10, bw, Math.min(40, h * 0.26));
	for (const side of [0.075, 0.925]) {
		const sx = x + w * side;
		g.fillStyle = "#1d1314"; g.fill(round(sx - 6, y + h * 0.26, 12, h * 0.5, 6));
		g.fillStyle = "#ffe4c833"; g.fillRect(sx - 4, y + h * 0.76 - 1, 8, 1);
		screw(g, sx, y + h * 0.13, 5);
		screw(g, sx, y + h * 0.88, 5);
	}
	for (const side of [0.2, 0.8]) screw(g, x + w * side, y + h * 0.74, 6);
}

function copperBlock(g, x, y, w, h) {
	raised(g, round(x - 10, y - 8, w + 20, h + 16, 5), gradient(g, 0, y - 8, 0, y + h + 8, ["#3d2e30", "#191113"]), 5);
	const each = (w - 18) / 4;
	for (let i = 0; i < 4; i++) {
		const cx = x + i * (each + 6);
		rect(g, cx, y, each, h, gradient(g, cx, y, cx + each, y + h, ["#ffc796", "#d27a46", "#8c431f"]));
		for (let ly = y + 3; ly < y + h - 2; ly += 3) rect(g, cx + 1, ly, each - 2, 1, "#5a24104d");
		rect(g, cx, y, each, 1.5, "#ffe6c8");
	}
	screw(g, x - 3, y - 1, 4);
	screw(g, x + w + 3, y - 1, 4);
}

export function paintLaptop(canvas, section) {
	const sheet = prepare(canvas);
	if (!sheet) return;
	const { g, w: W, h: H } = sheet;
	const random = rng(40727);
	const origin = canvas.getBoundingClientRect();
	const top = (selector) => section.querySelector(selector).getBoundingClientRect();
	const headTop = top(".section-head").top - origin.top;
	const buttonBottom = top(".port-link").bottom - origin.top;

	const narrow = W < 760;
	const inset = narrow ? 18 : Math.max(56, (W - 1320) / 2);
	const X = inset, CW = W - inset * 2, Y = 78, B = H - 26;
	const bandTop = Y + 46, T = headTop - 26, band = T - bandTop - 24;
	const sides = CW >= 900;
	const midW = sides ? Math.min(720, CW - 290) : CW - 20;
	const midX = (W - midW) / 2, M = buttonBottom + 38;
	if (band < 60) return;

	// the shell: a warm metal tray with a dark floor
	const shell = round(X, Y, CW, B - Y, narrow ? 16 : 24);
	raised(g, shell, gradient(g, X, Y, X + CW * 0.5, B, ["#8b756a", "#5a4845", "#403132"]), 16);
	g.strokeStyle = "#ffe0c28c"; g.lineWidth = 1.5; g.stroke(round(X + 0.8, Y + 0.8, CW - 1.6, B - Y - 1.6, narrow ? 15 : 23));
	g.save();
	g.clip(round(X + 7, Y + 7, CW - 14, B - Y - 14, narrow ? 11 : 18));
	rect(g, X, Y, CW, B - Y, gradient(g, X, Y, X + CW * 0.4, B, ["#352729", "#24191c", "#1a1214"]));
	brush(g, random, "#3a2a2b", { x: X - 20, y: Y, w: CW + 20, h: B - Y }, Math.round((CW * (B - Y)) / 4200), 0.7);

	// hinge bar
	const hinge = round(X + 24, Y + 14, CW - 48, 20, 8);
	raised(g, hinge, gradient(g, 0, Y + 14, 0, Y + 34, ["#fbe9d0", "#b7a290", "#5f4c45"]), 5);
	const lug = Math.min(150, CW * 0.12);
	for (const hx of [X + 24, X + CW - 24 - lug]) {
		raised(g, round(hx, Y + 11, lug, 26, 5), gradient(g, 0, Y + 11, 0, Y + 37, ["#8d776b", "#3d2f2e"]), 3);
		screw(g, hx + 13, Y + 24, 6);
		screw(g, hx + lug - 13, Y + 24, 5, true);
	}
	const plugW = Math.min(220, CW * 0.3);
	raised(g, round(W / 2 - plugW / 2, Y + 12, plugW, 25, 3), "#171012", 3);
	for (let i = 0; i < 3; i++) clamp(g, W / 2 - plugW * 0.3 + i * plugW * 0.3, Y + 24, plugW * 0.24, 15);

	// top band: blower, logic board, heat pipes, heatsink
	const r = Math.max(34, Math.min(band * 0.5, CW * 0.105, 108));
	const fanX = X + 20 + r, fanY = bandTop + Math.max(r, band * 0.5);
	const stackX = fanX + r * 1.34 + 5, stackW = narrow ? 14 : 24;
	const boardX = stackX + stackW + 10, boardW = X + CW - 16 - boardX;
	logicBoard(g, random, boardX, bandTop, boardW, band);

	const sinkW = Math.min(250, boardW * 0.46), sinkH = Math.min(band * 0.74, 170);
	const sinkX = boardX + boardW * 0.24, sinkY = bandTop + (band - sinkH) * 0.36;

	// parts to the right of the heatsink
	const free = boardX + boardW - (sinkX + sinkW);
	if (free > 60) {
		const size = Math.min(78, free * 0.36, band * 0.5);
		chip(g, sinkX + sinkW + free * 0.2, bandTop + band * 0.22, size, size > 62 ? "CBC-2027" : "CBC");
		for (let i = 0; i < 4 && bandTop + 10 + i * 26 < bandTop + band - 34; i++) inductor(g, sinkX + sinkW + 10, bandTop + 12 + i * 26);
		if (free > 190) {
			const sq = Math.min(70, band * 0.46), mx = boardX + boardW - sq - 22, my = bandTop + band * 0.18;
			raised(g, round(mx, my, sq, sq * 1.15, 6), gradient(g, mx, my, mx + sq, my + sq, ["#e6d6c2", "#a3918a"]), 4);
			for (let dy = my + 7; dy < my + sq * 1.15 - 4; dy += 6) for (let dx = mx + 7; dx < mx + sq - 4; dx += 6) disc(g, dx, dy, 1.4, "#4a3a38");
		}
		screw(g, boardX + boardW - 14, bandTop + 14, 5, true);
		screw(g, sinkX + sinkW + free * 0.62, bandTop + band - 26, 5, true);
	}

	const width = narrow ? 10 : 16;
	const nearY = sinkY + sinkH * 0.28, farY = sinkY + sinkH * 0.7;
	const knee = (sinkX + stackX + stackW) / 2;
	pipe(g, [[sinkX + sinkW * 0.5, nearY], [knee + 16, nearY], [knee - 16, fanY - r * 0.42], [stackX + stackW * 0.5, fanY - r * 0.42]], width);
	pipe(g, [[sinkX + sinkW * 0.5, farY], [knee + 4, farY], [knee - 28, fanY + r * 0.22], [stackX + stackW * 0.5, fanY + r * 0.22]], width);

	// cells
	const gap = 36;
	const sideW = midX - gap - (X + 18);
	const leftGutter = midX - gap / 2, rightGutter = midX + midW + gap / 2;
	if (sides) {
		for (const [sx, side] of [[X + 18, 0], [midX + midW + gap, 1]]) {
			const sy = T + (side ? 4 : 22), sh = B - 18 - sy;
			cell(g, random, sx, sy, sideW, sh, [
				["Li-ion polymer", sx + 16, sy + 32, "left"],
				[side ? "Cell 3 of 3" : "Cell 1 of 3", sx + 16, sy + 52, "left"],
			]);
		}
	}
	cell(g, random, midX, T, midW, M - T, sides ? [
		["Cell 2 of 3", midX + 20, M - 34, "left"],
		["11.4 V  52.6 Wh", midX + midW - 20, M - 34, "right"],
	] : []);

	// trackpad parts below the middle cell
	const padTop = M + 18, padH = B - 16 - padTop;
	const padW = sides ? midW : CW - 40;
	trackpad(g, random, (W - padW) / 2, padTop, padW, padH);
	const blockW = Math.min(200, padW * 0.5), blockH = Math.min(40, padH * 0.26);
	const blockY = padTop + padH * 0.6;

	if (sides) {
		// the long pipe: out of the heatsink and down the gap beside the left cell
		pipe(g, [[sinkX + 34, sinkY + sinkH * 0.5], [sinkX + 34, T - 13], [leftGutter, T - 13], [leftGutter, B - 40], [midX + 58, B - 40]], 15);
		for (const sy of [T + (M - T) * 0.28, T + (M - T) * 0.78]) strap(g, leftGutter, sy, true);
		// the ribbon: off the logic board, down the right-hand gap and into the trackpad
		const plugX = boardX + boardW - 56;
		ribbon(g, [[plugX, bandTop + band - 30], [plugX, T - 12], [rightGutter, T - 12], [rightGutter, M + 9], [W / 2 + 26, M + 9], [W / 2 + 26, blockY - 12]]);
		clamp(g, plugX, bandTop + band - 30, 44);
		strap(g, rightGutter, T + (M - T) * 0.55, true);
	} else {
		ribbon(g, [[W / 2 + 26, M - 8], [W / 2 + 26, blockY - 12]]);
		clamp(g, W / 2 + 26, M + 4, 42, 13);
	}
	ribbon(g, [[W / 2 - 30, padTop + 24], [W / 2 - 30, blockY - 12]], 18);
	copperBlock(g, W / 2 - blockW / 2, blockY, blockW, blockH);
	clamp(g, W / 2, blockY - 12, Math.min(150, blockW * 0.8), 14);

	finStack(g, stackX, fanY - r * 0.68, stackW, r * 1.2);
	blower(g, fanX, fanY, r);
	heatsink(g, random, sinkX, sinkY, sinkW, sinkH);
	if (knee + 52 < sinkX) strap(g, knee + 40, nearY, false);   // only where a length of pipe shows

	// ribbon from the hinge down into the board
	ribbon(g, [[W / 2 - plugW * 0.3, Y + 34], [W / 2 - plugW * 0.3, bandTop - 4], [boardX + 30, bandTop - 4], [boardX + 30, bandTop + 22]], narrow ? 9 : 14);
	clamp(g, boardX + 30, bandTop + 24, narrow ? 24 : 34, 12);

	// lamp light from the top left, shade in the far corner, grain over everything
	const lamp = g.createRadialGradient(X + CW * 0.12, Y, 0, X + CW * 0.12, Y, Math.max(CW, B - Y) * 0.8);
	lamp.addColorStop(0, "#ffb65e24"); lamp.addColorStop(0.5, "#ff8a3a0a"); lamp.addColorStop(1, "#00000000");
	rect(g, X, Y, CW, B - Y, lamp);
	rect(g, X, Y, CW, B - Y, gradient(g, X, Y, X + CW, B, ["#00000000", "#00000000", "#0803044d"]));
	grain(g, random, W, H);
	g.restore();

	// shell screws
	for (const sx of [X + 15, X + CW - 15]) for (const sy of [Y + (B - Y) * 0.46, B - 15]) screw(g, sx, sy, 5);
}
