# CueMinta

A browser-based YouTube livestream timestamp logger. Paste a YouTube URL, mark preset ranges around the current playhead, create precise start/end clips, and export or email the resulting timestamp list.

## Run locally

Serve the folder with any static server, for example:

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000`.

Timestamp data is stored locally in the browser. The app uses the YouTube IFrame Player API and does not download or edit video.

## Test

With Node.js installed, run:

```powershell
node --check app.js
node tests/app.test.cjs
```
