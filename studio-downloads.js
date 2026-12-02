(() => {
  const repo = "dheeraj-6/cueminta";
  const dialog = document.getElementById("studio-download-dialog");
  const status = document.getElementById("studio-download-status");
  const options = [
    ["studio-installer", "CueMinta-Studio-Setup-x64.exe"],
    ["studio-portable", "CueMinta-Studio-Windows-x64.zip"]
  ].map(([id, filename]) => ({ link: document.getElementById(id), filename }));
  let request;
  let retry;

  function updateOptions(release) {
    const valid = release?.draft === false && release.prerelease === false &&
      /^v?\d+\.\d+\.\d+$/.test(release.tag_name) && Array.isArray(release.assets);
    let available = 0;
    for (const { link, filename } of options) {
      const url = valid && `https://github.com/${repo}/releases/download/${release.tag_name}/${filename}`;
      if (url && release.assets.some(asset =>
        asset?.name === filename && asset.state === "uploaded" &&
        asset.size > 0 && asset.browser_download_url === url)) {
        link.href = url;
        link.removeAttribute("aria-disabled");
        available++;
      } else {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
      }
    }
    return available;
  }

  async function checkRelease() {
    const controller = new AbortController();
    request = controller;
    let available = 0;
    try {
      const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal
      });
      const release = response.ok ? await response.json() : null;
      if (controller.signal.aborted) return;
      available = updateOptions(release);
      status.hidden = available === options.length;
      status.textContent = response.status === 404
        ? "The Windows release is awaiting clean Windows verification. Downloads will appear here after publication."
        : available ? "One download is still unavailable." : "Windows downloads are currently unavailable.";
    } catch {
      if (controller.signal.aborted) return;
      updateOptions(null);
      status.hidden = false;
      status.textContent = "Could not check Windows downloads. CueMinta will try again while this window is open.";
    } finally {
      if (request === controller) {
        request = null;
        if (dialog.open && available < options.length) retry = setTimeout(checkRelease, 60000);
      }
    }
  }

  document.getElementById("studio-download").addEventListener("click", () => {
    if (dialog.open) return;
    updateOptions(null);
    status.hidden = false;
    status.textContent = "Checking for Windows downloads…";
    dialog.showModal();
    checkRelease();
  });

  dialog.addEventListener("close", () => {
    clearTimeout(retry);
    request?.abort();
    request = null;
  });
})();
