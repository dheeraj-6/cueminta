# CueMinta Studio

[![Windows candidate](https://github.com/dheeraj-6/cueminta/actions/workflows/windows-candidate.yml/badge.svg)](https://github.com/dheeraj-6/cueminta/actions/workflows/windows-candidate.yml)

<img src="logo.svg" width="64" alt="CueMinta logo">

CueMinta Studio is a free Windows desktop app by **DHRJ Works** for marking YouTube highlights and turning local recordings into clips. [Open the official website and Web Marker](https://dheeraj-6.github.io/cueminta/).

[Download for Windows](https://dheeraj-6.github.io/cueminta/#windows-studio) · [View desktop source](Cue%20Minta%20Source%20Code/) · [Report an issue](https://github.com/dheeraj-6/cueminta/issues)

The desktop source is public. The Windows release is awaiting clean Windows 11 verification. The website will link directly to the portable ZIP after verification.

## Two ways to use CueMinta

- **Web Marker** runs in a browser. Paste an embeddable YouTube link, mark timestamps and copy or export your list.
- **CueMinta Studio** runs on Windows 11 x64 with WebView2. Use Live Marker, Mini, OBS and the phone remote to log events. Use Clip Studio and Smart Scan to prepare highlights, create custom layouts and export clips from your own recordings.

![CueMinta Studio Overview](Cue%20Minta%20Windows/screenshots/overview.png)

## FFmpeg for local editing

Install FFmpeg separately for local editing, Smart Scan and exports. On first launch, CueMinta checks for compatible tools and offers setup if they are missing. See the [FFmpeg setup steps](Cue%20Minta%20Windows/README.md#ffmpeg-setup). Live Marker is available before setup.

## Run on Windows

1. Download **CueMinta-Studio-Windows-x64.zip**.
2. Extract all files.
3. Open **CueMinta Studio.exe**.
4. Complete the one-time FFmpeg setup.
5. Start using CueMinta Studio.

CueMinta Studio.exe is unsigned. Windows may warn about it or block it.

## Get started

See the [Windows guide](Cue%20Minta%20Windows/README.md) for checksum verification and portable setup. In Studio, choose **Live Marker** to paste a YouTube URL, or **Clip Studio** to import a recording, choose a range and confirm an export. The [feature handbook](Cue%20Minta%20Windows/FEATURES.md) covers local analysis, editing and batch export.

Local recording analysis, projects and exports stay on your computer. Embedded YouTube playback connects to YouTube. Phone pairing uses your local network. An update check contacts GitHub when requested. Read the [privacy information](https://dheeraj-6.github.io/cueminta/privacy.html).

## Source and support

Desktop source is offered under [GPL-3.0-only](Cue%20Minta%20Source%20Code/LICENSE.txt). Bundled dependencies retain their [own licenses](Cue%20Minta%20Source%20Code/release/THIRD-PARTY.md). See [build and contribution instructions](Cue%20Minta%20Source%20Code/README.md). In reports, include your Windows and Studio versions, the steps to reproduce, and a synthetic example if possible. Remove personal paths, tokens and OBS passwords before posting.

The desktop license covers the original code in **Cue Minta Source Code**. Website and Web Marker files have no separate license grant in this repository.
