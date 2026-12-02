# FFmpeg and FFprobe provenance

The pinned executables are Gyan’s Windows x64 static **9.1 essentials** build, compiled with GPL and version 3 options. The upstream FFmpeg tree is [commit 74e4393595cf2b5857f0da925c4e0dd74ea306e5](https://github.com/FFmpeg/FFmpeg/commit/74e4393595). The [vendor release](https://github.com/GyanD/codexffmpeg/releases/tag/9.1) and [build inventory](https://www.gyan.dev/ffmpeg/builds/#libraries) identify the binary archive and supported libraries. The two executable SHA-256 hashes and original archive hash are locked in [dependencies.json](dependencies.json).

The upstream FFmpeg tree covers FFmpeg itself. The complete corresponding source also needs the exact statically linked components, applied patches, build scripts needed to reproduce the vendor binaries, and their notices. Examples of linked components include libx264, libx265, libvpx and libopus. Verification of the complete vendor source set is pending. Candidate builds are for local use. Public binary builds require a reviewed bundle and matching hashes.

FFmpeg can process formats that may raise separate patent questions, including H.264/AVC and AAC. The assessment depends on what is shipped, where and how it is distributed, and which uses are covered. Codec patent clearance remains unverified. See [FFmpeg legal and patent notes](https://ffmpeg.org/legal.html).

The upstream-only review archive SHA-256 is 4ae3618b0d38a14bb8f86a6b90de63c4b6b55d4de8e812a4900d07d2188b54de. The archive is for source review. The vendor source bundle is still pending.

## Bundled FFmpeg and codec patents

The exact Gyan binaries still lack a verified complete corresponding source bundle. The upstream FFmpeg snapshot and build flags do not account for the precise linked dependency revisions, patches and scripts. GPLv3 section 6 governs the source made available with a distributed binary. [FSF guidance](https://www.gnu.org/licenses/gpl-faq.html#SourceAndBinaryOnDifferentSites)

The pinned [BtbN 9.1 GPL x64 candidate](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/autobuild-2026-12-02-15-56) was verified against the release digest. It passed a CPU AVC/AAC encode and FFprobe inspection. It advertises NVENC, AMF, Quick Sync and the required scale filter option. This confirms the available interfaces. GPU execution and the complete corresponding-source set for that exact asset still need verification. The upstream maintainer documents source pins in the individual build recipes. [BtbN provenance discussion](https://github.com/FFmpeg-Builds/FFmpeg-Builds/issues/661)

**Copyright.** GPLv3 governs copying and redistribution of covered code. Section 11 includes a patent grant from contributors for claims they can license. It does not grant rights from unrelated patent holders. [GPLv3](https://www.gnu.org/licenses/gpl-3.0.en.html)

**Patents.** Via LA’s AVC product program covers encoder and decoder implementations. A zero-royalty volume tier, where applicable under its terms, is different from a general license exemption. Via LA distinguishes sale of AAC encoders and decoders from distribution of AAC streams. Its published FAQ does not give CueMinta a blanket clearance for a free codec bundle. Applicable claims, territory, profiles, patent term, acts of distribution, and any pool or third-party grants need review for the exact release. No universal noncommercial or open-source exemption was identified. [Via LA AVC](https://www.via-la.com/licensing-programs/avc-h-264/) · [Via LA AAC](https://www.via-la.com/licensing-programs/aac/) · [U.S. 35 USC § 271](https://uscode.house.gov/us/usc/119-134/t35/s271/)

CueMinta release builds omit both executables. CueMinta then looks for FFmpeg and FFprobe in the same independently installed directory via Settings, CUEMINTA_FFMPEG_DIR or PATH. This changes what CueMinta distributes. It does not establish patent coverage for the external codec installation or all uses.

```powershell
.\Build-Release.ps1 -Candidate -OutputDirectory .\dist\external-ffmpeg-review
```

The BtbN builder tag resolves to 451e14d68f79cb7aa7916ff7f50961fc306ffb1f.
The archived recipe snapshot SHA-256 is
5be93bc3eb7be9bb2000ef2094dc53ac0e05232bae72e26bab094549b3b52c54.
The Windows static GPL asset SHA-256 is
55d94aedd8f23505e27cd1bb91644fa21f6efdfeee0e087b424543e1420cb7cf.
These pins retain the evidence needed to audit the dependencies. The
alternative has not been selected for release.
