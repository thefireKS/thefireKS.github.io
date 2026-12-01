"use strict";

const game = document.querySelector("#game");
const canvas = document.querySelector("#canvas");
const cover = document.querySelector("#cover");
const start = document.querySelector("#start");
const status = document.querySelector("#status");
const progress = document.querySelector("#progress");
const fullscreen = document.querySelector("#fullscreen");
let config;
let phase = "loading-config";

function fail(error) {
  console.error("BAM could not start:", error);
  phase = "error";
  cover.hidden = false;
  canvas.hidden = true;
  fullscreen.hidden = true;
  progress.hidden = true;
  status.textContent = "Не удалось загрузить игру. Обновите страницу или попробуйте позже.";
  start.hidden = false;
  start.disabled = false;
  start.textContent = "Попробовать ещё раз";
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
  start.hidden = true;
  progress.hidden = false;
  status.textContent = "Загружаем игру… 0%";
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
      status.textContent = `Загружаем игру… ${Math.round(value * 100)}%`;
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
    const response = await fetch("./build.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Build configuration: HTTP ${response.status}`);
    config = await response.json();
    for (const key of ["loaderUrl", "dataUrl", "frameworkUrl", "codeUrl"]) {
      if (typeof config[key] !== "string" || !config[key]) throw new Error(`Missing ${key}`);
    }
    phase = "ready";
    status.textContent = "Нажмите, чтобы включить звук и открыть игру на весь экран.";
    start.disabled = false;
  } catch (error) {
    fail(error);
  }
})();
