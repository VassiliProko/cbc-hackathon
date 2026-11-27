// Inside the computer: one circuit board that runs from About down to the footer, with the things mounted on it.
// About keeps its own board canvas so the dive transition (dive.js) can snapshot it.
import SPRITES from "./inside-sprites.js?v=4";
import { paintStick, paintSocket } from "./inside-paint.js?v=5";
import { paintLaptop } from "./inside-laptop.js?v=3";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* ------------------------------------------------------------------ sprites */
// Square pixels with a lit top-left edge, a shaded bottom-right edge and a hard drop shadow.
const K = 12;                                    // canvas pixels per sprite pixel
const BODY = "#cd7b5f", LIT = "#e39a7c", SHADE = "#a65c47";

function paintSprite(canvas, runs) {
	const px = new Map();
	for (const [x, y, w, c] of runs) for (let i = 0; i < w; i++) px.set(`${x + i},${y}`, c);
	const g = canvas.getContext("2d");
	g.clearRect(0, 0, canvas.width, canvas.height);
	g.fillStyle = "#0a050470";
	for (const key of px.keys()) {
		const [x, y] = key.split(",").map(Number);
		if (!px.has(`${x + 1},${y + 1}`)) g.fillRect((x + 1) * K, (y + 1) * K, K, K);
	}
	for (const [key, colour] of px) {
		const [x, y] = key.split(",").map(Number);
		let fill = colour;
		if (colour === BODY) {
			if (!px.has(`${x + 1},${y}`) || !px.has(`${x},${y + 1}`)) fill = SHADE;
			else if (!px.has(`${x - 1},${y}`) || !px.has(`${x},${y - 1}`)) fill = LIT;
		}
		g.fillStyle = fill;
		g.fillRect(x * K, y * K, K, K);
	}
}

for (const canvas of document.querySelectorAll("canvas[data-sprite]")) {
	const art = SPRITES[canvas.dataset.sprite];
	canvas.width = art.w * K;
	canvas.height = (art.h + 1) * K;             // one spare row for the drop shadow
	canvas.style.setProperty("--cols", art.w);
	canvas.style.setProperty("--rows", art.h + 1);
	paintSprite(canvas, art.frames[0]);
}
// only the mascot at the top moves
const mascot = document.querySelector('canvas[data-sprite="toque"]');
let mascotFrame = 0;
function bob(f) {
	if (f === mascotFrame) return;
	mascotFrame = f;
	paintSprite(mascot, SPRITES.toque.frames[f]);
}

/* ------------------------------------------------------------------ the prize trophy */
const TROPHY = [
	"....oooooooooooooo....",
	"....oLLLLLLLLLLLLo....",
	".oooooooooooooooooooo.",
	".oGGoLWGGGGGGGGGDoDDo.",
	".oG.oLWGGGGGGGGGDo.Do.",
	".oG.oLWGGGGGGGGDDo.Do.",
	".oGGoLWGGGGGGGGDDoDDo.",
	"..ooooLWGGGGGGDDoooo..",
	".....oLWGGGGGGDDo.....",
	"......oLWGGGGDDo......",
	".......oLWGGDDo.......",
	"........oLGDDo........",
	".........oGDo.........",
	".........oGDo.........",
	".......ooLGGDoo.......",
	"......oLLGGGGDDo......",
	"......oooooooooo......",
	".....obbbbbbbbBBo.....",
	".....obbPPPPPPBBo.....",
	".....obbbbbbbbBBo.....",
	"....oooooooooooooo....",
];
const METAL = { o: "#5a2f0c", G: "#f2b134", L: "#ffd968", W: "#fff6d2", D: "#c47a18", b: "#82505f", B: "#4d2d3a", P: "#f9e2bb" };
const GLINT = { G: "#fff0b8", L: "#ffffff", D: "#ffd968", W: "#ffffff" };
const trophy = document.querySelector(".trophy");
trophy.width = trophy.height = 28 * K;

/** A band of light crosses the cup every few seconds while small stars twinkle beside it. */
function paintTrophy(time) {
	const g = trophy.getContext("2d");
	const dot = (x, y, colour) => { g.fillStyle = colour; g.fillRect(x * K, y * K, K, K); };
	g.clearRect(0, 0, trophy.width, trophy.height);
	const band = time ? ((time % 2600) / 650) * 48 - 6 : -99;
	TROPHY.forEach((row, y) => [...row].forEach((key, x) => {
		if (key === ".") return;
		const lit = GLINT[key] && Math.abs(x + y - band) < 2;
		dot(x + 3, y + 4, lit ? GLINT[key] : METAL[key]);
	}));
	[[3, 3, 0], [25, 7, 3], [22, 1, 6], [3, 18, 8]].forEach(([x, y, offset]) => {
		const size = time ? [0, 1, 2, 1, 0, 0, 0, 0, 0, 0][(Math.floor(time / 160) + offset) % 10] : offset < 4 ? 2 : 0;
		if (!size) return;
		dot(x, y, "#fff6d2");
		for (let i = 1; i <= size; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx * i, y + dy * i, i < size ? "#ffe08a" : "#d89a45");
	});
}
paintTrophy(0);

/* ------------------------------------------------------------------ FAQ switches */
for (const face of document.querySelectorAll(".bay-face")) {
	face.addEventListener("click", () => face.setAttribute("aria-expanded", String(face.getAttribute("aria-expanded") !== "true")));
}

/* ------------------------------------------------------------------ circuit board parts */
const CELL = 4;
const TRACE = "#4b281b", TRACE_HI = "#6a3a22", PAD = "#a8652f", GOLD = "#d89a45", CHIP = "#0e0807", HOLE = "#2f1d16";

function rng(seed) {
	return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

/** Cells along a polyline whose segments are straight or 45 degrees. */
function walk(points) {
	const cells = [];
	for (let i = 1; i < points.length; i++) {
		let [x, y] = points[i - 1];
		const [tx, ty] = points[i];
		while (x !== tx || y !== ty) {
			cells.push([x, y]);
			x += Math.sign(tx - x);
			y += Math.sign(ty - y);
		}
	}
	cells.push(points.at(-1));
	return cells;
}

/** x positions (in cells) of the traces that run down both edges of the page, outermost first. */
function trunks(cols) {
	const left = cols > 200 ? [3, 7, 11] : [1, 3];
	return { left, right: left.map((x) => cols - 1 - x) };
}

/** Drawing helpers in board cells; `unit` is the number of canvas units per cell. */
function kit(g, unit) {
	const box = (x, y, w, h, colour) => { g.fillStyle = colour; g.fillRect(x * unit, y * unit, w * unit, h * unit); };
	return {
		box,
		holes(cols, rows) {
			for (let y = 6; y < rows; y += 12) for (let x = 6; x < cols; x += 12) box(x, y, 1, 1, HOLE);
		},
		trace(cells, colour = TRACE) {
			for (const [x, y] of cells) box(x, y, 1, 1, colour);
		},
		via(x, y) {
			box(x - 1, y - 1, 3, 3, PAD);
			box(x, y, 1, 1, CHIP);
		},
		chip(x, y) {                               // 14 x 14 square package, top-left at x, y
			for (let i = 1; i <= 11; i += 3) {
				box(x + i + 1, y - 2, 1, 2, GOLD); box(x + i + 1, y + 14, 1, 2, GOLD);
				box(x - 2, y + i + 1, 2, 1, GOLD); box(x + 14, y + i + 1, 2, 1, GOLD);
			}
			box(x, y, 14, 14, CHIP);
			box(x + 2, y + 2, 2, 2, "#3b2418");
			box(x, y, 14, 1, "#2e1a12");
		},
		capacitors(x, y, count = 3) {
			for (let i = 0; i < count; i++) {
				const cx = x + i * 8;
				box(cx + 1, y, 4, 6, "#5d3446"); box(cx, y + 1, 6, 4, "#5d3446");
				box(cx + 1, y + 1, 4, 4, "#c9bda9"); box(cx + 2, y + 1, 1, 4, "#6f655a"); box(cx + 1, y + 2, 4, 1, "#6f655a");
			}
		},
		resistors(x, y, count = 5) {
			for (let i = 0; i < count; i++) {
				const rx = x + i * 5;
				box(rx, y, 2, 1, GOLD); box(rx, y + 1, 2, 3, i % 2 ? "#2a1a14" : "#a84a22"); box(rx, y + 4, 2, 1, GOLD);
			}
		},
		screw(x, y) {
			box(x - 3, y - 2, 7, 5, PAD); box(x - 2, y - 3, 5, 7, PAD);
			box(x - 2, y - 2, 5, 5, "#c9bda9"); box(x - 1, y, 3, 1, "#4a4038"); box(x, y - 1, 1, 3, "#4a4038");
		},
	};
}

/** Amber signals running along every other route. */
function signals(g, routes, time, unit) {
	routes.forEach((cells, i) => {
		if (i % 2) return;
		const head = Math.floor(time * 0.028 + i * 53) % (cells.length + 90);
		for (let t = 0; t < 6; t++) {
			const cell = cells[head - t];
			if (!cell) continue;
			g.globalAlpha = 1 - t / 6;
			g.fillStyle = "#ffb65e";
			g.fillRect(cell[0] * unit, cell[1] * unit, unit, unit);
		}
	});
	g.globalAlpha = 1;
}

/** Position of an element in board cells, relative to a container's rect. */
function cellsOf(el, origin) {
	const r = el.getBoundingClientRect();
	return { x: (r.left - origin.left) / CELL, y: (r.top - origin.top) / CELL, w: r.width / CELL, h: r.height / CELL };
}

/* ------------------------------------------------------------------ About: the processor board */
const about = document.getElementById("about");
const board = about.querySelector(".board");
const still = document.createElement("canvas");  // the board without its moving signals
let routes = [], dpr = 1;

function layoutBoard() {
	const w = about.clientWidth, h = about.clientHeight;
	if (!w || !h) return;
	dpr = Math.min(2, window.devicePixelRatio || 1);
	for (const c of [board, still]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }

	const g = still.getContext("2d");
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	const k = kit(g, CELL);
	const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
	const origin = about.getBoundingClientRect();
	const rect = (selector) => cellsOf(about.querySelector(selector), origin);
	const down = trunks(cols);
	const label = (text, x, y, colour) => {
		g.font = '11px "Departure Mono", monospace';
		g.fillStyle = colour;
		g.textAlign = "center";
		g.textBaseline = "middle";
		g.fillText(text, x * CELL, y * CELL);
	};

	k.holes(cols, rows);

	// the processor the mascot stands on
	const feet = rect(".mascot canvas");
	const cpuW = Math.round(feet.w * 1.6), cpuH = 9;
	const cpuX = Math.round(feet.x + feet.w / 2 - cpuW / 2), cpuY = Math.round(feet.y + feet.h - 2);

	// buses leave both sides of the processor and run to the edges of the board
	routes = [];
	for (const side of [-1, 1]) {
		const startX = side < 0 ? cpuX : cpuX + cpuW;
		const edge = side < 0 ? -2 : cols + 2;
		for (let i = 0; i < 3; i++) {
			const y = cpuY + 1 + i * 3;
			const turn = startX + side * (14 + (2 - i) * 7);
			const rise = Math.max(0, Math.min(cpuY - 8 - (2 - i) * 5, Math.abs(edge - turn) - 4));
			const lift = i < 2 ? -rise : Math.min(18, rise);
			routes.push(walk([[startX, y], [turn, y], [turn + side * Math.abs(lift), y + lift], [edge, y + lift]]));
		}
	}

	// side margins get components, if there is room beside the text; their traces carry on down the page
	const core = rect(".logic-core"), copy = rect(".logic-copy");
	const margin = Math.floor(Math.max(core.x, copy.x)) - 4;
	const chips = [];
	for (const side of [0, 1]) {
		const dir = side ? 1 : -1;
		const xs = side ? down.right : down.left;
		if (margin > 40) {
			const mid = (side ? cols - margin : 0) + Math.round(margin / 2);
			const chipY = Math.round(rows * (side ? 0.56 : 0.64));
			chips.push([side, mid, chipY]);
			xs.forEach((x, i) => {
				const y = chipY + 3 + i * 4;
				const from = mid + dir * 7;
				const drop = from + dir * (2 + (2 - i) * 3);
				const foot = rows - 30 + i * 6;
				routes.push(walk([[from, y], [drop, y], [drop, foot], [drop + dir * 4, foot + 4], [x - dir * 6, foot + 4], [x, foot + 10], [x, rows - 1]]));
			});
		} else {
			xs.forEach((x, i) => routes.push(walk([[x, cpuY + 26 + i * 5], [x, rows - 1]])));
		}
	}

	const random = rng(2027);
	for (const cells of routes) {
		k.trace(cells);
		const [x, y] = cells[Math.floor(cells.length * (0.3 + random() * 0.4))];
		k.via(x, y);
	}

	for (const [side, mid, chipY] of chips) {
		k.chip(mid - 7, chipY);
		label(side ? "RAM" : "GPU", mid, chipY + 7.5, "#8d6146");
		k.capacitors(mid - 10, Math.round(rows * (side ? 0.2 : 0.36)));
		k.resistors(mid - 12, Math.round(rows * (side ? 0.4 : 0.14)));
	}

	// processor package
	for (let x = cpuX + 3; x < cpuX + cpuW - 2; x += 3) k.box(x, cpuY + cpuH, 1, 2, GOLD);
	k.box(cpuX, cpuY, cpuW, cpuH, CHIP);
	k.box(cpuX, cpuY, cpuW, 1, TRACE_HI);
	label("CBC-2027", cpuX + cpuW / 2, cpuY + cpuH / 2 + 0.5, "#e2a55c");

	if (cols > 200) for (const x of [18, cols - 19]) k.screw(x, 8);
	paintBoard(0);
}

function paintBoard(time) {
	const g = board.getContext("2d");
	g.setTransform(1, 0, 0, 1, 0, 0);
	g.clearRect(0, 0, board.width, board.height);
	g.drawImage(still, 0, 0);
	if (!time) return;
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	signals(g, routes, time, CELL);
}

/* ------------------------------------------------------------------ the rest of the board */
// One canvas pixel per cell, scaled up by CSS, so a board several screens tall stays tiny.
const machine = document.querySelector(".machine");
const traces = machine.querySelector(".traces");
const base = document.createElement("canvas");
let long = [];

function layoutMachine() {
	const w = machine.clientWidth, h = machine.clientHeight;
	if (!w || !h) return;
	const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
	for (const c of [traces, base]) { c.width = cols; c.height = rows; }
	traces.style.width = `${cols * CELL}px`;
	traces.style.height = `${rows * CELL}px`;
	const g = base.getContext("2d");
	const k = kit(g, 1);
	const origin = machine.getBoundingClientRect();
	const down = trunks(cols);
	const random = rng(4072027);
	const coloured = [];
	long = [];

	k.holes(cols, rows);

	// the traces that came down from About
	for (const side of [down.left, down.right]) for (const x of side) long.push(walk([[x, 0], [x, rows - 1]]));

	// between sections, a bus crosses from one edge to the other
	[...machine.querySelectorAll(":scope > section")].forEach((section, n) => {
		const y = Math.round(cellsOf(section, origin).y) + (n ? 3 : 2);
		const flip = n % 2;
		const from = flip ? down.right : down.left, to = flip ? down.left : down.right;
		const dir = flip ? -1 : 1;
		for (let i = 0; i < 2; i++) {
			const mid = Math.round(cols * (flip ? 0.62 : 0.38)) + dir * i * 3;
			const yy = y + i * 3;
			long.push(walk([[from.at(-1 - i), yy], [mid, yy], [mid + dir * 10, yy + 10], [to.at(-1 - i), yy + 10]]));
		}
	});

	// wires from the edge traces into each part
	machine.querySelectorAll('[data-wire="both"]').forEach((el) => {
		const r = cellsOf(el, origin);
		for (const side of [0, 1]) {
			const xs = side ? down.right : down.left;
			const end = side ? Math.floor(r.x + r.w) - 1 : Math.ceil(r.x) + 1;
			const dir = side ? -1 : 1;
			if ((end - xs.at(-1)) * dir < 3) continue;
			xs.slice(-2).forEach((x, i) => {
				const y = Math.round(r.y + r.h * 0.32) + i * 4;
				const bend = Math.min(6, Math.abs(end - x) - 2);
				long.push(walk([[x, y - bend], [x + dir * bend, y], [end, y]]));
			});
		}
	});
	const sockets = [...machine.querySelectorAll('[data-wire="under"]')];
	sockets.forEach((el, index) => {
		const socket = cellsOf(el.querySelector(".socket"), origin);
		const centre = Math.round(socket.x + socket.w / 2);
		const side = centre < cols / 2 - 2 ? 0 : centre > cols / 2 + 2 ? 1 : index % 2;
		const xs = side ? down.right : down.left;
		const fromEdge = side ? cols - centre : centre;
		const inner = fromEdge > cols * 0.25 ? 1 : 0;       // inner sockets pass underneath the outer ones
		const colour = el.style.getPropertyValue("--shell").trim();
		const bottom = Math.round(socket.y + socket.h);
		const dir = side ? 1 : -1;
		for (let i = 0; i < 2; i++) {
			const x = centre - dir * i * 3;
			const y = bottom + 3 + inner * 6 + i * 2;
			const cells = walk([[x, bottom - 2], [x, y - 2], [x + dir * 2, y], [xs.at(-1 - i), y]]);
			long.push(cells);
			coloured.push([cells, colour]);
		}
	});

	for (const cells of long) k.trace(cells);
	g.globalAlpha = 0.9;
	for (const [cells, colour] of coloured) k.trace(cells, colour);
	g.globalAlpha = 1;
	long.forEach((cells, i) => {
		const spacing = rng(407 + i * 7919);
		for (let at = 30 + Math.floor(spacing() * 150); at < cells.length; at += 200 + Math.floor(spacing() * 120)) k.via(...cells[at]);
	});

	// components in the margins, where the page is wide enough to have them
	const margin = Math.floor(cellsOf(machine.querySelector(".wide"), origin).x);
	const first = down.left.at(-1) + 5;
	if (margin - first >= 16) {
		for (let y = 90, n = 0; y < rows - 40; y += 70 + Math.floor(random() * 50), n++) {
			const x = n % 2 ? cols - margin + 2 : first;
			const part = Math.floor(random() * 3);
			if (part === 0) k.chip(x, y);
			else if (part === 1) k.capacitors(x, y, 2);
			else k.resistors(x, y, 3);
		}
	}
	paintMachine(0);
}

function paintMachine(time) {
	const g = traces.getContext("2d");
	g.clearRect(0, 0, traces.width, traces.height);
	g.drawImage(base, 0, 0);
	if (time) signals(g, long, time, 1);
}

/* ------------------------------------------------------------------ memory sticks and their sockets */
const carts = [...document.querySelectorAll(".cart")];
function paintCarts() {
	carts.forEach((cart, i) => {
		const colour = cart.style.getPropertyValue("--shell").trim();
		paintStick(cart.querySelector(".paint"), colour, 11 + i * 97);
		paintSocket(cart.querySelector(".socket-back"), cart.querySelector(".socket-front"), 31 + i * 53);
	});
}

/* ------------------------------------------------------------------ the laptop interior behind the team */
const team = document.getElementById("team");
function paintTeam() { paintLaptop(team.querySelector(".chassis"), team); }

/* ------------------------------------------------------------------ footer display */
const LETTERS = { C: "01110 10001 10000 10000 10000 10001 01110", B: "11110 10001 10001 11110 10001 10001 11110" };
function paintLed() {
	const canvas = document.querySelector(".led");
	const cols = 21, rows = 11, dot = 12;
	canvas.width = cols * dot;
	canvas.height = rows * dot;
	const g = canvas.getContext("2d");
	g.fillStyle = "#120806";
	g.fillRect(0, 0, canvas.width, canvas.height);
	const lit = new Set();
	[..."CBC"].forEach((letter, n) => LETTERS[letter].split(" ").forEach((row, y) => [...row].forEach((bit, x) => {
		if (bit === "1") lit.add(`${2 + n * 6 + x},${2 + y}`);
	})));
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const on = lit.has(`${x},${y}`);
			g.shadowColor = "#ff8a1f";
			g.shadowBlur = on ? 12 : 0;
			g.fillStyle = on ? "#ffb23e" : "#35180c";
			g.fillRect(x * dot + 2, y * dot + 2, dot - 4, dot - 4);
		}
	}
}

/* ------------------------------------------------------------------ run */
function layoutAll() { layoutBoard(); layoutMachine(); paintCarts(); paintTeam(); }
new ResizeObserver(layoutBoard).observe(about);
let relay = 0;                                   // redraw once a resize settles, not on every frame of a bay sliding open
new ResizeObserver(() => { clearTimeout(relay); relay = setTimeout(layoutMachine, 90); }).observe(machine);
new ResizeObserver(paintTeam).observe(team);
const stickWatcher = new ResizeObserver(paintCarts);
for (const cart of carts) stickWatcher.observe(cart.querySelector(".stick"));
layoutAll();
paintLed();
document.fonts.load('11px "Departure Mono"').then(layoutAll);
document.fonts.ready.then(layoutAll);

const onScreen = new Set();
const watcher = new IntersectionObserver((entries) => {
	for (const e of entries) e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target);
});
watcher.observe(about);
watcher.observe(machine);

let last = 0;
function tick(time) {
	requestAnimationFrame(tick);
	if (reducedMotion.matches || time - last < 50) return;
	last = time;
	// while the dive is running About is hidden behind it, so its board can rest
	if (onScreen.has(about) && getComputedStyle(about).opacity !== "0") {
		bob(Math.floor(time / 520) % 2);
		paintBoard(time);
		paintTrophy(time);
	}
	if (onScreen.has(machine)) paintMachine(time);
}
requestAnimationFrame(tick);
reducedMotion.addEventListener("change", () => {
	if (!reducedMotion.matches) return;
	bob(0);
	paintTrophy(0);
	paintBoard(0);
	paintMachine(0);
});

// Hero: the ↵ on the apply command also works from the keyboard while nothing else has focus.
const apply = document.querySelector(".apply");
window.addEventListener("keydown", (e) => {
	if (e.key !== "Enter" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
	if (document.activeElement === document.body && window.scrollY < 40) apply.open = true;
});
