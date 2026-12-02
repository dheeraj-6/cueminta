const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync("studio-downloads.js", "utf8");
const releases = "https://github.com/dheeraj-6/cueminta/releases";
const zip = { name: "CueMinta-Studio-Windows-x64.zip", size: 2097152, state: "uploaded" };
const sums = { name: "SHA256SUMS.txt", size: 128, state: "uploaded" };
for (const asset of [zip, sums]) asset.browser_download_url = releases + "/download/v0.1.0/" + asset.name;
const publicRelease = { draft: false, prerelease: false, tag_name: "v0.1.0", assets: [zip, sums] };
const response = data => ({ ok: true, json: async () => data });

async function setup(reply) {
  const button = { disabled: true, removeAttribute(attr) { assert.equal(attr, "aria-disabled"); this.disabled = false; } };
  const fields = Object.fromEntries(["status", "details", "meta", "notes", "checksum"].map(id => [id, {}]));
  fields.status.hidden = false;
  fields.details.hidden = fields.checksum.hidden = true;
  const ids = {
    "studio-download": button, "studio-download-status": fields.status, "studio-release-details": fields.details,
    "studio-release-meta": fields.meta, "studio-release-notes": fields.notes, "studio-release-checksum": fields.checksum
  };
  let checks = 0;
  vm.runInNewContext(source, {
    document: { getElementById: id => ids[id] },
    fetch: async (url, options) => {
      checks++;
      assert.match(url, /dheeraj-6\/cueminta\/releases\/latest$/);
      assert.equal(options.credentials, "omit");
      if (reply instanceof Error) throw reply;
      return reply;
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checks, 1);
  return { button, ...fields };
}

test("a public release with both ZIP and checksums enables direct download", async () => {
  const page = await setup(response(publicRelease));
  assert.equal(page.button.href, releases + "/latest/download/" + zip.name);
  assert.equal(page.button.disabled, false);
  assert.equal(page.status.hidden, true);
  assert.equal(page.details.hidden, false);
  assert.equal(page.meta.textContent, "v0.1.0 \u00b7 2.0 MiB");
  assert.equal(page.notes.href, releases + "/tag/v0.1.0");
  assert.equal(page.checksum.href, sums.browser_download_url);
});

test("a published beta on the latest-release feed enables the direct ZIP", async () => {
  const page = await setup(response({ ...publicRelease, name: "CueMinta Studio v0.1.0 Public Beta" }));
  assert.equal(page.button.href, releases + "/latest/download/" + zip.name);
  assert.equal(page.button.disabled, false);
  assert.equal(page.meta.textContent, "v0.1.0 public beta \u00b7 2.0 MiB");
});

test("drafts, prereleases and unverified assets leave downloads disabled", async () => {
  for (const reply of [
    { ok: false, status: 404 },
    response({ ...publicRelease, draft: true }),
    response({ ...publicRelease, prerelease: true }),
    response({ ...publicRelease, assets: [{ ...zip, browser_download_url: "https://example.org/binary.zip" }, sums] }),
    response({ ...publicRelease, assets: [zip] })
  ]) {
    const page = await setup(reply);
    assert.equal(page.button.href, undefined);
    assert.equal(page.status.hidden, false);
  }
});

test("a network failure directs readers to GitHub Releases", async () => {
  const page = await setup(new Error("network"));
  assert.equal(page.button.href, undefined);
  assert.match(page.status.textContent, /GitHub Releases/);
});
