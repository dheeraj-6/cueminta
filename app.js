let player;
let youtubeApiScript;
let playerReady = false;
let pendingVideoId = null;
let currentVideoId = "";
let currentVideoUrl = "";
let manualStart = null;
let timer = null;
const CLIPS_STORAGE_KEY = "cueminta-clips";
const legacyClips = localStorage.getItem("streamscribe-clips");
function readSavedClips() {
  try {
    const saved = JSON.parse(localStorage.getItem(CLIPS_STORAGE_KEY) || legacyClips || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch (_) { return []; }
}
let clips = readSavedClips();
const undoStack = [];

try {
  if (!localStorage.getItem(CLIPS_STORAGE_KEY) && legacyClips) localStorage.setItem(CLIPS_STORAGE_KEY, legacyClips);
} catch (_) { /* The app still works when private browsing blocks storage. */ }

const $ = (selector) => document.querySelector(selector);
const workspace = $("#workspace");
const urlInput = $("#youtube-url");

window.onYouTubeIframeAPIReady = () => {
  if (pendingVideoId) createPlayer(pendingVideoId);
};

function loadYouTubeApi() {
  if (youtubeApiScript) return;
  youtubeApiScript = document.createElement("script");
  youtubeApiScript.src = "https://www.youtube.com/iframe_api";
  youtubeApiScript.addEventListener("error", () => {
    youtubeApiScript.remove();
    youtubeApiScript = null;
    showError("Could not connect to the YouTube player. Try loading the stream again.");
  }, { once: true });
  document.head.appendChild(youtubeApiScript);
}

function extractVideoId(value) {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return url.pathname.slice(1).split("/")[0];
    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      if (["/live/", "/shorts/", "/embed/"].some((path) => url.pathname.startsWith(path))) return url.pathname.split("/")[2];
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

function updateLiveChat(videoId) {
  const chat = $("#live-chat");
  const streamUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const chatUrl = new URL("https://www.youtube.com/live_chat");
  chatUrl.searchParams.set("v", videoId);
  chatUrl.searchParams.set("embed_domain", window.location.hostname);
  chatUrl.searchParams.set("dark_theme", "1");
  chat.src = chatUrl.toString();
  $("#open-live-chat").href = streamUrl;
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
  updateLiveChat(id);
  pendingVideoId = id;
  manualStart = null;
  updateManualUI();
  if (playerReady) {
    player.loadVideoById(id);
    workspace.hidden = false;
    workspace.scrollIntoView({ behavior: "smooth", block: "center" });
  } else if (window.YT?.Player) createPlayer(id);
  else loadYouTubeApi();
  return true;
}

$("#load-form").addEventListener("submit", (event) => {
  event.preventDefault();
  loadStream();
});

urlInput.addEventListener("paste", () => setTimeout(() => loadStream(false), 0));

function showError(message) { $("#url-error").textContent = message; }
function getTime() { return playerReady ? Math.max(0, Math.floor(player.getCurrentTime() || 0)) : 0; }
function formatTime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((part) => String(part).padStart(2, "0")).join(":");
}
function parseTime(value) {
  const text = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(text)) return Math.max(0, Math.floor(Number(text)));
  const parts = text.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part) || part < 0) || parts.length < 2 || parts.length > 3) return null;
  if (parts[parts.length - 1] >= 60 || (parts.length === 3 && parts[1] >= 60)) return null;
  if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
  return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
}
function startClock() {
  clearInterval(timer);
  timer = setInterval(() => { $("#current-time").textContent = formatTime(getTime()); }, 500);
}

document.querySelectorAll(".quick-range").forEach((button) => button.addEventListener("click", () => {
  if (!ensureReady()) return;
  const span = Number(button.dataset.minutes) * 60;
  const center = getTime();
  addClip(Math.max(0, center - span), center + span, `Moment at ${formatTime(center)}`, `±${button.dataset.minutes} min preset`);
}));

$("#add-custom").addEventListener("click", () => {
  if (!ensureReady()) return;
  const before = Number($("#custom-before").value);
  const after = Number($("#custom-after").value);
  if (!Number.isFinite(before) || !Number.isFinite(after) || before < 0 || after < 0 || before > 120 || after > 120 || before + after <= 0) return toast("Enter a range from 0 to 120 minutes.");
  const center = getTime();
  addClip(Math.max(0, center - before * 60), center + after * 60, `Moment at ${formatTime(center)}`, `${before} min before · ${after} min after`);
});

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

function ensureReady() {
  if (!playerReady) { toast("Load a YouTube stream first."); return false; }
  return true;
}
function updateManualUI() {
  const active = manualStart !== null;
  $("#manual-title").textContent = active ? "End recording" : "Start recording";
  $("#clip-toggle").classList.toggle("recording", active);
  $("#clip-dot").classList.toggle("recording", active);
  $("#manual-copy").textContent = active ? `Recording started at ${formatTime(manualStart)}. Play or seek, then end the recording.` : "Start recording at the current playhead";
}

function cloneClips(value = clips) { return JSON.parse(JSON.stringify(value)); }
function recordUndo() {
  undoStack.push(cloneClips());
  if (undoStack.length > 30) undoStack.shift();
}
function uniqueId() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function isDuplicate(start, end, videoId, excludeId = null, collection = clips) {
  return collection.some((clip) => {
    if (clip.id === excludeId || (videoId && clip.videoId && clip.videoId !== videoId)) return false;
    const sameStart = Math.abs(Number(clip.start) - Number(start)) <= 2;
    const sameEnd = (clip.end === null && end === null) || (clip.end !== null && end !== null && Math.abs(Number(clip.end) - Number(end)) <= 2);
    return sameStart && sameEnd;
  });
}
function addClip(start, end, title, type) {
  start = Math.max(0, Math.floor(start));
  end = end === null ? null : Math.max(start, Math.floor(end));
  if (end !== null && end <= start) return toast("The clip needs some time after its start.");
  if (isDuplicate(start, end, currentVideoId)) return toast("That timestamp is already in your log.");
  recordUndo();
  clips.unshift({ id: uniqueId(), start, end, title, type, videoId: currentVideoId, videoUrl: currentVideoUrl, createdAt: new Date().toISOString() });
  saveAndRender();
  toast("Timestamp added");
}
function saveAndRender() {
  try { localStorage.setItem(CLIPS_STORAGE_KEY, JSON.stringify(clips)); }
  catch (_) { toast("Browser storage is full. Download a backup before adding more."); }
  renderClips();
}
function clipText(clip) {
  const range = clip.end === null ? formatTime(clip.start) : `${formatTime(clip.start)}–${formatTime(clip.end)}`;
  return `${range} — ${clip.title}`;
}
function clipUrl(clip) {
  if (clip.videoId) return `https://youtu.be/${clip.videoId}?t=${Math.floor(clip.start)}`;
  return clip.videoUrl || "";
}

function renderClips() {
  const list = $("#clip-list");
  list.innerHTML = "";
  $("#empty-state").hidden = clips.length > 0;
  $("#count").textContent = `${clips.length} ${clips.length === 1 ? "clip" : "clips"}`;
  ["#copy-all", "#share-all", "#whatsapp", "#download-file", "#clear-all", "#email-list"].forEach((selector) => { $(selector).disabled = !clips.length; });
  $("#undo").disabled = !undoStack.length;

  clips.forEach((clip) => {
    const item = document.createElement("article");
    item.className = "clip-item";
    item.innerHTML = `
      <div class="clip-time">${formatTime(clip.start)}${clip.end === null ? "" : ` – ${formatTime(clip.end)}`}<small>${escapeHtml(clip.type || "Imported timestamp")}</small></div>
      <label class="name-field"><span>Timestamp name</span><input class="clip-name" value="${escapeHtml(clip.title || "Untitled moment")}" /></label>
      <div class="item-actions"><button class="icon-button edit-one">Edit time</button><button class="icon-button copy-one">Copy</button><button class="icon-button delete-one">Delete</button></div>
      <div class="time-editor" hidden>
        <label>Start time<input class="start-time" inputmode="numeric" value="${formatTime(clip.start)}" /></label>
        <label>End time<input class="end-time" inputmode="numeric" placeholder="Single timestamp" value="${clip.end === null ? "" : formatTime(clip.end)}" /></label>
        <button class="secondary save-time">Save time</button><button class="secondary cancel-time">Cancel</button>
      </div>`;

    item.querySelector(".clip-name").addEventListener("change", (event) => {
      const nextTitle = event.target.value.trim() || "Untitled moment";
      if (nextTitle === clip.title) return;
      recordUndo();
      clip.title = nextTitle;
      saveAndRender();
    });
    const editor = item.querySelector(".time-editor");
    item.querySelector(".edit-one").addEventListener("click", () => { editor.hidden = !editor.hidden; });
    item.querySelector(".cancel-time").addEventListener("click", () => { editor.hidden = true; });
    item.querySelector(".save-time").addEventListener("click", () => {
      const start = parseTime(item.querySelector(".start-time").value);
      const endText = item.querySelector(".end-time").value.trim();
      const end = endText ? parseTime(endText) : null;
      if (start === null || (endText && end === null)) return toast("Use HH:MM:SS for timestamp edits.");
      if (end !== null && end <= start) return toast("End time must be after start time.");
      if (isDuplicate(start, end, clip.videoId, clip.id)) return toast("That timestamp is already in your log.");
      recordUndo();
      clip.start = start;
      clip.end = end;
      saveAndRender();
      toast("Timestamp updated");
    });
    item.querySelector(".copy-one").addEventListener("click", () => copy([clipText(clip), clipUrl(clip)].filter(Boolean).join("\n")));
    item.querySelector(".delete-one").addEventListener("click", () => {
      recordUndo();
      clips = clips.filter((entry) => entry.id !== clip.id);
      saveAndRender();
      toast("Timestamp deleted");
    });
    list.appendChild(item);
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}
async function copy(text) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(text);
    toast("Copied to clipboard");
  } catch (_) {
    const fallback = document.createElement("textarea");
    fallback.value = text;
    fallback.setAttribute("readonly", "");
    fallback.style.position = "fixed";
    fallback.style.opacity = "0";
    document.body.appendChild(fallback);
    fallback.select();
    const copied = document.execCommand("copy");
    fallback.remove();
    toast(copied ? "Copied to clipboard" : "Select and copy the timestamp text manually.");
  }
}

function csvQuote(value) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }
function formattedLog(format = $("#export-format").value) {
  if (format === "json") return JSON.stringify({ app: "CueMinta", version: 1, exportedAt: new Date().toISOString(), clips }, null, 2);
  if (format === "csv") {
    const rows = [["Name", "Start", "End", "Type", "YouTube URL", "Video ID"], ...clips.map((clip) => [clip.title, formatTime(clip.start), clip.end === null ? "" : formatTime(clip.end), clip.type, clipUrl(clip), clip.videoId])];
    return rows.map((row) => row.map(csvQuote).join(",")).join("\n");
  }
  if (format === "markdown") {
    return ["# CueMinta timestamp log", "", ...clips.flatMap((clip, index) => [`${index + 1}. **${clip.title}** — ${clip.end === null ? formatTime(clip.start) : `${formatTime(clip.start)}–${formatTime(clip.end)}`}`, clipUrl(clip) ? `   ${clipUrl(clip)}` : ""])].filter(Boolean).join("\n");
  }
  return ["CueMinta timestamp log", "", ...clips.flatMap((clip, index) => [`${index + 1}. ${clipText(clip)}`, clipUrl(clip)])].filter(Boolean).join("\n");
}

$("#copy-all").addEventListener("click", () => copy(formattedLog()));
$("#share-all").addEventListener("click", async () => {
  const text = formattedLog();
  if (navigator.share) {
    try { await navigator.share({ title: "CueMinta timestamp log", text }); }
    catch (error) { if (error.name !== "AbortError") copy(text); }
  } else copy(text);
});
$("#whatsapp").addEventListener("click", () => {
  const opened = window.open(`https://wa.me/?text=${encodeURIComponent(formattedLog())}`, "_blank", "noopener,noreferrer");
  if (!opened) toast("Allow pop-ups to open WhatsApp.");
});
$("#download-file").addEventListener("click", () => {
  const format = $("#export-format").value;
  const config = { text: ["txt", "text/plain"], markdown: ["md", "text/markdown"], csv: ["csv", "text/csv"], json: ["json", "application/json"] }[format];
  const blob = new Blob([formattedLog(format)], { type: `${config[1]};charset=utf-8` });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `cueminta-timestamps.${config[0]}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
$("#clear-all").addEventListener("click", () => {
  if (!confirm("Clear every saved timestamp?")) return;
  recordUndo();
  clips = [];
  saveAndRender();
  toast("Timestamp log cleared");
});
$("#undo").addEventListener("click", () => {
  if (!undoStack.length) return;
  clips = undoStack.pop();
  saveAndRender();
  toast("Last change undone");
});

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') { field += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(field); field = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field); if (row.some((value) => value.trim())) rows.push(row); row = []; field = "";
    } else field += char;
  }
  row.push(field); if (row.some((value) => value.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows.shift().map((header) => header.replace(/^\uFEFF/, "").trim().toLowerCase());
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] || ""])));
}
function normalizeImportedClip(value) {
  const start = parseTime(value.start);
  const end = String(value.end ?? "").trim() ? parseTime(value.end) : null;
  if (start === null || (end !== null && end <= start)) return null;
  const videoUrl = value.videoUrl || value["youtube url"] || "";
  const videoId = value.videoId || value["video id"] || extractVideoId(videoUrl) || "";
  return {
    id: uniqueId(), start, end,
    title: String(value.title || value.name || "Imported timestamp").trim() || "Imported timestamp",
    type: String(value.type || "Imported timestamp"), videoId, videoUrl,
    createdAt: value.createdAt || new Date().toISOString()
  };
}
$("#import-file").addEventListener("click", () => $("#file-input").click());
$("#file-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("File is too large");
    const text = await file.text();
    const raw = file.name.toLowerCase().endsWith(".json") ? JSON.parse(text) : parseCsv(text);
    const entries = Array.isArray(raw) ? raw : raw.clips;
    if (!Array.isArray(entries)) throw new Error("No timestamp list found");
    const imported = [];
    entries.forEach((entry) => {
      const clip = normalizeImportedClip(entry);
      if (clip && !isDuplicate(clip.start, clip.end, clip.videoId, null, [...clips, ...imported])) imported.push(clip);
    });
    if (!imported.length) return toast("No new valid timestamps found in that file.");
    recordUndo();
    clips = [...imported, ...clips];
    saveAndRender();
    toast(`${imported.length} ${imported.length === 1 ? "timestamp" : "timestamps"} imported`);
  } catch (_) { toast("Import a CueMinta JSON backup or CSV file."); }
});

function parseEmailAddresses(value) { return value.split(/[,;]/).map((address) => address.trim()).filter(Boolean); }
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
  const body = `${formattedLog("text")}\n\nPrepared with CueMinta`;
  const mailtoRecipients = recipients.map(encodeURIComponent).join(",");
  window.location.href = `mailto:${mailtoRecipients}?subject=${encodeURIComponent("CueMinta YouTube timestamp log")}&body=${encodeURIComponent(body)}`;
});

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  setTimeout(() => element.classList.remove("show"), 2200);
}

renderClips();
