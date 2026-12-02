# CueMinta Studio for Windows

Published by **DHRJ Works**. Planned first release **v0.1.0**. Installer and portable downloads are **Coming Soon**.

- [Requirements](#requirements)
- [Install or run portable](#install-or-run-portable)
- [Windows security troubleshooting](#windows-security-troubleshooting)
- [Get started](#get-started)
- [Privacy](#privacy)
- [FAQ](#faq)
- [Clean Windows testing checklist](TEST-CHECKLIST.md)

## Requirements

Windows 11 x64, Microsoft Edge WebView2 Evergreen Runtime, and enough free space for the app, recordings and exports. Windows 11 normally includes WebView2. If it is missing, get the free [Evergreen x64 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). A dedicated GPU is optional. Use a supported x64 CPU and graphics drivers for hardware encoding. YouTube playback requires internet access. Phone pairing requires a trusted local Wi-Fi network.

## Install or run portable

Open [Releases](https://github.com/dheeraj-6/cueminta/releases) and choose an approved release. Download its `SHA256SUMS.txt` and the asset you plan to use. Before opening it, run one of these commands in the download folder and compare the hash to the exact asset entry in `SHA256SUMS.txt`.

```powershell
Get-FileHash -Algorithm SHA256 .\CueMinta-Studio-Setup-x64.exe
Get-FileHash -Algorithm SHA256 .\CueMinta-Studio-Windows-x64.zip
```

**Standalone.** Open the verified Setup EXE. Confirm installation for your Windows account, then launch from Setup or the Start menu. For an update, exit CueMinta from the system tray before launching the newer Setup.

**Portable.** Extract the whole ZIP into its own folder and open **CueMinta Studio.exe**. Keep the `ui`, `tools`, DLLs and scripts alongside the EXE. To update, exit CueMinta and extract the newer ZIP into a fresh folder. The same Windows account uses the same app data in `%LOCALAPPDATA%\CueMinta Studio`. Keep exported clips and original recordings outside the app folder.

After an approved release, the website uses the stable asset names `CueMinta-Studio-Setup-x64.exe` and `CueMinta-Studio-Windows-x64.zip`.

### Set up FFmpeg for local editing

1. Download the Windows **release essentials ZIP** from [Gyan](https://www.gyan.dev/ffmpeg/builds/), a provider listed by [FFmpeg](https://ffmpeg.org/download.html).
2. Extract the entire ZIP. Find **ffmpeg.exe** and **ffprobe.exe** in the extracted **bin** folder.
3. In the first-launch screen choose **Choose folder**, then select **bin**. The same control is in **Settings → FFmpeg**.
4. CueMinta verifies matching versions, H.264 and AAC encoding, and the required scale filter. It remembers the verified folder.

Studio automatically checks compatible tools on PATH and in the folder named by `CUEMINTA_FFMPEG_DIR`. You can continue with Live Marker and Mini while FFmpeg is missing. Importing local recordings, Smart Scan and rendering wait for setup.


## Windows security troubleshooting

The initial build is unsigned. SmartScreen evaluates downloads and may warn about an unfamiliar file. Smart App Control can block unsigned or untrusted code and offers no per-app exception. A matching SHA-256 verifies the download against the release checksum. It does not establish Windows code-signing trust.

Keep protection enabled and wait for a signed release if Windows blocks the app. Microsoft documents the optional setting in **Windows Security → App & browser control → Smart App Control settings → Off**. Turning it off reduces protection for the entire device. Recent Windows updates support re-enabling it without reinstalling Windows. Older versions may require a reset or clean installation. Changing this setting is optional and outside CueMinta Setup. [Microsoft Smart App Control FAQ](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions) · [App and browser control](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

SmartScreen’s reputation can depend on the downloaded file and its publisher. A clean Defender scan does not establish reputation. Smart App Control may block the installer, app or scripts even if the SHA-256 is correct. Enterprise policy can prevent an override. Test a browser-downloaded copy with normal Windows protections. SignPath approval is optional for an unsigned release. [Microsoft developer guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

### Uninstall

Exit CueMinta from the tray. In **Settings → Apps → Installed apps**, open CueMinta Studio’s menu and choose **Uninstall**. Setup removes the installed app files, its Start shortcut and launch-at-sign-in entry. Projects, settings and exports remain available to reinstall. For the portable version, exit the app and remove its extracted program folder.



## Get started

1. Choose **Live Marker**, paste an embeddable YouTube livestream or replay URL, then mark a timestamp, use a preset or custom range, or capture start and end times. Review or export your markers. Open **Mini mode** for an always-on-top marker, with recent markers, stream switching and tray access.
2. In **Settings → OBS integration**, connect to the OBS WebSocket server using its port and configured password. Use the session timer and recording-alignment controls to match marker times to recording times. In **Phone remote**, start pairing and scan the QR code on your local Wi-Fi, or use the pairing link in an OBS Custom Browser Dock. Keep the pairing link private.
3. In **Clip Studio**, import a recording. Open **Markers & drafts** to import moderator markers, filter, review overlaps and prepare selected drafts. Use **Edit clip** for the trim, layout and facecam or gameplay regions. Use **Smart Scan** to analyze audio and review suggestions before adding them as drafts.
4. In the editor’s **Export** tab, pick the mode, resolution and aspect ratio. Choose **Export clip** and confirm the output path. Check **Export Queue** for progress and **My Clips** for finished exports.

See the [feature handbook](FEATURES.md) for exact controls and workflows.

## Privacy

Recordings, exports, local projects and Smart Scan results stay on the computer. Embedded YouTube playback connects to YouTube. The paired remote communicates over the local network. Update checks contact GitHub. Under **Settings → Privacy**, you can open app data or clear cached detections. For more about YouTube data handling, see [Google’s privacy policy](https://policies.google.com/privacy).

## FAQ

- **Can I use CueMinta without OBS?** Yes. Import a local recording or use Live Marker directly.
- **Why won’t a YouTube video play?** The video must allow embedding. Try opening it in YouTube to confirm availability.
- **Where are export defaults?** Choose **Settings → Export defaults**. For an open clip, use **Clip Studio → Edit clip → Export → Use export defaults**.
- **Can I keep the original recording?** Yes. Edits store ranges and layout choices. Exports are saved separately.
- **Where do I report a problem?** Use [GitHub Issues](https://github.com/dheeraj-6/cueminta/issues) and omit private recordings, paths and credentials.
