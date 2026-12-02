# Code signing policy

CueMinta Studio’s initial release is unsigned. DHRJ Works maintains the project. The public workflow builds Windows candidates from a known Git commit and does not publish them.

For a future SignPath Foundation application, document the authorized maintainers, approvers, build workflow, and artifact paths. Keep publishing permissions separate from build permissions. After acceptance, sign the desktop EXE before packaging, sign the installer, and generate SHA-256 checksums from the final signed assets. The portable ZIP must contain the same signed desktop EXE. Review the resulting signatures, workflow provenance and clean Windows operation before publishing.

Signing service, maintainers and approval roles will be listed here if enrollment is accepted. [SignPath Foundation terms](https://signpath.org/terms.html)
