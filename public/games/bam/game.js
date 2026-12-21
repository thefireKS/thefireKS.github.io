"use strict";

const page = document.querySelector("#bam");
const languages = page.querySelectorAll(".languages button");
const translations = page.querySelectorAll("[data-en]");
const shots = [...page.querySelectorAll(".shots img")];
for (const node of translations) node.dataset.ru = node.textContent;
for (const shot of shots) shot.dataset.altRu = shot.alt;

function setLanguage(lang) {
  page.lang = lang;
  for (const button of languages) button.setAttribute("aria-pressed", String(button.lang === lang));
  for (const node of translations) node.textContent = node.dataset[lang];
  for (const shot of shots) shot.alt = lang === "en" ? shot.dataset.altEn : shot.dataset.altRu;
}

for (const button of languages) {
  button.addEventListener("click", () => {
    setLanguage(button.lang);
    try { localStorage.setItem("bam-language", button.lang); } catch { /* Storage is optional. */ }
  });
}
let preferred;
try { preferred = localStorage.getItem("bam-language"); } catch { /* Use the browser language. */ }
setLanguage((preferred || navigator.language).startsWith("ru") ? "ru" : "en");

// Measure the actual slide spacing so swipes, keyboard focus and the buttons
// all use the same snap positions at every breakpoint.
const strip = document.querySelector("#shots");
const range = document.querySelector("#range");
function carouselState() {
  const step = strip.children[1].offsetLeft - strip.children[0].offsetLeft;
  const last = Math.round((strip.scrollWidth - strip.clientWidth) / step);
  const first = Math.max(0, Math.min(last, Math.round(strip.scrollLeft / step)));
  return { first, last, step };
}
function updateRange() {
  const { first, last } = carouselState();
  const end = first + shots.length - last;
  range.textContent = `${first + 1}${end === first + 1 ? "" : "–" + end} / ${shots.length}`;
}
function slide(direction) {
  const { first, last, step } = carouselState();
  const index = (first + direction + last + 1) % (last + 1);
  strip.scrollTo({ left: index * step, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}
document.querySelector("#back").addEventListener("click", () => slide(-1));
document.querySelector("#forward").addEventListener("click", () => slide(1));
strip.addEventListener("scroll", updateRange);
new ResizeObserver(updateRange).observe(strip);

const gallery = document.querySelector("#gallery");
const photo = document.querySelector("#photo");
const zoom = document.querySelector("#zoom");
const viewport = gallery.querySelector(".viewport");
zoom.addEventListener("click", (event) => {
  const enlarge = zoom.getAttribute("aria-pressed") !== "true";
  const x = event.detail ? event.offsetX / photo.width : 0.5;
  const y = event.detail ? event.offsetY / photo.height : 0.5;
  zoom.setAttribute("aria-pressed", String(enlarge));
  if (enlarge) {
    viewport.scrollTo(photo.width * x - viewport.clientWidth / 2, photo.height * y - viewport.clientHeight / 2);
  }
});
let current = 0;
function showShot(index) {
  zoom.setAttribute("aria-pressed", "false");
  current = (index + shots.length) % shots.length;
  const shot = shots[current];
  photo.src = shot.src;
  photo.alt = shot.alt;
  document.querySelector("#caption").textContent = `${current + 1} / ${shots.length} · ${shot.alt}`;
}
shots.forEach((shot, index) => {
  shot.parentElement.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showShot(index);
    gallery.showModal();
  });
});
document.querySelector("#prev").addEventListener("click", () => showShot(current - 1));
document.querySelector("#next").addEventListener("click", () => showShot(current + 1));
document.querySelector("#close").addEventListener("click", () => gallery.close());
gallery.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") showShot(current - 1);
  if (event.key === "ArrowRight") showShot(current + 1);
});
gallery.addEventListener("click", (event) => {
  if (event.target === gallery) gallery.close();
});

const player = document.querySelector("#player");
player.addEventListener("cancel", (event) => event.preventDefault());
const game = document.querySelector("#game");
const canvas = document.querySelector("#canvas");
const cover = document.querySelector("#cover");
const start = document.querySelector("#start");
const loadingStatus = document.querySelector("#status");
const progress = document.querySelector("#progress");
const fullscreen = document.querySelector("#fullscreen");
let config;
let phase = "loading-config";

function fail(error) {
  console.error("BAM could not start:", error);
  phase = "error";
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  player.close();
  document.querySelector("#error").hidden = false;
  start.disabled = false;
  start.querySelector("span").dataset.ru = "Попробовать ещё раз";
  start.querySelector("span").dataset.en = "Try again";
  setLanguage(page.lang);
}

function syncFullscreenButton() {
  fullscreen.hidden = phase !== "playing" || Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function enterFullscreen() {
  // Request inside the real click handler, before any asynchronous loading.
  const request = game.requestFullscreen || game.webkitRequestFullscreen;
  if (!request) return;
  try {
    Promise.resolve(request.call(game)).catch(() => {
      // A refused fullscreen request must not prevent playing in the page.
      syncFullscreenButton();
    });
  } catch (error) {
    console.info("Fullscreen is unavailable:", error);
  }
}

// Unity's Application.OpenURL uses this window.open signature. In Arc, opening
// the new tab while fullscreen is still unwinding can leave the canvas black.
const openWindow = window.open.bind(window);
const externalLink = document.querySelector("#external-link");
const externalUrl = document.querySelector("#external-url");
let openingExternalLink = false;

function showExternalLink(url, error) {
  console.info("Open the external page manually:", error);
  externalUrl.href = url;
  externalLink.hidden = false;
  externalUrl.focus();
}

async function openAfterFullscreen(url) {
  openingExternalLink = true;
  let exitTimeout;
  try {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (!exit) throw new Error("Fullscreen exit is unavailable");
    await Promise.race([
      Promise.resolve(exit.call(document)),
      new Promise((_, reject) => {
        exitTimeout = setTimeout(() => reject(new Error("Fullscreen exit timed out")), 2000);
      }),
    ]);
    clearTimeout(exitTimeout);
    // Let Unity render the new canvas size while the game tab still has focus.
    await new Promise((resolve) => {
      const fallback = setTimeout(resolve, 200);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        clearTimeout(fallback);
        resolve();
      }));
    });
    const opened = openWindow(url, "_blank", "");
    if (!opened) throw new Error("The browser blocked the new tab");
    opened.opener = null;
  } catch (error) {
    showExternalLink(url, error);
  } finally {
    clearTimeout(exitTimeout);
    openingExternalLink = false;
    syncFullscreenButton();
  }
}

window.open = function(url, target, features) {
  const activeFullscreen = document.fullscreenElement || document.webkitFullscreenElement;
  if (phase !== "playing" || !activeFullscreen || !game.contains(activeFullscreen)
      || target !== "_blank" || features !== "") {
    return openWindow(...arguments);
  }
  let destination;
  try { destination = new URL(url, document.baseURI); }
  catch { return openWindow(...arguments); }
  if (!["http:", "https:"].includes(destination.protocol)) return openWindow(...arguments);
  if (!openingExternalLink) void openAfterFullscreen(destination.href);
  return null; // Unity does not use the return value of Application.OpenURL.
};

document.querySelector("#external-close").addEventListener("click", () => {
  externalLink.hidden = true;
  canvas.focus();
});
externalUrl.addEventListener("click", () => { externalLink.hidden = true; canvas.focus(); });

async function loadLoader(url) {
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(() => reject(new Error("Unity loader timed out")), 45000);
    script.src = url;
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); reject(new Error("Unity loader failed")); };
    document.body.append(script);
  });
}

start.addEventListener("click", async () => {
  if (phase === "error") { window.location.reload(); return; }
  if (phase !== "ready") return;
  phase = "starting";
  player.showModal();
  // This same-page interaction also allows Unity's Web Audio to play menu music.
  enterFullscreen();
  canvas.hidden = false;
  try {
    await loadLoader(config.loaderUrl);
    await createUnityInstance(canvas, {
      ...config,
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      showBanner(message, type) {
        if (type === "error") fail(new Error(message));
        else console.info(message);
      },
    }, (value) => {
      if (phase === "error") return;
      progress.value = value;
      loadingStatus.textContent = `${Math.round(value * 100)}%`;
    });
    if (phase === "error") return;
    phase = "playing";
    cover.hidden = true;
    canvas.focus();
    syncFullscreenButton();
  } catch (error) {
    fail(error);
  }
});

fullscreen.addEventListener("click", () => { enterFullscreen(); canvas.focus(); });
document.addEventListener("fullscreenchange", syncFullscreenButton);
document.addEventListener("webkitfullscreenchange", syncFullscreenButton);
canvas.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
});

(async () => {
  try {
    const response = await fetch("/games/bam/build.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Build configuration: HTTP ${response.status}`);
    config = await response.json();
    for (const key of ["loaderUrl", "dataUrl", "frameworkUrl", "codeUrl", "streamingAssetsUrl"]) {
      if (typeof config[key] !== "string" || !config[key]) throw new Error(`Missing ${key}`);
      config[key] = new URL(config[key], response.url).href;
    }
    phase = "ready";
    start.disabled = false;
  } catch (error) {
    fail(error);
  }
})();
