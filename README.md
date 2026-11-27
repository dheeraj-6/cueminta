# CueMinta

**CueMinta** is a free, browser-based YouTube livestream timestamp logger. It helps viewers, editors, producers, moderators, researchers, and event teams capture important moments without interrupting video playback.

Live site: **[https://dheeraj-6.github.io/cueminta/](https://dheeraj-6.github.io/cueminta/)**

## About CueMinta

Paste a YouTube video or livestream URL and CueMinta loads the video alongside its available Live Chat. While the video continues playing, you can mark useful sections, give every timestamp a descriptive name, edit its timing, and prepare an organized list for editing or collaboration.

CueMinta runs entirely in the browser. Timestamp data is saved locally on the current device; the application does not download, modify, or rehost YouTube videos.

## Features

- Automatically loads supported YouTube links after they are pasted.
- Plays the video while timestamps are being recorded.
- Creates ranges of ±1, ±3, or ±5 minutes around the current playhead.
- Creates custom ranges with independent “before” and “after” durations.
- Records precise clips with Start Clip and End Clip controls.
- Adds single timestamps for exact moments.
- Names and edits saved timestamps and clip ranges.
- Prevents accidental duplicate timestamps and supports undo.
- Displays YouTube Live Chat on supported desktop browsers.
- Opens the stream on YouTube when embedded chat is unavailable on mobile.
- Copies formatted timestamp lists for WhatsApp and other social apps.
- Opens a prepared email addressed to one or multiple recipients.
- Imports CSV or JSON timestamp files.
- Exports plain text, Markdown, CSV, or JSON backups.
- Uses responsive controls for phones, tablets, and desktop computers.
- Saves work locally in the browser between page visits.

## Privacy and storage

CueMinta does not require an account. Saved timestamp lists remain in the browser’s local storage and do not automatically synchronize between devices. Export a JSON backup before clearing browser data or changing devices.

The embedded video player and Live Chat are provided by YouTube and remain subject to YouTube’s policies.

## Run locally

Serve the project directory with any static HTTP server. For example:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Tests

With Node.js installed, run:

```powershell
node --check app.js
node tests/app.test.cjs
```

The test suite covers URL parsing, validation, duplicate protection, local persistence, undo, custom ranges, exports, CSV imports, and required DOM references.

## Technology

CueMinta is a build-free static web application made with HTML, CSS, and JavaScript. Video playback uses the YouTube IFrame Player API.
