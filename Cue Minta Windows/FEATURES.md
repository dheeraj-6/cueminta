# CueMinta Studio feature handbook

CueMinta Studio is a Windows 11 x64 desktop app for marking YouTube streams and turning local recordings into clips. Smart Scan can suggest highlights from a recording’s audio on your computer. The app works without a dedicated GPU and preserves your original recordings.

## Contents

- [Get started](#get-started)
- [Current features](#current-features)
- [Mark a YouTube stream](#mark-a-youtube-stream)
- [Edit and export a clip](#edit-and-export-a-clip)
- [Find highlights with Smart Scan](#find-highlights-with-smart-scan)
- [Set export defaults](#set-export-defaults)
- [Choose an encoder](#choose-an-encoder)
- [Editor controls](#editor-controls)
- [Desktop screenshots](#desktop-screenshots)

## Get started

See the [Windows guide](README.md) for portable setup, updates and troubleshooting. Install FFmpeg separately for the local editing and export workflows below.

Open **Overview**, then choose **Live Marker** to mark moments in a YouTube stream or **Clip Studio** to work with a local video.

## Current features

| Workspace | Features |
| --- | --- |
| **Overview** | Start in Live Marker or Clip Studio, reopen recent recordings, and see workspace status. |
| **Live Marker** | Paste a YouTube live or replay link to load it automatically. Mark the playhead, capture preset or custom ranges, or set start and end manually. Replay and edit saved markers, copy selected timestamps, import JSON or CSV, and export JSON, CSV, text, or LosslessCut CSV. |
| **Mini and OBS** | Mark and replay recent highlights in the always-on-top Mini window. Show Mini when minimized, hide it to the system tray, or restore the main window. Mark against the OBS timer, track recording sessions, and link completed recordings. QR pairing lets you mark from a phone on the same local network or from an OBS browser dock. Global shortcuts are configurable. |
| **Marker Inbox** | Import markers from multiple moderators. Filter by stream, session, date, moderator, or favorites. Categorize and track review status, flag duplicates and overlaps, and merge overlapping ranges. Align YouTube timestamps to the local recording. Select markers individually or in groups and turn them into editable drafts. |
| **Projects and drafts** | Group multiple recordings, attach markers to their source, and organize exports into project and format folders. Duplicate drafts, apply shared layouts and export settings to selected clips, and arrange drafts into a montage. |
| **Clip Studio** | Import or drag in a local recording. Trim with timestamps or handles, step frames, loop previews, view an audio waveform, and save a frame as PNG. Use undo and redo, remove multiple sections, preview suggested quiet cuts, save framing changes at timestamps, or compare two edits with a linked playhead. |
| **Regions and layouts** | Move or resize Facecam and Gameplay with on-video handles, arrow buttons, or the keyboard. Choose from nine built-in layouts, save reusable settings and custom templates, and adjust Fit, Fill, floating facecam placement, rotation, and mirroring. Approximate Shorts, TikTok, and Reels safe-area guides appear in the vertical preview. |
| **Smart Scan** | Analyze a recording, the active trim, or audio near linked markers on-device. Choose an audio track and Automatic or Fast mode. Configure sensitivity, duration, and recommendation limits, or request mixed-length batches. Pause, resume, or cancel analysis and reuse cached detections to recalculate ranges. Review, edit, approve, or reject suggestions, compare overlaps with existing markers, and turn approved suggestions into drafts. |
| **Export Queue** | Export H.264 MP4, use Instant Cut for compatible footage, or export audio-only M4A. Choose 9:16, 16:9, 1:1, 4:5, or Original, with resolutions from 144p to 4K. Batch export several ratios. Track progress, pause the queue, cancel or retry jobs, and resume interrupted exports. Exports run one at a time by default and can wait for OBS streaming to finish. |
| **Encoding** | Use Automatic or select NVIDIA NVENC, AMD AMF, Intel Quick Sync, or CPU. Set an app-wide default or override it per clip. Automatic checks the requested export profile and can retry on CPU. |
| **My Clips** | Search and sort exports, switch between card and list views, preview clips, open their folders, rename gallery entries, re-edit, or make another clip from the same recording. |
| **Desktop and privacy** | Use light, dark, or system themes, custom window controls, optional launch at sign-in, a default output folder, update checks, and diagnostic log export. Privacy options open the app data folder or clear Smart Scan detections while keeping saved recommendations, markers, drafts, and exports. |

Smart Scan currently uses audio events and speech activity. Video analysis and speech-to-text captions are outside the current build.


## Mark a YouTube stream

1. Open **Live Marker** and paste a YouTube live or replay link. The stream loads automatically. You can also use the **Paste** button.
2. Navigate to a moment and click **Mark highlight**. Use the range buttons for a fixed window around the playhead, or use **Set start** and **Set end** to mark a specific section.
3. Review the **Saved highlights** list. Use **Export** to save your highlights as JSON, CSV, text, or LosslessCut CSV. Use **Import** to bring in previously saved JSON or CSV markers.

### Mark from Mini or OBS

Open **Mini mode** from Live Marker. You can paste a stream link and click a recent marker to replay it. Mini and Live Marker share the same playback session. In **Settings → Background operation**, toggle **Show Mini when minimized**. If you hide Mini, single-click the CueMinta tray icon to show it again. Double-click the tray icon or close Mini to return to the main window.

In **Settings → OBS integration → WebSocket connection**, enter the OBS WebSocket port and password if required, then click **Connect**. CueMinta can mark against the OBS timer with no YouTube stream loaded. It tracks connected recording sessions and links the completed recording when OBS provides its path. If the path is unavailable, link the recording manually. To mark from your phone, use **Settings → Phone remote → Start phone pairing** and scan the QR code on the same local network.

## Edit and export a clip

1. Open **Clip Studio → Import recording** and choose a local video. You can also drop a recording onto the source preview.
2. In **Edit clip**, enter the start and end times or use **Set from playhead**. Click **Preview range** to check the cut.
3. In **Regions**, select **Facecam** or **Gameplay** and draw or adjust the box on the source preview. In **Layouts**, pick a built-in layout or select **New template** to arrange and save your own Gameplay and optional Facecam boxes. In a narrow window, open **Editor tools** to reach these controls.
4. Choose an output ratio in **Output preview** and a resolution in **Export**. The export presets include YouTube Shorts, TikTok, Instagram Reels, and YouTube Landscape.
5. Click **Export clip** and choose a filename and location. Follow progress in **Export Queue**. When it finishes, use **My Clips** to preview the result, open its folder, or re-edit it. **Make another clip** keeps the recording and edit settings available.

In **Export mode**, **Video export** applies your layout, **Instant Cut** copies compatible video and audio streams and can start at the preceding keyframe, and **Audio only** exports M4A. If WebView2 has trouble playing the source codec, CueMinta can prepare a temporary compatibility preview. Final exports read the original recording.

### Import markers and export several clips

1. Open a recording, then go to **Clip Studio → Markers & drafts**. In **Marker Inbox**, import JSON or CSV, filter the list as needed, and select individual markers or use **Latest 5**, **Latest 10**, or **Select all**.
2. If YouTube and OBS timestamps differ, select the marker, seek the local recording to the matching moment, and use **Align selected marker to playhead**.
3. Click **Create clips**. The button shows the number selected. Each valid marker gets an editable draft. Point markers start at the saved timestamp and run for up to 30 seconds, within the recording.
4. Select the drafts you want to export. Use **Apply settings to selected** to share the current layout, ratio, resolution, and encoder. The **Include facecam and gameplay regions** checkbox controls whether the current crops are copied too. Each draft keeps its own trim.
5. Click **Queue selected exports** and choose a destination folder. **Additional export ratios** lets you render selected drafts in several aspect ratios.

### Edit a sequence and review two versions

- In **Regions**, use the on-picture handles or the **Move** and **Resize** arrow controls for Facecam and Gameplay. In **Layouts**, choose a **Safe-area guide** for vertical previews. These guides approximate mobile overlays and do not appear in exports.
- In **Timeline → Remove a section**, set the cut start and end, then click **Remove range**. Use **Find quiet sections** to preview detected pauses and remove them individually. **Restore** puts a cut back.
- In **Timeline → Reframe at a timestamp**, seek to a moment and add a framing point. Adjust the regions at that point. Playback switches to the new crop until the next point. Use **Video export** for edits with cuts or framing points.
- In **Timeline → Compare versions**, pick the current edit or two drafts from the same recording. The panes share the source playhead.

### Organize recordings and build a montage

Use **Markers & drafts → Project recordings and output** to create a project. Open each recording and assign it to that project. Select markers in the inbox and choose **Link to recording** to associate them with the open source. Use **Choose output folder** to organize exports under project and format folders.

Open **Highlight montage**, add drafts, and use **Up** and **Down** to reorder them. The montage uses the current output ratio and resolution while retaining the layout and cuts for each draft. Confirm the MP4 destination with **Export montage**.


## Find highlights with Smart Scan

1. Import a recording, then open **Clip Studio → Smart Scan**.
2. Choose **Entire recording** or **Current trim range**, select the audio track with the commentary or mix you want to scan, and click **Analyze video**. The default is a flexible 90-second target. Change the preferred length, analysis mode, or processing device in **Settings → Smart Scan**.
3. Click a suggestion’s title to play the range from the source. Edit its title or timestamps, then approve or reject it. For an **Already marked** suggestion, compare the two ranges and choose whether to keep the marker, update it, save a separate clip, or dismiss the suggestion.
4. Select approved suggestions and click **Add approved to drafts**. Open **Markers & drafts**, select the drafts, and click **Queue selected exports** to confirm rendering.

Smart Scan runs locally with bundled models. **Automatic** uses YAMNet for audio events and Silero for speech boundaries. **Fast** uses YAMNet alone. This release detects audio events and speech activity independently of the spoken language. Transcription is planned for a later release. Use **Recalculate ranges** to apply duration or sensitivity changes to saved detections.

Open **Batch lengths** to request several exact durations in one scan. For example, add 10 clips at 40 seconds and 10 at 120 seconds. The same moment can appear in different duration groups. The result count depends on how many suitable moments the scan finds. Choose **Linked manual markers** to scan around markers attached to the recording.

## Set export defaults

Open **Settings → Export defaults** to set an aspect ratio, resolution, encoder
and output folder. New recordings open with the selected ratio and resolution.
Saved projects and drafts keep their clip settings. For an open clip, use
**Clip Studio → Edit clip → Export → Use export defaults** to apply the
current ratio, resolution and encoder. A project-specific folder takes
precedence over the app-wide folder.

## Choose an encoder

| Where | What to choose |
| --- | --- |
| **Settings → Export defaults** | Set the app-wide preference to Automatic, NVIDIA NVENC, AMD AMF, Intel Quick Sync, or CPU. |
| **Clip Studio → Export → Advanced encoding** | Use **Use app default** or choose an encoder for this clip. The selection here takes precedence. This is also where you can set CPU threads. |
| **Export Queue** | Check the encoder used for a completed clip. **Simultaneous exports** defaults to one. |

**Automatic** tests the requested H.264 output size and source frame rate, then caches the result for that hardware and driver configuration. If the hardware encoder fails, Automatic can retry on CPU at the same resolution and aspect ratio. An explicit manual choice stays in effect. If it fails, choose Automatic or CPU and export again. Automatic thread limits adapt to processor and memory availability. **Hold new exports while OBS is streaming** is enabled by default under **Settings → Background operation**.

## Editor controls

- **Layouts** includes Facecam top, Facecam bottom, Floating, Equal split, Gameplay only, Original, Blurred backdrop, Reaction, and Side by side. Use **New template** to save a custom composition. Draw or resize regions in the source preview. **Safe-area guide** shows approximate Shorts, TikTok or Reels overlays in preview.
- **Timeline** includes waveform, loop and framing controls. Preview quiet-cut suggestions before applying them. Undo or redo timestamp, layout and region edits. Use version comparison to preview drafts with linked transport.
- **Smart Scan** can pause, resume or cancel a run. Cached analysis can be used to recalculate ranges. CPU, compatible GPU and automatic processing are configured in Settings. Change duration or sensitivity before reviewing the recommendations.
- **Export** includes 144p through 4K, Original, 9:16, 16:9, 1:1 and 4:5. Instant Cut uses the source streams and may start at an earlier keyframe. Audio-only export writes AAC to M4A. Hardware selection and CPU fallback apply to Video export.
- **Settings** includes system, light and dark themes, export defaults, launch at sign-in, tray behavior, privacy and cached detection management. Use **About CueMinta Studio → Check for updates** to check an approved release.

## Desktop screenshots

The screenshots show the app running in an isolated session with a generated recording.

### Overview

![Overview](screenshots/overview.png)

### Live Marker

![Live Marker](screenshots/marker.png)

### Mini mode

![Mini mode](screenshots/mini.png)

### Clip Studio

![Clip Studio](screenshots/studio.png)

### Smart Scan

![Smart Scan](screenshots/smart-scan.png)

### Export Queue

![Export Queue](screenshots/queue.png)

### Settings

![Settings](screenshots/settings.png)

[Screenshot credits](screenshots/README.md)
