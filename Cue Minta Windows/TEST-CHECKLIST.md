# Clean Windows 11 portable verification

Use a clean Windows 11 x64 PC or VM with normal protections. Test the exact [public v0.1.0 beta ZIP](https://github.com/dheeraj-6/cueminta/releases/tag/v0.1.0) over HTTPS, including a configuration with Smart App Control enabled.

1. Compare SHA-256, scan with Defender, extract all files with Windows Explorer, and open **CueMinta Studio.exe**. Record SmartScreen and Smart App Control outcomes.
2. Start without FFmpeg and continue with Live Marker. Choose the separately installed FFmpeg bin folder. Restart and confirm it is remembered.
3. Import and trim a recording, run Smart Scan, export video and audio with CPU and available GPU encoders, and check Mini at native 100%, 125%, 150%, and 200% scaling. Confirm Export Queue progress and cancellation. Review Smart Scan, tray, Mini, shortcuts, OBS, Phone Remote, and local editing after disconnecting from the internet.
4. Verify a newer portable update asks for consent, downloads and checks SHA-256. Exit, extract it to a fresh folder, and verify projects, exports, and FFmpeg settings remain. Remove the program folder and confirm the user data stays.
