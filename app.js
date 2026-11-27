let player;
let playerReady = false;
let pendingVideoId = null;
let currentVideoId = "";
let currentVideoUrl = "";
let manualStart = null;
let timer = null;
const CLIPS_STORAGE_KEY = "cueminta-clips";
const legacyClips = localStorage.getItem("streamscribe-clips");
let clips = JSON.parse(localStorage.getItem(CLIPS_STORAGE_KEY) || legacyClips || "[]");
if (!localStorage.getItem(CLIPS_STORAGE_KEY) && legacyClips) {
  localStorage.setItem(CLIPS_STORAGE_KEY, legacyClips);
}

const $ = (selector) => document.querySelector(selector);
const workspace = $("#workspace");
const urlInput = $("#youtube-url");

window.onYouTubeIframeAPIReady = () => {
  if (pendingVideoId) createPlayer(pendingVideoId);
};

function extractVideoId(value) {
  try {
    const url = new URL(value.trim());
    if (url.hostname === "youtu.be") return url.pathname.slice(1).split("/")[0];
    if (url.hostname.includes("youtube.com")) {
      if (url.pathname.startsWith("/live/") || url.pathname.startsWith("/shorts/") || url.pathname.startsWith("/embed/")) return url.pathname.split("/")[2];
      return url.searchParams.get("v");
    }
  } catch (_) { return null; }
  return null;
}

function createPlayer(videoId) {
  player = new YT.Player("player", {
    videoId,
    playerVars: { autoplay: 0, rel: 0 },
    events: {
      onReady: () => {
        playerReady = true;
        workspace.hidden = false;
        $("#player-state").textContent = "Player ready";
        startClock();
        workspace.scrollIntoView({ behavior: "smooth", block: "center" });
      },
      onStateChange: (event) => {
        const labels = { "-1": "Not started", 0: "Ended", 1: "Playing", 2: "Paused", 3: "Buffering", 5: "Ready" };
        $("#player-state").textContent = labels[event.data] || "Ready";
      },
      onError: () => showError("This video could not be loaded. It may not allow embedding.")
    }
  });
}

function loadStream(reportInvalid = true) {
  const id = extractVideoId(urlInput.value);
  if (!id) {
    if (reportInvalid) showError("Please enter a valid YouTube video or livestream URL.");
    return false;
  }
  showError("");
  currentVideoId = id;
  currentVideoUrl = `https://www.youtube.com/watch?v=${id}`;
  pendingVideoId = id;
  manualStart = null;
  updateManualUI();
  if (playerReady) {
    player.loadVideoById(id);
    workspace.hidden = false;
    workspace.scrollIntoView({ behavior: "smooth", block: "center" });
  } else if (window.YT?.Player) createPlayer(id);
  return true;
}

$("#load-form").addEventListener("submit", (event) => {
  event.preventDefault();
  loadStream();
});

urlInput.addEventListener("paste", () => {
  // The input value updates immediately after the paste event completes.
  setTimeout(() => loadStream(false), 0);
});

function showError(message) { $("#url-error").textContent = message; }
function getTime() { return playerReady ? Math.max(0, Math.floor(player.getCurrentTime() || 0)) : 0; }
function formatTime(seconds) {
  seconds = Math.max(0, Math.floor(seconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((part) => String(part).padStart(2, "0")).join(":");
}
function startClock() {
  clearInterval(timer);
  timer = setInterval(() => { $("#current-time").textContent = formatTime(getTime()); }, 500);
}

document.querySelectorAll(".preset").forEach((button) => button.addEventListener("click", () => {
  if (!ensureReady()) return;
  const span = Number(button.dataset.minutes) * 60;
  const center = getTime();
  addClip(Math.max(0, center - span), center + span, `Moment at ${formatTime(center)}`, `±${button.dataset.minutes} min preset`);
}));

$("#clip-toggle").addEventListener("click", () => {
  if (!ensureReady()) return;
  if (manualStart === null) {
    manualStart = getTime();
    updateManualUI();
    toast(`Clip started at ${formatTime(manualStart)}`);
  } else {
    const end = getTime();
    if (end <= manualStart) return toast("Move the playhead forward before ending the clip.");
    addClip(manualStart, end, `Clip at ${formatTime(manualStart)}`, "Manual clip");
    manualStart = null;
    updateManualUI();
  }
});

$("#mark-now").addEventListener("click", () => {
  if (!ensureReady()) return;
  const now = getTime();
  addClip(now, null, `Timestamp at ${formatTime(now)}`, "Single timestamp");
});

function ensureReady() { if (!playerReady) { toast("Load a YouTube stream first."); return false; } return true; }
function updateManualUI() {
  const active = manualStart !== null;
  $("#clip-toggle").textContent = active ? "End clip" : "Start clip";
  $("#clip-toggle").classList.toggle("recording", active);
  $("#clip-dot").classList.toggle("recording", active);
  $("#manual-title").textContent = active ? `Started at ${formatTime(manualStart)}` : "Ready to capture";
  $("#manual-copy").textContent = active ? "Play or seek, then end the clip" : "Start at the current playhead";
}

function addClip(start, end, title, type) {
  clips.unshift({ id: crypto.randomUUID(), start, end, title, type, videoId: currentVideoId, videoUrl: currentVideoUrl, createdAt: new Date().toISOString() });
  saveAndRender();
  toast("Timestamp added");
}
function saveAndRender() { localStorage.setItem(CLIPS_STORAGE_KEY, JSON.stringify(clips)); renderClips(); }
function clipText(clip) { return clip.end === null ? `${formatTime(clip.start)} — ${clip.title}` : `${formatTime(clip.start)}–${formatTime(clip.end)} — ${clip.title}`; }
function clipUrl(clip) { return `https://youtu.be/${clip.videoId}?t=${clip.start}`; }

function renderClips() {
  const list = $("#clip-list");
  list.innerHTML = "";
  $("#empty-state").hidden = clips.length > 0;
  $("#count").textContent = `${clips.length} ${clips.length === 1 ? "clip" : "clips"}`;
  [$("#copy-all"), $("#download-csv"), $("#clear-all"), $("#email-list")].forEach((button) => button.disabled = !clips.length);
  clips.forEach((clip) => {
    const item = document.createElement("article");
    item.className = "clip-item";
    item.innerHTML = `<div class="clip-time">${formatTime(clip.start)}${clip.end === null ? "" : ` – ${formatTime(clip.end)}`}<small>${clip.type}</small></div><input class="clip-name" aria-label="Clip name" value="${escapeHtml(clip.title)}"><div class="item-actions"><button class="icon-button copy-one">Copy</button><button class="icon-button delete-one">Delete</button></div>`;
    item.querySelector(".clip-name").addEventListener("change", (e) => { clip.title = e.target.value.trim() || "Untitled moment"; saveAndRender(); });
    item.querySelector(".copy-one").addEventListener("click", () => copy(`${clipText(clip)}\n${clipUrl(clip)}`));
    item.querySelector(".delete-one").addEventListener("click", () => { clips = clips.filter((entry) => entry.id !== clip.id); saveAndRender(); });
    list.appendChild(item);
  });
}
function escapeHtml(value) { return value.replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]); }
async function copy(text) { await navigator.clipboard.writeText(text); toast("Copied to clipboard"); }
$("#copy-all").addEventListener("click", () => copy(clips.map((clip) => `${clipText(clip)}\n${clipUrl(clip)}`).join("\n\n")));
$("#clear-all").addEventListener("click", () => { if (confirm("Clear every saved timestamp?")) { clips = []; saveAndRender(); } });
$("#download-csv").addEventListener("click", () => {
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const rows = [["Title", "Start", "End", "Type", "YouTube URL"], ...clips.map((clip) => [clip.title, formatTime(clip.start), clip.end === null ? "" : formatTime(clip.end), clip.type, clipUrl(clip)])];
  const blob = new Blob([rows.map((row) => row.map(quote).join(",")).join("\n")], { type: "text/csv" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "cueminta-timestamps.csv"; link.click(); URL.revokeObjectURL(link.href);
});
function parseEmailAddresses(value) {
  return value.split(/[,;]/).map((address) => address.trim()).filter(Boolean);
}
function isValidEmailAddress(address) {
  const validator = document.createElement("input");
  validator.type = "email";
  validator.value = address;
  return validator.checkValidity();
}
$("#email-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const emailInput = $("#email-address");
  const error = $("#email-error");
  const recipients = parseEmailAddresses(emailInput.value);
  if (!clips.length) { error.textContent = "Add at least one timestamp first."; return; }
  if (!recipients.length) { error.textContent = "Enter at least one recipient email address."; emailInput.focus(); return; }
  if (recipients.some((address) => !isValidEmailAddress(address))) { error.textContent = "Check each email address and separate them with commas or semicolons."; emailInput.focus(); return; }
  error.textContent = "";
  const subject = "CueMinta YouTube timestamp log";
  const body = [
    "Here is the timestamp log:",
    "",
    ...clips.map((clip, index) => `${index + 1}. ${clipText(clip)}\n${clipUrl(clip)}`),
    "",
    `Prepared with CueMinta · ${clips.length} ${clips.length === 1 ? "entry" : "entries"}`
  ].join("\n");
  const mailtoRecipients = recipients.map(encodeURIComponent).join(",");
  window.location.href = `mailto:${mailtoRecipients}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
});
function toast(message) { const el = $("#toast"); el.textContent = message; el.classList.add("show"); setTimeout(() => el.classList.remove("show"), 1800); }
renderClips();
