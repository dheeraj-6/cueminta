# Contributing to CueMinta

For desktop changes, follow the [build and test guide](Cue%20Minta%20Source%20Code/README.md). Describe the workflow you changed and the verification you ran. Use separate FFmpeg and FFprobe installations in test environments. Keep downloaded binaries, recordings, build caches, user data and credentials out of Git.

Run the Web Marker and download-link checks from the repository root:

    node --test tests/app.test.cjs tests/studio-downloads.test.cjs

See the [security reporting instructions](SECURITY.md) for vulnerabilities.

For website and documentation changes, check links, screenshot credits and page metadata. See the [search indexing and metadata guide](SEARCH-INDEXING.md).
