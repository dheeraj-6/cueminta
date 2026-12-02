# Clean Windows 11 release checklist

Use a clean Windows 11 x64 PC or VM, a standard user account, and normal Windows protections. A repository collaborator can download both assets from the draft release. Test the exact draft files before approving the Windows release.

1. Verify the EXE and ZIP with SHA-256 and scan them with Defender. Record the Windows version and any SmartScreen or Smart App Control prompt or block. Install from the EXE and open from Start. Extract and try the portable ZIP separately.
2. Start without FFmpeg. Continue with Live Marker and confirm local editing waits for setup. Extract an independent Gyan essentials ZIP, select its `bin` folder, and verify the reported version. Restart to check persistence. Test first-launch detection with a compatible pair on PATH.
3. Import a representative recording. Trim a range, adjust regions and layout, preview it, then verify Smart Scan suggestions can be approved as drafts. Export H.264 with CPU and each available supported GPU. Check duration, resolution, video and audio. Exercise Instant Cut and audio-only export.
4. Open Mini at 100%, 150%, and 200% native scaling. Check URL entry, marker capture, tray operation and restore. Run the [desktop suite](../Cue%20Minta%20Source%20Code/README.md#test) in an approved Windows PowerShell environment.
5. Check for updates. With a published test release on the configured test feed, verify consent and SHA-256, then confirm Setup is available for manual launch. A draft must stay invisible to the public updater. Run an upgrade on the test machine and check projects, exports and FFmpeg settings. Uninstall from Installed apps and confirm the app and shortcut are removed while user files are kept.
