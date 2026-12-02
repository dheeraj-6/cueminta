# CueMinta Studio

<img src="logo.svg" width="64" height="64" alt="CueMinta logo">

Free, open-source AI clipping software for Windows from **DHRJ Works**. Find promising moments in local recordings, mark livestreams, edit gameplay and facecam, and export clips for Shorts, TikTok and Reels. No watermarks, subscriptions, advertisements or required accounts.

**[Download for Windows](https://github.com/dheeraj-6/cueminta/releases/latest/download/CueMinta-Studio-Windows-x64.zip)** · [Official website](https://dheeraj-6.github.io/cueminta/) · [Open CueMinta Web Marker](https://dheeraj-6.github.io/cueminta/#web-marker)

[![Desktop build](https://github.com/dheeraj-6/cueminta/actions/workflows/windows-candidate.yml/badge.svg)](https://github.com/dheeraj-6/cueminta/actions/workflows/windows-candidate.yml)
[![Desktop license GPL-3.0-only](https://img.shields.io/badge/Desktop%20license-GPL--3.0--only-b51b40)](Cue%20Minta%20Source%20Code/LICENSE.txt)

The v0.1.1 public beta is unsigned. Clean Windows 11 testing with Smart App Control enabled is pending. Keep Windows protections enabled. [Release notes](https://github.com/dheeraj-6/cueminta/releases/tag/v0.1.1)

## Quick start

1. Download [CueMinta-Studio-Windows-x64.zip](https://github.com/dheeraj-6/cueminta/releases/latest/download/CueMinta-Studio-Windows-x64.zip) and verify it against [SHA256SUMS.txt](https://github.com/dheeraj-6/cueminta/releases/latest/download/SHA256SUMS.txt).
2. Right-click the ZIP, choose **Extract All**, then open **CueMinta Studio.exe** from the extracted folder. Keep its companion files beside it.
3. If setup opens, click **Download FFmpeg** and wait for CueMinta to finish checking the tools. It downloads from Gyan, verifies the ZIP, extracts both tools and saves the folder automatically. If you already have FFmpeg, choose **Check again** or select its **bin** folder with **Choose folder**.
4. Open **Clip Studio → Import recording** to edit and export a local file. For YouTube timestamps, open **Live Marker** and paste an embeddable live or replay URL. Live Marker works before FFmpeg setup.

**Requirements** · Windows 11 x64, Microsoft Edge WebView2 Evergreen, and space for the app, recordings and exports. A dedicated GPU is optional. [Windows setup and troubleshooting](Cue%20Minta%20Windows/README.md)

## Updating from v0.1.0

Open **Settings → About CueMinta Studio → Check for updates**. Download the update, exit Studio, then extract the new ZIP into a fresh folder and open the new **CueMinta Studio.exe**. Projects, preferences and existing FFmpeg settings stay in local app data.

## What you can do

![Clip Studio with SuperTux gameplay, clip timeline and 9:16 output preview](Cue%20Minta%20Windows/screenshots/studio.png)

[Gameplay and screenshot credits](Cue%20Minta%20Windows/screenshots/README.md)

- **Find highlights locally.** Smart Scan analyzes audio events and speech activity. Preview and approve suggested ranges before creating drafts.
- **Log streams and recordings.** Mark an embeddable YouTube livestream or replay, use Mini or global shortcuts, and capture OBS recording timestamps from Studio, an OBS browser dock or a phone on the same network.
- **Shape the clip.** Trim, resize gameplay and facecam, change framing at selected timestamps, use safe-area guides or build a montage.
- **Export several versions.** Batch export in vertical, square or landscape formats at up to 4K. Use compatible hardware encoders or CPU rendering.

## CueMinta Web Marker

[Open Web Marker](https://dheeraj-6.github.io/cueminta/#web-marker) to log and share YouTube timestamps from a browser. It saves markers in browser storage and exports timestamp lists. Use Studio to make video clips from local recordings.

## Documentation and repository layout

| Where | What you’ll find |
| --- | --- |
| [Cue Minta Windows](Cue%20Minta%20Windows/) | [Portable setup and troubleshooting](Cue%20Minta%20Windows/README.md), [feature handbook](Cue%20Minta%20Windows/FEATURES.md), [release notes](Cue%20Minta%20Windows/RELEASE-NOTES.md) |
| [Cue Minta Source Code](Cue%20Minta%20Source%20Code/) | [Architecture, build and test guide](Cue%20Minta%20Source%20Code/README.md) and [dependency notices](Cue%20Minta%20Source%20Code/release/THIRD-PARTY.md) |
| [Website and Web Marker](index.html) | Public landing page, setup guides, FAQ and browser workspace |
| [GitHub Actions](.github/workflows/) | Windows candidate builds and Web Marker regression checks |

[Creator workflows](https://dheeraj-6.github.io/cueminta/features.html) · [Frequently asked questions](https://dheeraj-6.github.io/cueminta/faq.html) · [Privacy policy](https://dheeraj-6.github.io/cueminta/privacy.html)

## Privacy, license and contributions

Recordings, exports and Smart Scan inference stay on your computer. Embedded YouTube playback contacts YouTube. Update checks and the optional FFmpeg download contact GitHub. Phone Remote uses your local network, and OBS connects to the WebSocket endpoint you configure. [Privacy policy](https://dheeraj-6.github.io/cueminta/privacy.html)

Original desktop source is [GPL-3.0-only](Cue%20Minta%20Source%20Code/LICENSE.txt) for personal and commercial use under that license. Bundled dependencies retain their own terms. The website and Web Marker have no separate license grant in this repository. [Third-party notices](Cue%20Minta%20Source%20Code/release/THIRD-PARTY.md)

[Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/dheeraj-6/cueminta/issues) · [Report a security issue](SECURITY.md)

Developed by **DHRJ Works**.
