"use strict";
const parentOrigin = "https://studio.cueminta.test";
let player, apiScript, requested, ready = false, failed = false, state = -1, generation = 0;

function report(type, details = {}) {
  parent.postMessage({ type, ...details }, parentOrigin);
}

function ensureApi() {
  if (apiScript) return;
  const script = document.createElement("script");
  script.src = "https://www.youtube.com/iframe_api";
  script.onerror = () => {
    script.remove();
    apiScript = null;
    failed = true;
    report("error", { code: "network", id: requested });
  };
  apiScript = script;
  document.head.append(script);
}

function currentPosition() {
  if (!ready || failed) return null;
  const id = player.getVideoData?.()?.video_id;
  const time = player.getCurrentTime();
  if (!id || id !== requested || !Number.isFinite(time)) return null;
  return { id, time, duration: player.getDuration(), state };
}

function load(id) {
  requested = id;
  failed = false;
  state = -1;
  if (!window.YT?.Player) {
    ensureApi();
    return;
  }
  const attempt = ++generation;
  ready = false;
  if (player) player.destroy();
  if (!document.getElementById("player")) {
    const mount = document.createElement("div");
    mount.id = "player";
    document.body.append(mount);
  }
  player = new YT.Player("player", {
    videoId: id,
    playerVars: { origin: location.origin, playsinline: 1, rel: 0 },
    events: {
      onReady() {
        if (attempt !== generation) return;
        ready = true;
        const position = currentPosition();
        if (position) report("ready", position);
      },
      onStateChange(event) {
        if (attempt !== generation) return;
        state = event.data;
        const position = currentPosition();
        if (position) report("state", position);
      },
      onError(event) {
        if (attempt !== generation) return;
        failed = true;
        report("error", { code: event.data, id: requested });
      }
    }
  });
}

window.onYouTubeIframeAPIReady = () => { if (requested) load(requested); };
window.addEventListener("message", event => {
  if (event.origin !== parentOrigin || event.source !== parent) return;
  const data = event.data;
  if (data?.type === "load" && /^[\w-]{11}$/.test(data.id)) {
    load(data.id);
    return;
  }
  const position = currentPosition();
  if (!position) return;
  if (data?.type === "seek" && Number.isFinite(data.time) && data.time >= 0) {
    player.seekTo(data.time, true);
    player.playVideo();
  }
  if (data?.type === "sample") report("sample", { request: data.request, ...position });
});
setInterval(() => {
  const position = currentPosition();
  if (position) report("position", position);
}, 400);
report("bridge");
