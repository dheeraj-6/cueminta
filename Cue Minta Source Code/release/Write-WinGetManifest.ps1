param(
    [Parameter(Mandatory=$true)][string]$Directory,
    [Parameter(Mandatory=$true)][string]$Version,
    [Parameter(Mandatory=$true)][string]$Repository,
    [Parameter(Mandatory=$true)][string]$Sha256
)
$releaseUrl = "https://github.com/$Repository/releases"
$repoUrl = "https://github.com/$Repository"
$manifest = @"
PackageIdentifier: DHRJWorks.CueMintaStudio
PackageVersion: $Version
PackageLocale: en-US
Publisher: DHRJ Works
PublisherUrl: $repoUrl
PackageName: CueMinta Studio
PackageUrl: $releaseUrl
License: GPL-3.0-only
LicenseUrl: $repoUrl/blob/main/Cue%20Minta%20Source%20Code/LICENSE.txt
ShortDescription: Mark livestream highlights and edit recordings on Windows.
MinimumOSVersion: 10.0.22000.0
InstallerType: exe
Scope: user
InstallModes:
- interactive
- silent
- silentWithProgress
InstallerSwitches:
  Silent: /quiet
  SilentWithProgress: /quiet
Installers:
- Architecture: x64
  InstallerUrl: $releaseUrl/download/v$Version/CueMinta-Studio-Setup-x64.exe
  InstallerSha256: $Sha256
ManifestType: singleton
ManifestVersion: 1.6.0
"@
[IO.File]::WriteAllText((Join-Path $Directory 'DHRJWorks.CueMintaStudio.yaml'), $manifest)
