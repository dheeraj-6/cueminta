param(
    [ValidatePattern('^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$')]
    [string]$Version = '0.1.0',
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9][A-Za-z0-9._-]*$')]
    [string]$Repository = 'dheeraj-6/cueminta',
    [string]$OutputDirectory,
    [string]$Cache = (Join-Path $env:TEMP 'CueMintaReleaseDeps'),
    [switch]$Candidate
)
$ErrorActionPreference = 'Stop'
if ($Repository -ieq 'dheeraj-6/Cue-Minta-App' -or $Repository -ieq 'dheeraj-6/dheeraj.github.io') {
    throw 'Use the public CueMinta repository for standalone release downloads.'
}
if (([version]$Version).Major -gt 65534 -or ([version]$Version).Minor -gt 65534 -or ([version]$Version).Build -gt 65534) {
    throw 'Each version component must be 65534 or lower.'
}
if (!$OutputDirectory) { $OutputDirectory = Join-Path $PSScriptRoot "dist\release-$Version" }
$root = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
if (Test-Path -LiteralPath $root) {
    if (@(Get-ChildItem -LiteralPath $root -Force).Count) { throw "Choose an empty release output directory. Existing files are preserved at $root." }
}
$cachePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Cache)
New-Item -ItemType Directory -Force -Path $cachePath | Out-Null
$assets = Get-Content (Join-Path $PSScriptRoot 'release\dependencies.json') -Raw | ConvertFrom-Json
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Open-Dependency($asset) {
    $path = Join-Path $cachePath $asset.archive
    if (!(Test-Path -LiteralPath $path) -or (Get-FileHash -LiteralPath $path).Hash -ne $asset.sha256) {
        $download = "$path.$([guid]::NewGuid().ToString('N')).download"
        try {
            & curl.exe --fail --silent --show-error --location --retry 2 --max-time 300 --output $download $asset.url
            if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $download).Hash -ne $asset.sha256) {
                throw "Downloaded archive failed verification. $($asset.archive)"
            }
            Move-Item -LiteralPath $download -Destination $path -Force
        } finally {
            if (Test-Path -LiteralPath $download) { Remove-Item -LiteralPath $download -Force }
        }
    }
    $path
}
function Copy-DependencyFiles($asset, $target) {
    $archive = [IO.Compression.ZipFile]::OpenRead((Open-Dependency $asset))
    try {
        foreach ($file in $asset.files.PSObject.Properties) {
            $entry = $archive.GetEntry("$($asset.prefix)$($file.Name)")
            if (!$entry) { throw "Missing $($file.Name) in $($asset.archive)." }
            $path = Join-Path $target $file.Name
            New-Item -ItemType Directory -Path (Split-Path $path) -Force | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path, $true)
            if ($file.Value -ne (Get-FileHash -LiteralPath $path).Hash) { throw "Unexpected dependency contents in $path." }
        }
    } finally { $archive.Dispose() }
}

$inputs = Join-Path $root 'inputs'
$app = Join-Path $root 'app'
$payload = Join-Path $root $(if ($Candidate) { 'local-test-only' } else { 'release-assets' })
$public = Join-Path $root 'public-repo'
$winget = Join-Path $root 'winget'
New-Item -ItemType Directory -Force -Path $inputs,$payload,$public,$winget | Out-Null
Copy-DependencyFiles $assets.webview (Join-Path $inputs 'webview')
Copy-DependencyFiles $assets.qrcoder (Join-Path $inputs 'qrcoder')
$compilerArchive = Open-Dependency $assets.compiler
$compilerDir = Join-Path $inputs 'roslyn'
[IO.Compression.ZipFile]::ExtractToDirectory($compilerArchive, $compilerDir)
$compiler = Join-Path $compilerDir 'tasks\net472\csc.exe'

$metadata = Join-Path $inputs 'ReleaseInfo.cs'
$code = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'ReleaseInfo.cs') -Raw
$code = $code -replace '(")0\.1\.0\.0(")', ('"' + $Version + '.0"')
$code = $code.Replace('Version = "0.1.0"', ('Version = "' + $Version + '"'))
$code = $code.Replace('Repository = "dheeraj-6/cueminta"', ('Repository = "' + $Repository + '"'))
[IO.File]::WriteAllText($metadata, $code)
& (Join-Path $PSScriptRoot 'Build-Studio.ps1') -OutputDirectory $app `
    -WebViewSdk (Join-Path $inputs 'webview') -QrSdk (Join-Path $inputs 'qrcoder') -Compiler $compiler -Metadata $metadata -Deterministic

$licenses = Join-Path $app 'licenses'
New-Item -ItemType Directory -Path $licenses -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'LICENSE.txt') -Destination $app
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'release\THIRD-PARTY.md') -Destination $licenses
Copy-Item -LiteralPath (Join-Path $inputs 'webview\LICENSE.txt') -Destination (Join-Path $licenses 'WebView2-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $inputs 'webview\NOTICE.txt') -Destination (Join-Path $licenses 'WebView2-NOTICE.txt')
$qrLicense = Open-Dependency $assets.qrLicense
Copy-Item -LiteralPath $qrLicense -Destination (Join-Path $licenses 'QRCoder-LICENSE.txt')

if (Get-ChildItem -LiteralPath $app -Recurse -File | Where-Object Name -in 'ffmpeg.exe','ffprobe.exe') {
    throw 'Release packages must omit both FFmpeg and FFprobe.'
}
$installer = Join-Path $payload 'CueMinta-Studio-Setup-x64.exe'
& (Join-Path $PSScriptRoot 'Build-Installer.ps1') -BuildDirectory $app -Output $installer -UseWindowsRuntime -Compiler $compiler -Metadata $metadata -Deterministic
$portable = Join-Path $payload 'CueMinta-Studio-Windows-x64.zip'
$zip = [IO.Compression.ZipFile]::Open($portable, [IO.Compression.ZipArchiveMode]::Create)
try {
    [string[]]$paths = @(Get-ChildItem -LiteralPath $app -Recurse -File | ForEach-Object {
        $_.FullName.Substring($app.Length + 1).Replace('\','/')
    })
    [Array]::Sort($paths, [StringComparer]::Ordinal)
    foreach ($path in $paths) {
        $entry = $zip.CreateEntry("CueMinta Studio/$path", [IO.Compression.CompressionLevel]::Optimal)
        $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
        $inputFile = [IO.File]::OpenRead((Join-Path $app $path))
        try {
            $outputStream = $entry.Open()
            try { $inputFile.CopyTo($outputStream) } finally { $outputStream.Dispose() }
        } finally { $inputFile.Dispose() }
    }
} finally { $zip.Dispose() }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'release\THIRD-PARTY.md') -Destination (Join-Path $payload 'THIRD-PARTY-NOTICES.txt')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'release\README.public.md') -Destination (Join-Path $public 'README.md')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'LICENSE.txt'), (Join-Path $PSScriptRoot 'release\THIRD-PARTY.md') -Destination $public
$installerHash = (Get-FileHash -LiteralPath $installer).Hash
$checksums = foreach ($file in Get-ChildItem -LiteralPath $payload -File | Sort-Object Name) {
    '{0}  {1}' -f (Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant(), $file.Name
}
[IO.File]::WriteAllLines((Join-Path $payload 'SHA256SUMS.txt'), [string[]]$checksums, [Text.Encoding]::ASCII)
& (Join-Path $PSScriptRoot 'release\Write-WinGetManifest.ps1') -Directory $winget -Version $Version -Repository $Repository -Sha256 $installerHash
[pscustomobject]@{
    Version = $Version
    Repository = $Repository
    Candidate = [bool]$Candidate
    Installer = $installer
    Bytes = (Get-Item -LiteralPath $installer).Length
    Sha256 = $installerHash
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'build-result.json') -Encoding UTF8
