const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.dataset = {};
    this.files = [];
    this.listeners = {};
    this.children = new Map();
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  click() { return this.listeners.click?.({ target: this, preventDefault() {} }); }
  querySelector(selector) {
    if (!this.children.has(selector)) this.children.set(selector, new FakeElement(selector));
    return this.children.get(selector);
  }
  appendChild() {}
  remove() {}
  focus() {}
  select() {}
  setAttribute() {}
  scrollIntoView() {}
  reportValidity() {}
  checkValidity() { return this.type !== "email" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.value); }
}

const elements = new Map();
const element = (id) => {
  if (!elements.has(id)) elements.set(id, new FakeElement(id));
  return elements.get(id);
};
const presets = [1, 3, 5].map((minutes) => {
  const button = new FakeElement(`preset-${minutes}`);
  button.dataset.minutes = String(minutes);
  return button;
});
const storage = new Map();
const playerScripts = [];
const context = vm.createContext({
  console,
  URL,
  Blob,
  crypto: require("node:crypto").webcrypto,
  confirm: () => true,
  setTimeout: (callback) => { callback(); return 1; },
  clearTimeout() {},
  setInterval: () => 1,
  clearInterval() {},
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key)
  },
  navigator: { clipboard: { writeText: async () => {} } },
  document: {
    querySelector: (selector) => element(selector.replace(/^#/, "")),
    querySelectorAll: (selector) => selector === ".preset" ? presets : [],
    createElement: (tag) => { const created = new FakeElement(tag); created.type = tag; return created; },
    head: { appendChild(script) { playerScripts.push(script); } },
    body: { appendChild() {} },
    execCommand: () => true
  }
});
context.window = context;
context.location = { hostname: "dheeraj-6.github.io" };
context.window.open = () => ({});
context.URL.createObjectURL = () => "blob:test";
context.URL.revokeObjectURL = () => {};

const source = fs.readFileSync("app.js", "utf8");
new vm.Script(source, { filename: "app.js" }).runInContext(context);
const run = (expression) => vm.runInContext(expression, context);

assert.equal(run('parseTime("01:02:03")'), 3723);
assert.equal(run('parseTime("02:30")'), 150);
assert.equal(run('parseTime("00:61")'), null);
assert.equal(run('parseTime("bad")'), null);
assert.equal(run('extractVideoId("https://youtu.be/abc123")'), "abc123");
assert.equal(run('extractVideoId("https://notyoutube.com/watch?v=bad")'), null);

assert.equal(playerScripts.length, 0, "The player script must wait for a link");
element("youtube-url").value = "not a valid URL";
assert.equal(run("loadStream()"), false);
assert.equal(playerScripts.length, 0);
element("youtube-url").value = "https://youtu.be/firstVideo";
assert.equal(run("loadStream()"), true);
element("youtube-url").value = "https://youtu.be/secondVideo";
assert.equal(run("loadStream()"), true);
assert.equal(playerScripts.length, 1, "Concurrent loads must share the script");
assert.equal(playerScripts[0].src, "https://www.youtube.com/iframe_api");
playerScripts[0].listeners.error();
assert.match(element("url-error").textContent, /Try loading/);
assert.equal(run("loadStream()"), true);
assert.equal(playerScripts.length, 2, "The user can retry a failed script load");
let loadedVideo;
context.YT = { Player: function (_target, options) { loadedVideo = options.videoId; } };
context.onYouTubeIframeAPIReady();
assert.equal(loadedVideo, "secondVideo");

run('clips=[]; undoStack.length=0; currentVideoId="video-a"; currentVideoUrl="https://www.youtube.com/watch?v=video-a"');
run('addClip(60, 120, "Opening", "Test")');
assert.equal(run("clips.length"), 1);
run('addClip(61, 121, "Duplicate", "Test")');
assert.equal(run("clips.length"), 1, "near-identical duplicate should be blocked");
assert.equal(run('JSON.parse(localStorage.getItem(CLIPS_STORAGE_KEY)).length'), 1, "clips should persist locally");

assert.match(run('formattedLog("text")'), /Opening/);
assert.match(run('formattedLog("markdown")'), /\*\*Opening\*\*/);
assert.match(run('formattedLog("csv")'), /YouTube URL/);
assert.equal(run('JSON.parse(formattedLog("json")).app'), "CueMinta");
assert.equal(run('parseCsv(formattedLog("csv")).length'), 1);

run('clips = undoStack.pop(); saveAndRender()');
assert.equal(run("clips.length"), 0, "undo snapshot should restore the previous log");

element("custom-before").value = "1.5";
element("custom-after").value = "2";
run('playerReady=true; player={getCurrentTime:()=>600}; currentVideoId="video-a"');
element("add-custom").click();
assert.deepEqual(JSON.parse(run('JSON.stringify([clips[0].start, clips[0].end])')), [510, 720]);

const html = fs.readFileSync("index.html", "utf8");
const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((match) => match[1]));
const selectors = [...source.matchAll(/\$\("#([^"]+)"\)/g)].map((match) => match[1]);
assert.deepEqual(selectors.filter((id) => id !== "player" && !ids.has(id)), [], "every JS ID selector should exist in index.html");

console.log("CueMinta tests passed: parsing, URL validation, duplicate protection, persistence, undo, custom ranges, exports, CSV import, and DOM references.");
