# Build and develop CueMinta Studio

CueMinta Studio is a portable Windows desktop app from **DHRJ Works**. See the [Windows user guide](../Cue%20Minta%20Windows/README.md) to run the app and configure an external copy of FFmpeg.

[Download the public Windows ZIP](https://github.com/dheeraj-6/cueminta/releases/latest/download/CueMinta-Studio-Windows-x64.zip) or see the build instructions below.

## Architecture

| Path | Runtime or development role |
| --- | --- |
| StudioShell.cs, StudioChrome.cs | C# WinForms host, WebView2 bridge and custom chrome, tray and Mini |
| ui/ | HTML, CSS and JavaScript workspace, YouTube player, export queue and Smart Scan worker |
| StudioRender.cs, StudioMedia.cs, StudioEditTools.cs | Native FFmpeg and FFprobe processes, rendering, media metadata, previews and editing support |
| ObsConnection.cs, PhoneRemote.cs | OBS WebSocket client and LAN remote pairing |
| StudioUpdates.cs, ReleaseInfo.cs | Portable GitHub Releases discovery, download verification and build metadata |
| Prepare-SmartScan.ps1, release/dependencies.json | Pinned SDK, compiler, models and inference runtime dependencies with SHA-256 checks |
| tests/ | Native renderer, packaging, bridge, UI and integration regression tests |

Smart Scan runs local inference with ONNX Runtime Web. YAMNet classifies audio events and Silero VAD detects speech activity in Automatic mode. Fast mode uses YAMNet without the speech boundary pass. The runtime needs WebView2 Evergreen and local model assets, which the build assembles. PowerShell is used for developer build and test scripts. Portable exports use the C# renderer and external FFmpeg.

## Build a local candidate

Use Windows 11 x64, .NET Framework, Windows PowerShell 5.1 and WebView2 Evergreen. A first build needs internet access for pinned inputs. From the repository root, open Windows PowerShell in **Cue Minta Source Code**.

~~~powershell
.\Build-Release.ps1 -Version 0.1.1 -Candidate
~~~

The test app is in **dist\release-0.1.1\app** and the test ZIP in **dist\release-0.1.1\local-test-only**. Choose a new empty output directory with **-OutputDirectory** when rebuilding. Open **CueMinta Studio.exe** from the app folder, then choose Download FFmpeg in setup or select the bin folder of a compatible build. Check compatibility through **Settings → FFmpeg**. Local rendering needs H.264 and AAC encoding and the scale filter with reset_sar.

For a development build with existing WebView2 SDK and QRCoder packages, supply the extracted package folders using the file layout in [dependencies.json](release/dependencies.json).

~~~powershell
.\Build-Studio.ps1 -OutputDirectory .\dist\dev -WebViewSdk .\deps\WebView2-SDK -QrSdk .\deps\QRCoder
~~~

## Run regression checks

Use an interactive Windows session and a compatible separately configured FFmpeg. Set **CUEMINTA_FFMPEG_DIR** to its bin folder for the current test shell. Use synthetic or legally shareable media.

~~~powershell
.\tests\Run-StudioChecks.ps1 -BuildDirectory .\dist\release-0.1.1\app
~~~

The suite uses an isolated application profile and includes native rendering, UI, Smart Scan, queue, Phone Remote and OBS checks. Follow the [clean Windows checklist](../Cue%20Minta%20Windows/TEST-CHECKLIST.md) for verification of the actual browser-downloaded ZIP.

From the repository root, run **node --test tests/app.test.cjs tests/studio-downloads.test.cjs** for Web Marker and public download gating. The [Windows candidate workflow](../.github/workflows/windows-candidate.yml) builds the portable candidate and runs the web checks without publishing binaries.

## Build and approve a release

Run **.\Build-Release.ps1 -Version 0.1.1** without the candidate flag in an empty output folder to generate the portable ZIP, SHA-256 manifest and notices. The script pins build inputs and fixes ZIP order and timestamps. Build and review the files against the approved source commit and document the tested configurations before publication. Use the exact release filename described in the [release build guide](release/README.md).

The release ZIP excludes FFmpeg and FFprobe. Review [third-party notices](release/THIRD-PARTY.md), [FFmpeg provenance](release/FFmpeg-Provenance.md), the [release checklist](release/Release-checklist.md) and the [future SignPath code-signing policy](SIGNING.md).

## License and contributions

The original desktop source is [GPL-3.0-only](LICENSE.txt). Dependencies and model assets retain their applicable licenses. Contribution instructions are in [CONTRIBUTING.md](../CONTRIBUTING.md). Report vulnerabilities through the [security policy](../SECURITY.md). Omit private recordings, API keys, local paths and OBS credentials from logs or issues.
