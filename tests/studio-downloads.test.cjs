const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync("studio-downloads.js", "utf8");
const installed = "CueMinta-Studio-Setup-x64.exe";
const portable = "CueMinta-Studio-Windows-x64.zip";
const base = "https://github.com/dheeraj-6/cueminta/releases/download/v0.1.0/";
const asset = name => ({ name, state: "uploaded", size: 2048, browser_download_url: base + name });
const release = assets => ({ draft: false, prerelease: false, tag_name: "v0.1.0", assets });
const result = (status, data) => ({ status, ok: status === 200, json: async () => data });
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(responses) {
  const elements = new Map();
  const timers = new Map();
  let nextTimer = 0;
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      open: false, hidden: false, attributes: {}, listeners: {},
      addEventListener(event, handler) { this.listeners[event] = handler; },
      showModal() { this.open = true; },
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) { delete this.attributes[name]; delete this[name]; }
    });
    return elements.get(id);
  };
  vm.runInNewContext(script, {
    document: { getElementById: element },
    AbortController,
    fetch: async (url, options) => {
      assert.match(url, /dheeraj-6\/cueminta\/releases\/latest$/);
      assert.equal(options.credentials, "omit");
      const response = responses.shift();
      if (response instanceof Error) throw response;
      return response;
    },
    setTimeout(handler) { const id = ++nextTimer; timers.set(id, handler); return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  const dialog = element("studio-download-dialog");
  return {
    open: () => element("studio-download").listeners.click(),
    close: () => { dialog.open = false; dialog.listeners.close(); },
    update: () => {
      const [id, handler] = timers.entries().next().value;
      timers.delete(id);
      return handler();
    },
    status: element("studio-download-status"),
    setupLink: element("studio-installer"),
    portableLink: element("studio-portable"),
    timers
  };
}

test("unpublished downloads become available when GitHub publishes the release", async () => {
  const page = setup([result(404), result(200, release([asset(installed), asset(portable)]))]);
  page.open();
  await tick();
  assert.equal(page.setupLink.href, undefined);
  assert.equal(page.portableLink.href, undefined);
  assert.equal(page.status.hidden, false);
  await page.update();
  assert.equal(page.setupLink.href, base + installed);
  assert.equal(page.portableLink.href, base + portable);
  assert.equal(page.status.hidden, true);
  assert.equal(page.timers.size, 0);
});

test("drafts and unrelated asset URLs do not enable download links", async () => {
  const page = setup([
    result(200, { ...release([asset(installed)]), draft: true }),
    result(200, release([asset(installed), { ...asset(portable), browser_download_url: "https://example.org/test.zip" }]))
  ]);
  page.open();
  await tick();
  assert.equal(page.setupLink.href, undefined);
  await page.update();
  assert.equal(page.setupLink.href, base + installed);
  assert.equal(page.portableLink.href, undefined);
  assert.equal(page.status.hidden, false);
  page.close();
  assert.equal(page.timers.size, 0);
});

test("failed connection keeps the options unavailable with a status message", async () => {
  const page = setup([new Error("network")]);
  page.open();
  await tick();
  assert.equal(page.setupLink.href, undefined);
  assert.equal(page.status.hidden, false);
  assert.match(page.status.textContent, /Could not check/);
  page.close();
  assert.equal(page.timers.size, 0);
});
