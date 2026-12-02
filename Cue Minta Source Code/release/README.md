# Standalone Windows release build

From the desktop source folder, run this in Windows PowerShell 5.1.

```powershell
.\Build-Release.ps1 -Version 0.1.0 -Candidate
```

The build creates the installer, portable ZIP, third-party notices and SHA-256 checksums. It verifies pinned dependencies and model assets. Release builds omit FFmpeg and FFprobe. For local media tests, install compatible Windows x64 FFmpeg separately and pass its bin directory to the test suite.

Omit `-Candidate` to create `release-assets` for the approved `dheeraj-6/cueminta` release. See the [clean Windows checklist](Release-checklist.md). Confirm the uploaded digests and update the existing website links once the approved assets are live.
