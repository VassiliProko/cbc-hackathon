const journey = document.querySelector(".journey");
const stage = document.querySelector(".stage");
const artworkFrame = document.querySelector(".artwork-frame");
const artwork = document.querySelector(".artwork");
const terminal = document.querySelector(".terminal");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value) => Math.min(1, Math.max(0, value));
const ease = (value) => value * value * (3 - 2 * value);
const smoothRange = (value, start, end) => ease(clamp((value - start) / (end - start)));
let frame = 0;
let camera;

function measure() {
	const width = stage.clientWidth;
	const height = stage.clientHeight;
	const artworkLeft = artworkFrame.offsetLeft + (artworkFrame.clientWidth - artwork.clientWidth) / 2;
	const artworkTop = artworkFrame.offsetTop + (artworkFrame.clientHeight - artwork.clientHeight) / 2;
	const terminalWidth = terminal.clientWidth;
	const terminalHeight = terminal.clientHeight;

	// The CRT occupies the left side of the transparent terminal artwork.
	camera = {
		x: artworkLeft + terminal.offsetLeft + terminalWidth * .43 - width / 2,
		y: artworkTop + terminal.offsetTop + terminalHeight * .38 - height / 2,
		zoom: Math.max(width / (terminalWidth * .31), height / (terminalHeight * .19)) * 1.2,
		distance: Math.max(1, journey.offsetHeight - height),
	};
}

function render() {
	frame = 0;
	if (reducedMotion.matches) return;

	const progress = clamp(-journey.getBoundingClientRect().top / camera.distance);
	const move = smoothRange(progress, 0.035, 0.88);
	const aim = smoothRange(progress, 0.045, 0.7);
	const zoom = Math.pow(camera.zoom, move);
	const labels = 1 - smoothRange(progress, 0.015, 0.22);
	stage.style.setProperty("--zoom", zoom);
	stage.style.setProperty("--pan-x", `${-camera.x * aim * zoom}px`);
	stage.style.setProperty("--pan-y", `${-camera.y * aim * zoom}px`);
	stage.style.setProperty("--scene-labels", labels);
	stage.style.setProperty("--copy-rise", `${(labels - 1) * 18}px`);
	stage.style.setProperty("--screen-opacity", smoothRange(progress, 0.74, 0.92));
	stage.toggleAttribute("data-copy-hidden", labels === 0 && !stage.contains(document.activeElement));
}

function scheduleRender() {
	if (!frame && !reducedMotion.matches) frame = requestAnimationFrame(render);
}

function updateMotion() {
	document.documentElement.classList.toggle("scroll-ready", !reducedMotion.matches);
	if (reducedMotion.matches) {
		stage.removeAttribute("style");
		stage.removeAttribute("data-copy-hidden");
		return;
	}
	measure();
	scheduleRender();
}

window.addEventListener("scroll", scheduleRender, { passive: true });
window.addEventListener("resize", updateMotion);
reducedMotion.addEventListener("change", updateMotion);
updateMotion();
