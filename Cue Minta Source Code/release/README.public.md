# CueMinta Studio for Windows

CueMinta Studio by **DHRJ Works** is free for personal and commercial use. It
marks livestream highlights, edits local recordings, and exports clips on
Windows 11 x64.

1. Open **Releases** and download `CueMinta-Studio-Setup-x64.exe` and
   `SHA256SUMS.txt` from the same release.
2. Run `Get-FileHash -Algorithm SHA256 .\CueMinta-Studio-Setup-x64.exe` in PowerShell
   and compare the result with the entry in `SHA256SUMS.txt`.
3. Open Setup and install for your Windows account. CueMinta uses the Microsoft
   Edge WebView2 Runtime included with Windows 11. If it is missing, install the
   free [Microsoft Evergreen x64 runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
4. For editing, download the Windows release essentials ZIP from [Gyan](https://www.gyan.dev/ffmpeg/builds/), extract it, and select its bin folder in Studio.
5. Search for **CueMinta Studio** in Start. In **Settings → About CueMinta Studio**,
   you can check for later releases.

Respect prompts and blocks from Windows Security. A checksum verifies the
download against the published file. It does not provide a trusted Windows code
signature.

See the [GPL-3.0 license](https://github.com/dheeraj-6/cueminta/blob/main/Cue%20Minta%20Source%20Code/LICENSE.txt)
and [Third-party notices](THIRD-PARTY.md). FFmpeg and FFprobe are installed separately for local editing. Use the issue tracker for product feedback and redact
recording paths, OBS credentials, and other private details from reports.
