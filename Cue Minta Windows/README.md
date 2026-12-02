# CueMinta Studio for Windows

CueMinta Studio is a free portable Windows 11 x64 editor and livestream marker by **DHRJ Works**. The original desktop source is GPL-3.0-only. Use it for personal or commercial projects under the applicable licenses.

## Download and open

[Download the portable Windows ZIP](https://github.com/dheeraj-6/cueminta/releases/latest/download/CueMinta-Studio-Windows-x64.zip) · [SHA-256 checksums](https://github.com/dheeraj-6/cueminta/releases/latest/download/SHA256SUMS.txt) · [v0.1.1 beta release notes](https://github.com/dheeraj-6/cueminta/releases/tag/v0.1.1)

The v0.1.1 public beta is unsigned. Clean Windows 11 testing with Smart App Control enabled is pending. Keep Windows protections enabled.

1. Download **CueMinta-Studio-Windows-x64.zip** and **SHA256SUMS.txt** from the same release.
2. Verify the checksum and use **Extract All** to extract the entire ZIP.
3. Open **CueMinta Studio.exe** from the extracted folder, with all its companion files beside it. The app is portable and opens without an installation wizard.
4. Click **Download FFmpeg** when setup appears. Wait for the compatibility check to finish.
5. Open **Live Marker** or **Clip Studio** to get started.

## System requirements

Windows 11 x64 on a 64-bit Intel or AMD PC with Microsoft Edge WebView2 Evergreen. A dedicated GPU is optional. Allow room for the app, source footage, temporary preview files and exports.

## FFmpeg setup

1. Open CueMinta Studio. If first-launch setup appears, click **Download FFmpeg**.
2. Wait while CueMinta downloads the Windows Essentials build from Gyan, verifies the ZIP, and puts FFmpeg and FFprobe in **%LOCALAPPDATA%\CueMinta Studio\FFmpeg**. Clip Studio becomes available after the compatibility check.
3. Use **Check again** to detect existing compatible tools or **Choose folder** to select the **bin** folder of a compatible build. To reopen setup later, go to **Settings → FFmpeg → Setup guide**.

Live Marker is available before setup. [Web Marker in your browser](https://dheeraj-6.github.io/cueminta/#web-marker) also works without FFmpeg.

## Create and manage clips

- **Mark a stream.** Paste an embeddable YouTube live or replay link in Live Marker. Choose preset or custom timestamps. Open Mini to mark from a compact window, and click the tray icon to show Mini again if you hide it.
- **Edit a local recording.** Open **Clip Studio → Import recording**. Use Edit clip to set start and end, or open Smart Scan and analyze an audio track. Play and approve suggestions before adding them to drafts.
- **Export.** Select a layout, aspect ratio and resolution, then click **Export clip** and choose a destination. Watch progress in **Export Queue**. Use **My Clips** to find, preview, open the folder for or re-edit an export.
- **Pair OBS or a phone.** Use **Settings → OBS integration** to connect to your OBS WebSocket port. Use **Settings → Phone remote** to start pairing and scan the QR code from a phone on the same network. Keep the pairing link private.

[Full feature handbook](FEATURES.md) · [Gaming and short-form workflows](https://dheeraj-6.github.io/cueminta/features.html)

## Windows security and checksums

CueMinta Studio.exe is unsigned. Obtain it from the official GitHub release and compare the ZIP’s SHA-256 with **SHA256SUMS.txt** from the same release. You can display the hash in PowerShell from the download folder with this command.

~~~powershell
Get-FileHash -Algorithm SHA256 .\CueMinta-Studio-Windows-x64.zip
~~~

- **SmartScreen** may warn about unfamiliar downloads. A checksum confirms file integrity, and Windows makes its own trust decision. [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)
- **Smart App Control** or organizational policy may block an unsigned executable. View Smart App Control under **Windows Security → App & browser control**. Keep security protections enabled. [Microsoft Smart App Control FAQ](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions)

## Update or remove CueMinta Studio

In **Settings → About CueMinta Studio**, click **Check for updates**. If a newer portable ZIP is available, confirm the download, wait for verification, close CueMinta, then extract the update to a fresh folder and open it there. The updater leaves the downloaded program unopened.

Projects, settings and FFmpeg selection are stored under **%LOCALAPPDATA%\CueMinta Studio**. Exit through the tray before removing the extracted program folder. Keep your recordings, exports and app data if you plan to use them again. Back up projects before clearing app data.

## Troubleshoot

| Problem | What to check |
| --- | --- |
| Clip Studio says FFmpeg is unavailable | Open **Settings → FFmpeg → Setup guide**. Select **Download FFmpeg** or use **Check again** if the tools are already installed. |
| YouTube player cannot load | Confirm the link is available and the video allows embedding. |
| A manual GPU export fails | Try **Automatic** or **CPU**. Automatic tests compatibility and can retry on CPU. |
| Export folder is missing or full | Choose an existing folder with available disk space. |
| FFmpeg download fails | Retry in setup, or extract the [Gyan Essentials ZIP](https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip) and use **Choose folder** to select its **bin** folder. |
| CueMinta ZIP download fails | Open [GitHub Releases](https://github.com/dheeraj-6/cueminta/releases) and choose the portable ZIP from the release assets. |

[FAQ](https://dheeraj-6.github.io/cueminta/faq.html) · [Privacy](https://dheeraj-6.github.io/cueminta/privacy.html) · [Report a problem](https://github.com/dheeraj-6/cueminta/issues)
