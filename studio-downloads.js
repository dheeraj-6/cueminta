(() => {
  const repo = "dheeraj-6/cueminta";
  const releases = "https://github.com/" + repo + "/releases";
  const download = document.getElementById("studio-download");
  const status = document.getElementById("studio-download-status");
  const details = document.getElementById("studio-release-details");
  const meta = document.getElementById("studio-release-meta");
  const notes = document.getElementById("studio-release-notes");
  const checksum = document.getElementById("studio-release-checksum");

  async function checkRelease() {
    try {
      const response = await fetch("https://api.github.com/repos/" + repo + "/releases/latest", {
        credentials: "omit",
        cache: "no-cache"
      });
      if (response.status === 404) {
        status.textContent = "No public Windows ZIP is available. See GitHub Releases below.";
        return;
      }
      if (!response.ok) throw new Error("Release service unavailable");
      const release = await response.json();
      if (release?.draft !== false || release.prerelease !== false ||
          !/^v?\d+\.\d+\.\d+$/.test(release.tag_name) || !Array.isArray(release.assets)) return;

      const findAsset = name => release.assets.find(entry =>
        entry?.name === name && entry.state === "uploaded" &&
        Number.isSafeInteger(entry.size) && entry.size > 0 &&
        entry.browser_download_url === releases + "/download/" + release.tag_name + "/" + name);
      const zip = findAsset("CueMinta-Studio-Windows-x64.zip");
      const sums = findAsset("SHA256SUMS.txt");
      if (!zip || !sums) return;

      download.href = releases + "/latest/download/" + zip.name;
      download.removeAttribute("aria-disabled");
      const beta = typeof release.name === "string" && /\bbeta\b/i.test(release.name);
      meta.textContent = release.tag_name + (beta ? " public beta" : "") + " \u00b7 " + (zip.size / (1024 * 1024)).toFixed(1) + " MiB";
      notes.href = releases + "/tag/" + release.tag_name;
      checksum.href = sums.browser_download_url;
      checksum.hidden = false;
      details.hidden = false;
      status.hidden = true;
    } catch {
      status.textContent = "Could not check release availability. See GitHub Releases below.";
    }
  }

  checkRelease();
})();
