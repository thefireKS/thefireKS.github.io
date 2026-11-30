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
