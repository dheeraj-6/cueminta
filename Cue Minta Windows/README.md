# CueMinta Studio for Windows

Free portable Windows 11 x64 software by **DHRJ Works**. Uses Microsoft Edge WebView2 Evergreen. Local editing requires separately installed FFmpeg.

## Run CueMinta Studio

1. Download **CueMinta-Studio-Windows-x64.zip**.
2. Extract all files.
3. Open **CueMinta Studio.exe**.
4. Complete the one-time FFmpeg setup.
5. Start using CueMinta Studio.

The [website download button](https://dheeraj-6.github.io/cueminta/#windows-studio) will link to the ZIP after clean Windows verification.

## FFmpeg setup

If setup appears, download the Windows **release essentials ZIP** from [Gyan](https://www.gyan.dev/ffmpeg/builds/), extract it, and choose the `bin` folder containing both FFmpeg executables. The same setup is in **Settings → FFmpeg**. Live Marker works before local editing is set up.

## Windows security and checksums

CueMinta Studio.exe is unsigned. Download only from the [official releases](https://github.com/dheeraj-6/cueminta/releases) and compare the ZIP to SHA256SUMS.txt from the same release. Keep Windows protections enabled.

- SmartScreen evaluates download and app reputation. Windows may warn about an unfamiliar executable. [Microsoft SmartScreen guidance](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)
- Smart App Control can block an unsigned app when it cannot verify its reputation. View its status under Windows Security > App & browser control > Smart App Control settings. Recent updates can allow re-enabling it. Availability varies by configuration and returning to Evaluation can require resetting or reinstalling Windows. A trusted signed release may be necessary if your PC blocks this build. [Microsoft Smart App Control FAQ](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions)
- Defender Antivirus scans files for threats. A clean scan or a matching checksum does not establish Windows trust. [Microsoft Windows Security guidance](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

To check the downloaded ZIP in PowerShell, run:

```powershell
Get-FileHash -Algorithm SHA256 .\CueMinta-Studio-Windows-x64.zip
```

The current source starts FFmpeg and FFprobe directly for exports. Earlier test builds used an unsigned PowerShell script that could be blocked after a browser download. Developer build scripts are still subject to PowerShell policy.

## Update or remove CueMinta Studio

Use **Settings → About CueMinta Studio → Check for updates**. When a newer ZIP is available, CueMinta can download and verify it. Exit CueMinta, extract the update into a fresh folder, and open **CueMinta Studio.exe** there. Settings and projects stay under `%LOCALAPPDATA%\CueMinta Studio`.

To remove the app, exit from the tray and remove the extracted program folder. Keep any recordings, exports, and app data you want to retain.

## Learn more

- [Desktop features and workflows](FEATURES.md)
- [Release notes](RELEASE-NOTES.md)
- [Clean Windows verification checklist](TEST-CHECKLIST.md)
- [GPL-3.0 license](../Cue%20Minta%20Source%20Code/LICENSE.txt)
- [Third-party notices](../Cue%20Minta%20Source%20Code/release/THIRD-PARTY.md)

## Privacy

Recordings, projects, Smart Scan results and exports stay on your computer. Embedded playback contacts YouTube, updates contact GitHub, and phone pairing uses your local network. Use **Settings → Privacy** for data and cache controls.

## FAQ

- **Can I use CueMinta without OBS?** Yes. Use Live Marker or import a recording directly.
- **Why will a YouTube video not play?** The video must allow embedding and be available to you.
- **Where are export defaults?** Open **Settings → Export defaults**.
- **Will editing change my original recording?** Studio saves edit settings and creates exports in the chosen destination.
- **Where do I report a problem?** Use [GitHub Issues](https://github.com/dheeraj-6/cueminta/issues) and omit private recordings, paths, and credentials.
