const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync("studio-downloads.js", "utf8");
const name = "CueMinta-Studio-Windows-x64.zip";
const url = "https://github.com/dheeraj-6/cueminta/releases/download/v0.1.0/" + name;
const asset = { name, state: "uploaded", size: 2048, browser_download_url: url };
const publicRelease = { draft: false, prerelease: false, tag_name: "v0.1.0", assets: [asset] };
const tick = () => new Promise(resolve => setImmediate(resolve));
const response = (data) => ({ ok: true, json: async () => data });

function setup(responses) {
  const button = { disabled: true, removeAttribute(attr) { assert.equal(attr, "aria-disabled"); this.disabled = false; } };
  const status = { hidden: false };
  let retry;
  vm.runInNewContext(source, {
    document: { getElementById: id => id === "studio-download" ? button : status },
    fetch: async (url, options) => {
      assert.match(url, /dheeraj-6\/cueminta\/releases\/latest$/);
      assert.equal(options.credentials, "omit");
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    setTimeout(handler) { retry = handler; }
  });
  return { button, status, retry: () => retry() };
}

test("the direct ZIP link enables when the public asset appears", async () => {
  const page = setup([{ ok: false }, response(publicRelease)]);
  await tick();
  assert.equal(page.button.href, undefined);
  assert.equal(page.status.hidden, false);
  await page.retry();
  assert.equal(page.button.href, url);
  assert.equal(page.button.disabled, false);
  assert.equal(page.status.hidden, true);
});

test("drafts, prereleases, and unrelated URLs stay unavailable", async () => {
  const page = setup([
    response({ ...publicRelease, draft: true }),
    response({ ...publicRelease, prerelease: true }),
    response({ ...publicRelease, assets: [{ ...asset, browser_download_url: "https://example.org/binary.zip" }] }),
    response({ ...publicRelease, assets: [{ ...asset, name: "CueMinta-Studio-Setup-x64.exe" }] }),
    new Error("network")
  ]);
  await tick();
  assert.equal(page.button.href, undefined);
  for (let i = 0; i < 4; i++) {
    await page.retry();
    assert.equal(page.button.href, undefined);
    assert.equal(page.status.hidden, false);
  }
});
