(() => {
  const repo = "dheeraj-6/cueminta";
  const assetName = "CueMinta-Studio-Windows-x64.zip";
  const download = document.getElementById("studio-download");
  const status = document.getElementById("studio-download-status");

  async function checkRelease() {
    try {
      const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        credentials: "omit",
        cache: "no-store"
      });
      if (response.ok) {
        const release = await response.json();
        if (release?.draft === false && release.prerelease === false &&
            /^v?\d+\.\d+\.\d+$/.test(release.tag_name) && Array.isArray(release.assets)) {
          const url = `https://github.com/${repo}/releases/download/${release.tag_name}/${assetName}`;
          const asset = release.assets.find(entry =>
            entry?.name === assetName && entry.state === "uploaded" &&
            entry.size > 0 && entry.browser_download_url === url);
          if (asset) {
            download.href = url;
            download.removeAttribute("aria-disabled");
            status.hidden = true;
            return;
          }
        }
      }
    } catch {
      // Leave the download unavailable if GitHub cannot be reached.
    }
    setTimeout(checkRelease, 60000);
  }

  checkRelease();
})();
