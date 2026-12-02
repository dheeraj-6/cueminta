# Install CueMinta Studio on Windows

## Before you start

- Use a **Windows 11 x64** PC. A dedicated graphics card is optional.
- For public releases, download **CueMinta-Studio-Setup-x64.exe** and **SHA256SUMS.txt** from the same approved release. Local offline builds use **CueMinta Studio Setup.exe** in `dist/installer`.
- If CueMinta is already running, let active exports finish or cancel them in **Export Queue**. Right-click the CueMinta icon in the system tray and choose **Exit**.

## Install and open

1. For a release download, compare its SHA-256 with the entry in SHA256SUMS.txt. Then double-click the installer.
2. At **Install CueMinta Studio for this Windows account?**, choose **OK**. Setup uses the WebView2 Runtime already installed on Windows 11. If the public setup reports it missing, install the free [Microsoft Evergreen x64 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), then rerun Setup.
3. At **CueMinta Studio is installed. Open it now?**, choose **Yes**. To open it later, search for **CueMinta Studio** in Start.
4. On **Overview**, select **Live Marker** to paste a YouTube link or **Clip Studio** to import a local recording. See the [usage walkthrough](README.md#mark-a-youtube-stream).

Setup installs CueMinta for the current Windows account in `%LOCALAPPDATA%\Programs\CueMinta Studio`.

## If Smart App Control blocks CueMinta

The current development installer and app executable are unsigned. Smart App Control can block either file, including when you launch CueMinta after installation. Keep protection on and use a release with a trusted code signature if Windows blocks this build. [Microsoft’s Smart App Control FAQ](https://support.microsoft.com/en-gb/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions)

## Update an existing installation

In **Settings → About CueMinta Studio**, choose **Check for updates**. If an
installer is available, choose **Download update** and confirm. CueMinta
verifies the downloaded size and SHA-256. Choose **Open downloads** to find
the installer.

Exit CueMinta from the system tray before you open the installer. Setup uses
the same install location. Settings and projects stay in
%LOCALAPPDATA%\CueMinta Studio. Recordings and exported clips stay in your
chosen locations. Respect Windows Security prompts or blocks.

## Run from a local build folder

If you built CueMinta locally, you can also open `dist/expanded/CueMinta Studio.exe` directly. Keep the entire build folder together, including its `ui` folder. This option uses the WebView2 Runtime already installed on Windows. See the [build instructions](README.md#build-from-source) to create the app or installer.

## Set up FFmpeg

Download the Windows release essentials ZIP from [Gyan](https://www.gyan.dev/ffmpeg/builds/).
Extract it and choose the bin folder containing ffmpeg.exe and ffprobe.exe
from the first-launch setup screen or **Settings → FFmpeg**. Live Marker is
available while media setup is pending.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| Setup asks you to exit CueMinta | Check the hidden icons next to the clock. Right-click CueMinta and choose **Exit**, then run Setup again. |
| Setup reports that WebView2 installation did not complete | Check whether Microsoft Edge WebView2 Runtime is installed and use the Microsoft runtime installer if needed. Then rerun CueMinta Setup. |
| You can’t find CueMinta in Start | Open File Explorer, enter `%LOCALAPPDATA%\Programs\CueMinta Studio` in the address bar, and open **CueMinta Studio.exe** from that folder. |
