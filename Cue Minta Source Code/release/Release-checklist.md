# Clean Windows 11 release verification

Use an existing clean Windows 11 x64 PC or VM, a standard user, and normal Windows protections. Record the Windows build, native scaling, WebView2 version, and security prompts.

1. Download the EXE and ZIP over HTTPS, verify their SHA-256 values, scan with Defender, and record SmartScreen and Smart App Control behavior.
2. Install the EXE and open from Start without FFmpeg. Confirm setup appears, **Continue with Live Marker** works, and local media import and export wait for setup. Check Mini at 100%, 150%, and 200% native scaling.
3. Obtain Gyan Windows release essentials ZIP separately, extract it, and choose its `bin` folder. Verify the displayed versions, then restart and check persistence. With a fresh profile and the same folder on PATH, confirm automatic detection.
4. Run the desktop regression suite in an approved Windows PowerShell environment using the external `bin` directory. Test Smart Scan, CPU export, available hardware encoders, Instant Cut, audio, batches, OBS, and phone pairing.
5. Upgrade with saved markers, projects, exports and FFmpeg settings. Confirm they survive. Uninstall through Installed apps and verify the program and Start shortcut are removed and user files are kept. Repeat setup and export using the browser-downloaded portable ZIP.
