# Portable Windows release

From the desktop source folder, run `Build-Release.ps1 -Version 0.1.0 -Candidate` in Windows PowerShell 5.1. The build verifies pinned inputs and produces a portable ZIP, third-party notices, and SHA-256 checksums. Install compatible FFmpeg separately for local testing.

Omit `-Candidate` to create the approved assets. Keep the ZIP named `CueMinta-Studio-Windows-x64.zip` so the website and updater can locate it. Publish after the [clean Windows checklist](Release-checklist.md) passes.
