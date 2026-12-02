# CueMinta Studio source

CueMinta Studio is built for Windows 11 x64 by DHRJ Works. It uses a C# WinForms host, WebView2, vanilla HTML/CSS/JavaScript, Windows PowerShell, and FFmpeg command-line tools.

- [Architecture](#architecture)
- [Build](#build)
- [Test](#test)
- [Release](#release)
- [Contribute](#contribute)

## Architecture

| Path | Purpose |
| --- | --- |
| `StudioShell.cs`, `StudioChrome.cs`, `StudioMedia.cs`, `StudioEditTools.cs` | Windows host, tray and Mini, native playback, editing and the WebView2 bridge |
| `ui/` | Studio workspace, YouTube player, layout editor and Smart Scan worker |
| `ObsConnection.cs`, `PhoneRemote.cs` | OBS WebSocket and local remote pairing |
| `Encoders.ps1`, `Export-CueMintaClip.ps1`, `Sequence-CueMinta.ps1` | Encoder selection, clips and montage rendering |
| `Setup-Studio.cs`, `StudioUpdates.cs` | Per-user setup and verified release downloads |
| `release/dependencies.json`, `Prepare-SmartScan.ps1` | Pinned tools, model files, inference runtime and their SHA-256 hashes |
| `tests/` | Native and desktop regression checks |

Smart Scan uses YAMNet for audio events, Silero VAD for speech boundaries and ONNX Runtime Web for inference. Automatic and Fast modes share the pinned model and runtime download configuration. The app calls FFmpeg and FFprobe as separate processes.

## Build

Clone the repository and open Windows PowerShell 5.1 in **Cue Minta Source Code**. Use a Windows 11 x64 workstation with .NET Framework and WebView2 Evergreen. The candidate script downloads and verifies the pinned Roslyn compiler, WebView2 SDK, QRCoder and model assets. Install FFmpeg and FFprobe separately for media editing. Internet access is needed for the first build.

```powershell
.\Build-Release.ps1 -Version 0.1.0 -Candidate
```

Run `dist\release-0.1.0\app\CueMinta Studio.exe` to test. The candidate portable ZIP is in `dist\release-0.1.0\local-test-only`. The build never publishes assets.

For a development build with your own dependencies, extract WebView2 SDK and QRCoder packages using the layouts in `release/dependencies.json`. Supply a directory containing both FFmpeg executables. The FFmpeg build needs libx264 and a scale filter with `reset_sar`.

```powershell
.\Build-Studio.ps1 -ToolsDirectory C:\Tools\FFmpeg\bin -WebViewSdk C:\Tools\WebView2-SDK -QrSdk C:\Tools\QRCoder
```

## Test

Run the desktop suite in an interactive Windows session. It uses synthetic media and an isolated profile. YouTube and OBS checks require their documented network access. See the [release checklist](release/Release-checklist.md) for clean-machine and Defender verification.

```powershell
.\tests\Run-StudioChecks.ps1 -BuildDirectory .\dist\release-0.1.0\app -ToolsDirectory C:\Tools\FFmpeg\bin
.\Test-StudioEncoders.ps1 -ToolsDirectory C:\Tools\FFmpeg\bin
```

Run `node --test tests/app.test.cjs` from the repository root to test Web Marker. The GitHub Actions candidate workflow builds on Windows and tests Web Marker without a publishing step.

## Release

Use [the release build guide](release/README.md) to build the release with external FFmpeg. The portable ZIP omits both FFmpeg executables. It produces the portable ZIP, notices and checksums. Use the Git commit for the approved source when tagging the release. See the [code signing policy](SIGNING.md) for future SignPath approval.

The desktop source is [GPL-3.0-only](LICENSE.txt). See [third-party notices](release/THIRD-PARTY.md) and [FFmpeg provenance](release/FFmpeg-Provenance.md). Linked components and models retain their respective licenses.

## Contribute

Open an issue with your Windows and app versions, reproduction steps and a synthetic fixture. Keep OBS credentials and personal data out of issues, logs and screenshots. For a pull request, describe the behavior affected and list the checks run. Keep website marker changes separate from desktop changes where practical.

## Rendering architecture

Studio runs FFmpeg and FFprobe as native child processes using the separately configured FFmpeg folder. The render queue uses the same bridge for CPU, hardware, Instant Cut, audio and montage exports. The portable release has no PowerShell runtime scripts. PowerShell remains a build and test prerequisite for developers.
